import { randomUUID } from 'node:crypto';
import { RequestError } from './errors.js';
import { makeAuditEntry, writeAudit } from './audit.js';
import { worksheetHeader } from './workbook-parser.js';

export async function listWorkbooks(db) {
  return await db.query(`
    SELECT w.id, w.name, w.kind, w.imported_at AS "importedAt",
      COUNT(s.position)::int AS "worksheetCount", COALESCE(SUM(s.row_count), 0)::int AS "rowCount"
    FROM h2s_workbooks w LEFT JOIN h2s_sheets s ON w.id = s.book_id
    GROUP BY w.id ORDER BY w.kind, w.imported_at DESC, w.id
  `);
}

export async function getWorkbook(db, id) {
  const [book] = await db.query('SELECT id, name, kind, imported_at AS "importedAt" FROM h2s_workbooks WHERE id = $1', [id]);
  if (!book) throw new RequestError(404, 'Workbook not found.');
  const tabs = await db.query(`
    SELECT position, name, column_count AS "columnCount", row_count AS "rowCount"
    FROM h2s_sheets WHERE book_id = $1 ORDER BY position
  `, [id]);
  return { book, tabs };
}

export async function saveWorkbook(tx, { id = randomUUID(), name, source, kind, sheets, fingerprint, importedAt = new Date().toISOString(), actor }) {
  const [existing] = await tx.query('SELECT id FROM h2s_workbooks WHERE kind = $1 AND fingerprint = $2', [kind, fingerprint]);
  if (existing) return { id: existing.id, created: false };
  if (kind === 'google') await tx.query('DELETE FROM h2s_workbooks WHERE id = $1', [id]);
  const inserted = await tx.query(`
    INSERT INTO h2s_workbooks (id, name, source, kind, fingerprint, imported_at) VALUES ($1, $2, $3, $4, $5, $6)
    ON CONFLICT (kind, fingerprint) DO NOTHING RETURNING id
  `, [id, name, source, kind, fingerprint, importedAt]);
  if (!inserted.length) {
    const [duplicate] = await tx.query('SELECT id FROM h2s_workbooks WHERE kind = $1 AND fingerprint = $2', [kind, fingerprint]);
    return { id: duplicate.id, created: false };
  }
  for (const sheet of sheets) {
    await tx.query(`
      INSERT INTO h2s_sheets (book_id, position, name, column_count, row_count, header_row)
      VALUES ($1, $2, $3, $4, $5, $6)
    `, [id, sheet.position, sheet.name, sheet.columnCount, sheet.rows.length, worksheetHeader(sheet)]);
    for (let i = 0; i < sheet.rows.length; i += 200) {
      const records = sheet.rows.slice(i, i + 200).map(row => ({
        ...row, search: Object.values(row.cells).map(cell => cell.display).join('\n').toLowerCase()
      }));
      await tx.query(`
        INSERT INTO h2s_sheet_rows (book_id, sheet_position, number, cells, searchable)
        SELECT $1, $2, (item->>'number')::integer, item->'cells', item->>'search'
        FROM jsonb_array_elements($3::text::jsonb) AS records(item)
      `, [id, sheet.position, JSON.stringify(records)]);
    }
  }
  if (actor) await writeAudit(tx, [makeAuditEntry({
    table: 'WORKBOOKS', action: 'IMPORT', recordId: id, userId: actor.id, userRole: actor.role, reason: name
  })]);
  return { id, created: true };
}

export async function getWorksheet(db, id, position, query) {
  if (!/^\d{1,3}$/.test(position)) throw new RequestError(404, 'Worksheet not found.');
  const [tab] = await db.query(`
    SELECT position, name, column_count AS "columnCount", header_row AS "headerRow"
    FROM h2s_sheets WHERE book_id = $1 AND position = $2
  `, [id, Number(position)]);
  if (!tab) throw new RequestError(404, 'Worksheet not found.');

  const args = [id, tab.position, tab.headerRow, (query.get('q') ?? '').trim().slice(0, 150).toLowerCase()];
  const matches = 'book_id = $1 AND sheet_position = $2 AND number IS DISTINCT FROM $3::integer AND strpos(searchable, $4) > 0';
  const [{ total }] = await db.query('SELECT COUNT(*)::int AS total FROM h2s_sheet_rows WHERE ' + matches, args);
  const pageCount = Math.max(1, Math.ceil(total / 50));
  const page = Math.min(pageCount, Math.max(1, Number.parseInt(query.get('page'), 10) || 1));
  const rows = await db.query('SELECT number,cells FROM h2s_sheet_rows WHERE ' + matches + ' ORDER BY number LIMIT 50 OFFSET $5', [...args, (page - 1) * 50]);
  const [header] = tab.headerRow == null ? [] : await db.query(`
    SELECT number,cells FROM h2s_sheet_rows WHERE book_id = $1 AND sheet_position = $2 AND number = $3
  `, args.slice(0, 3));
  return { tab, header: header ?? null, page, pageCount, total, rows };
}
