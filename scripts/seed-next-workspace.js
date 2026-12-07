import fs from 'node:fs/promises';
import path from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { database, closeDatabase, localDirectory } from '../server/next/database.js';
import { initializeSchema } from '../server/next/schema.js';
import { hashPassword, validateIdentity } from '../server/next/accounts.js';
import { writeAudit } from '../server/next/audit.js';
import { Inventory } from '../server/next/inventory.js';
import { saveInventory } from '../server/next/inventory-repository.js';
import { googleWorkbook, maxUploadBytes, parseWorkbook } from '../server/next/workbook-parser.js';
import { saveWorkbook, listWorkbooks } from '../server/next/workbooks.js';
import { readLegacyWorkspace } from './migrate-sqlite.js';

async function seed() {
  const legacy = readLegacyWorkspace();
  const db = await database();
  await initializeSchema(db);
  const [oldBook] = await db.query("SELECT id FROM h2s_workbooks WHERE id = 'google-order-summary'");
  const [existingInventory] = await db.query('SELECT id FROM h2s_inventory WHERE id = 1');
  const [existingAdmin] = await db.query("SELECT id FROM h2s_users WHERE role = 'admin'");
  const input = process.argv.slice(2).find(arg => !arg.startsWith('--')) || process.env.H2S_SEED_WORKBOOK;
  const refresh = process.argv.includes('--refresh-google');
  let book = null;
  if (input || refresh || !oldBook) {
    if (input || refresh || !legacy.workbook) {
      const bytes = input ? await fs.readFile(input) : await downloadWorkbook();
      book = { ...await parseWorkbook(bytes, input || 'order-summary.xlsx'), source: googleSourceUrl(false) || 'Workbook file' };
      if (!book.sheets.some(sheet => sheet.name.trim().toUpperCase() === 'ORDER SUMMARY')) {
        throw new Error('The seed workbook must contain the ORDER SUMMARY worksheet.');
      }
    } else {
      book = legacy.workbook;
    }
  }

  const inventory = existingInventory ? null : legacy.inventory ?? await inventoryFromSeed();
  if (process.env.DATABASE_URL && !existingAdmin && !legacy.users?.some(user => user.role === 'admin') && !process.env.H2S_ADMIN_PASSWORD) {
    throw new Error('Set H2S_ADMIN_PASSWORD before creating the first administrator in the remote database.');
  }

  let newAdmin = null;
  let generated = false;
  if (!existingAdmin && !legacy.users?.some(user => user.role === 'admin')) {
    const { email, name } = validateIdentity({ email: process.env.H2S_ADMIN_EMAIL || 'admin@hard2soft.com', name: 'Hard2Soft Admin' });
    const credentialPath = path.join(localDirectory, 'admin-credentials.txt');
    const saved = await fs.readFile(credentialPath, 'utf8').catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return '';
    });
    const savedPassword = saved.match(/^Password: (.+)$/m)?.[1]?.trim();
    generated = !process.env.H2S_ADMIN_PASSWORD && !savedPassword;
    const password = process.env.H2S_ADMIN_PASSWORD || savedPassword || randomBytes(24).toString('base64url');
    newAdmin = { email, name, password, passwordHash: await hashPassword(password), credentialPath };
  }

  await db.transaction(async tx => {
    await tx.query('SELECT pg_advisory_xact_lock(749201935)');
    if (inventory) await saveInventory(tx, inventory, true);
    if (legacy.users?.length) {
      for (const user of legacy.users) {
        await tx.query(`
          INSERT INTO h2s_users (id,email,name,password_hash,role,permissions,active,created_at)
          VALUES ($1,$2,$3,$4,$5,$6::text::jsonb,$7,$8) ON CONFLICT DO NOTHING
        `, [user.id, user.email.toLowerCase(), user.name, user.password_hash, user.role, user.permissions, Boolean(user.active), user.created_at]);
      }
    }
    if (newAdmin) {
      const created = await tx.query(`
        INSERT INTO h2s_users (id,email,name,password_hash,role,created_at)
        VALUES ($1,$2,$3,$4,'admin',$5) ON CONFLICT DO NOTHING RETURNING id
      `, [randomUUID(), newAdmin.email, newAdmin.name, newAdmin.passwordHash, new Date().toISOString()]);
      if (created.length && generated) {
        await fs.mkdir(localDirectory, { recursive: true });
        await fs.writeFile(newAdmin.credentialPath, 'Email: ' + newAdmin.email + '\nPassword: ' + newAdmin.password + '\n', { flag: 'wx', mode: 0o600 });
      }
    }
    if (legacy.audit?.length) await writeAudit(tx, legacy.audit);
    for (const backup of legacy.backups ?? []) {
      const payload = JSON.stringify(backup.data);
      await tx.query('INSERT INTO h2s_backups VALUES ($1,$2,$3::text::jsonb,$4) ON CONFLICT (id) DO NOTHING',
        [backup.filename, backup.data.createdAt, payload, Buffer.byteLength(payload)]);
    }
    if (book) {
      await saveWorkbook(tx, { ...book, id: googleWorkbook.id, name: googleWorkbook.name, kind: 'google' });
    }
  });

  if (!process.env.DATABASE_URL && !process.env.AUTH_SECRET) {
    await fs.appendFile('.env.local', '\nAUTH_SECRET=' + randomBytes(32).toString('base64url') + '\n', { mode: 0o600 });
  }
  const books = await listWorkbooks(db);
  const google = books.find(workbook => workbook.id === googleWorkbook.id);
  if (!google) throw new Error('The Google workbook seed is missing.');
  console.log('Seeded Google workbook: ' + google.worksheetCount + ' worksheets and ' + google.rowCount + ' rows.');
  console.log(legacy.users?.length ? 'Existing accounts and inventory migrated.' : 'Workspace inventory and administrator are ready.');
  if (generated) console.log('Initial administrator credentials saved to ' + newAdmin.credentialPath);
}

async function downloadWorkbook() {
  const response = await fetch(googleSourceUrl() + '/export?format=xlsx', { signal: AbortSignal.timeout(45000) });
  if (!response.ok || Number(response.headers.get('content-length')) > maxUploadBytes) throw new Error('Google workbook download failed. Provide an XLSX file to the seed command.');
  return Buffer.from(await response.arrayBuffer());
}

function googleSourceUrl(required = true) {
  const configured = process.env.H2S_GOOGLE_WORKBOOK_URL;
  if (!configured && !required) return null;
  try {
    const url = new URL(configured);
    const id = url.pathname.match(/^\/spreadsheets\/d\/([A-Za-z0-9_-]+)(?:\/|$)/)?.[1];
    if (url.origin !== 'https://docs.google.com' || !id) throw new Error();
    return url.origin + '/spreadsheets/d/' + id;
  } catch {
    throw new Error('Set H2S_GOOGLE_WORKBOOK_URL or provide the exported ORDER SUMMARY workbook to the seed command.');
  }
}

async function inventoryFromSeed() {
  const filename = process.env.H2S_INVENTORY_SEED_FILE;
  const inventory = filename ? JSON.parse(await fs.readFile(filename, 'utf8')) : {};
  return new Inventory(inventory).snapshot();
}

try {
  await seed();
} catch (error) {
  console.error('Workspace seed failed (' + (error.code || 'setup') + ').', error.code ? '' : error.message);
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
