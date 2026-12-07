import { randomUUID } from 'node:crypto';
import { Inventory } from './inventory.js';
import { makeAuditEntry, readAudit, writeAudit } from './audit.js';
import { RequestError } from './errors.js';

async function currentInventory(db, lock = false) {
  const [row] = await db.query('SELECT data, updated_at FROM h2s_inventory WHERE id = 1' + (lock ? ' FOR UPDATE' : ''));
  if (!row) throw new RequestError(503, 'The workspace needs to be seeded.');
  return row;
}

export async function inventoryStatus(db) {
  const row = await currentInventory(db);
  return { mode: 'postgres', isLiveSyncEnabled: false, lastSyncTime: row.updated_at };
}

export async function readInventory(db, work) {
  return work(new Inventory((await currentInventory(db)).data));
}

export async function mutateInventory(db, work) {
  return await db.transaction(async tx => {
    const row = await currentInventory(tx, true);
    const entries = [];
    const inventory = new Inventory(row.data, change => entries.push(makeAuditEntry(change)));
    let result;
    try {
      result = work(inventory);
    } catch (error) {
      if (error.status) throw error;
      if (error instanceof TypeError) throw error;
      throw new RequestError(400, error.message);
    }
    await saveInventory(tx, inventory.snapshot());
    await writeAudit(tx, entries);
    return result;
  });
}

export async function saveInventory(db, data, onlyOnce = false) {
  const conflict = onlyOnce ? 'DO NOTHING' : 'DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at';
  await db.query(`
    INSERT INTO h2s_inventory (id, data, updated_at) VALUES (1, $1::text::jsonb, $2)
    ON CONFLICT (id) ` + conflict, [JSON.stringify(data), new Date().toISOString()]);
}

export async function listBackups(db) {
  return await db.query(`
    SELECT id AS filename, created_at AS "createdAt", size_bytes AS "sizeBytes"
    FROM h2s_backups ORDER BY created_at DESC, id DESC
  `);
}

export async function createBackup(db, actor, label) {
  const name = typeof label === 'string' ? label.replace(/[^a-z0-9_-]/gi, '-').slice(0, 60) : 'manual';
  return await db.transaction(async tx => {
    const row = await currentInventory(tx, true);
    const createdAt = new Date().toISOString();
    const filename = 'hard2soft_backup_' + (name || 'manual') + '_' + randomUUID() + '.json';
    const backup = { backupId: filename, createdAt, label: name, createdBy: actor.id, data: row.data, auditLogs: await readAudit(tx, { limit: 500 }) };
    const json = JSON.stringify(backup);
    await tx.query('INSERT INTO h2s_backups VALUES ($1, $2, $3::text::jsonb, $4)', [filename, createdAt, json, Buffer.byteLength(json)]);
    await writeAudit(tx, [makeAuditEntry({ table: 'SYSTEM_BACKUPS', action: 'CREATE_BACKUP', recordId: filename, userId: actor.id, userRole: actor.role })]);
    return { success: true, filename, createdAt };
  });
}

export async function restoreBackup(db, actor, filename, confirmToken) {
  if (confirmToken !== 'CONFIRM_RESTORE') throw new RequestError(400, 'Provide the restore confirmation.');
  return await db.transaction(async tx => {
    await currentInventory(tx, true);
    const [row] = await tx.query('SELECT data FROM h2s_backups WHERE id = $1', [filename]);
    if (!row) throw new RequestError(404, 'Backup not found.');
    const before = row.data.data;
    const inventory = new Inventory({ ...before, expenses: before.expenses ?? before.customExpenses });
    await saveInventory(tx, inventory.snapshot());
    await writeAudit(tx, [makeAuditEntry({ table: 'SYSTEM_BACKUPS', action: 'RESTORE_BACKUP', recordId: filename, userId: actor.id, userRole: actor.role })]);
    return { success: true };
  });
}
