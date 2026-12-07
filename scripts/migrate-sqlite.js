import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { localDirectory } from '../server/next/database.js';

const filename = process.env.H2S_LEGACY_SQLITE || path.join(localDirectory, 'workspace.sqlite');

export function readLegacyWorkspace() {
  if (!fs.existsSync(filename)) return {};
  const sqlite = new DatabaseSync(filename, { readOnly: true });
  try {
    const inventory = sqlite.prepare('SELECT state FROM inventory WHERE id = 1').get();
    const workbook = sqlite.prepare('SELECT source, fingerprint, imported_at FROM workbook_import WHERE id = 1').get();
    return {
      inventory: inventory ? JSON.parse(inventory.state) : null,
      users: sqlite.prepare('SELECT id,email,name,password_hash,role,permissions,active,created_at FROM users').all(),
      workbook: workbook && {
        source: workbook.source, fingerprint: workbook.fingerprint, importedAt: workbook.imported_at,
        sheets: sqlite.prepare('SELECT position,name,column_count AS columnCount FROM workbook_tabs ORDER BY position').all().map(sheet => ({
          ...sheet,
          rows: sqlite.prepare('SELECT row_number AS number,cells FROM workbook_rows WHERE tab_position = ? ORDER BY row_number').all(sheet.position)
            .map(row => ({ number: row.number, cells: JSON.parse(row.cells) }))
        }))
      },
      audit: readJson(path.join(path.dirname(filename), 'audit.json'), []),
      backups: readBackups(path.join(path.dirname(filename), 'backups'))
    };
  } finally {
    sqlite.close();
  }
}

function readJson(filename, fallback) {
  return fs.existsSync(filename) ? JSON.parse(fs.readFileSync(filename, 'utf8')) : fallback;
}

function readBackups(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true })
    .filter(entry => entry.isFile() && /^hard2soft_backup_[\w-]+\.json$/.test(entry.name))
    .map(entry => {
      const data = readJson(path.join(directory, entry.name));
      return { filename: entry.name, data };
    });
}
