export const schema = [
  `CREATE TABLE IF NOT EXISTS h2s_users (
    id text PRIMARY KEY, email text NOT NULL UNIQUE, name text NOT NULL, password_hash text NOT NULL,
    role text NOT NULL CHECK (role IN ('admin', 'member')), permissions jsonb NOT NULL DEFAULT '[]',
    active boolean NOT NULL DEFAULT true, auth_version integer NOT NULL DEFAULT 1, created_at text NOT NULL
  )`,
  "CREATE UNIQUE INDEX IF NOT EXISTS h2s_one_admin ON h2s_users ((role)) WHERE role = 'admin'",
  `CREATE TABLE IF NOT EXISTS h2s_login_attempts (
    identity text NOT NULL, bucket integer NOT NULL, attempts integer NOT NULL DEFAULT 1,
    PRIMARY KEY (identity, bucket)
  )`,
  `CREATE TABLE IF NOT EXISTS h2s_inventory (
    id integer PRIMARY KEY CHECK (id = 1), data jsonb NOT NULL, updated_at text NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS h2s_audit (
    id text PRIMARY KEY, occurred_at text NOT NULL, category text NOT NULL,
    record_id text NOT NULL, actor_id text NOT NULL, data jsonb NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS h2s_audit_recent ON h2s_audit (occurred_at DESC)',
  `CREATE TABLE IF NOT EXISTS h2s_backups (
    id text PRIMARY KEY, created_at text NOT NULL, data jsonb NOT NULL, size_bytes integer NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS h2s_workbooks (
    id text PRIMARY KEY, name text NOT NULL, source text NOT NULL,
    kind text NOT NULL CHECK (kind IN ('google', 'upload')), fingerprint text NOT NULL,
    imported_at text NOT NULL, UNIQUE (kind, fingerprint)
  )`,
  `CREATE TABLE IF NOT EXISTS h2s_sheets (
    book_id text NOT NULL REFERENCES h2s_workbooks(id) ON DELETE CASCADE,
    position integer NOT NULL, name text NOT NULL, column_count integer NOT NULL,
    row_count integer NOT NULL, header_row integer, PRIMARY KEY (book_id, position)
  )`,
  `CREATE TABLE IF NOT EXISTS h2s_sheet_rows (
    book_id text NOT NULL, sheet_position integer NOT NULL, number integer NOT NULL,
    cells jsonb NOT NULL, searchable text NOT NULL,
    PRIMARY KEY (book_id, sheet_position, number),
    FOREIGN KEY (book_id, sheet_position) REFERENCES h2s_sheets(book_id, position) ON DELETE CASCADE
  )`
];

export async function initializeSchema(db) {
  await db.transaction(async tx => {
    await tx.query('SELECT pg_advisory_xact_lock(749201935)');
    for (const sql of schema) await tx.query(sql);
  });
}
