import { randomUUID } from 'node:crypto';

export function makeAuditEntry({ table, action, recordId, userId = 'system', userRole = 'system', reason = '', previousValues = null, newValues = null }) {
  return structuredClone({
    auditId: randomUUID(), timestamp: new Date().toISOString(), table,
    action, recordId: String(recordId), userId, userRole, reason, previousValues, newValues
  });
}

export async function writeAudit(db, entries) {
  if (!entries.length) return;
  await db.query(`
    INSERT INTO h2s_audit (id, occurred_at, category, record_id, actor_id, data)
    SELECT event->>'auditId', event->>'timestamp', event->>'table',
      event->>'recordId', event->>'userId', event
    FROM jsonb_array_elements($1::text::jsonb) AS events(event)
    ON CONFLICT (id) DO NOTHING
  `, [JSON.stringify(entries)]);
}

export async function readAudit(db, { table, recordId, userId, limit }) {
  const rows = await db.query(`
    SELECT data FROM h2s_audit
    WHERE ($1::text IS NULL OR category = $1)
      AND ($2::text IS NULL OR record_id = $2)
      AND ($3::text IS NULL OR actor_id = $3)
    ORDER BY occurred_at DESC, id DESC LIMIT $4
  `, [table || null, recordId || null, userId || null, Math.min(500, Math.max(1, Number.parseInt(limit, 10) || 100))]);
  return rows.map(row => row.data);
}
