import fs from 'node:fs/promises';
import path from 'node:path';

const databaseKey = Symbol.for('hard2soft.postgres');
export const localDirectory = path.resolve(/*turbopackIgnore: true*/ process.env.H2S_DATA_DIR || 'var');

function pgConnection(connection) {
  return { query: async (sql, params = []) => await connection.unsafe(sql, params) };
}

function embeddedConnection(connection) {
  return { query: async (sql, params = []) => (await connection.query(sql, params)).rows };
}

async function connect() {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { default: postgres } = await import('postgres');
    const connection = postgres(url, { max: 3, idle_timeout: 20, connect_timeout: 10, prepare: false });
    return {
      ...pgConnection(connection),
      transaction: work => connection.begin(tx => work(pgConnection(tx))),
      close: () => connection.end()
    };
  }
  if (process.env.VERCEL) throw new Error('DATABASE_URL is required on Vercel.');
  const { PGlite } = await import('@electric-sql/pglite');
  const directory = process.env.H2S_PG_DIR || path.join(localDirectory, 'postgres');
  await fs.mkdir(/*turbopackIgnore: true*/ directory, { recursive: true });
  const connection = await PGlite.create(directory);
  return {
    ...embeddedConnection(connection),
    transaction: work => connection.transaction(tx => work(embeddedConnection(tx))),
    close: () => connection.close()
  };
}

export function database() {
  globalThis[databaseKey] ??= connect().catch(error => {
    delete globalThis[databaseKey];
    throw error;
  });
  return globalThis[databaseKey];
}

export async function closeDatabase() {
  if (!globalThis[databaseKey]) return;
  try {
    await (await globalThis[databaseKey]).close();
  } finally {
    delete globalThis[databaseKey];
  }
}
