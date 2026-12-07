import { database } from '../../server/next/database.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const db = await database();
    const [row] = await db.query("SELECT EXISTS(SELECT 1 FROM h2s_inventory) AND EXISTS(SELECT 1 FROM h2s_workbooks WHERE kind = 'google') AS seeded");
    if (!row.seeded) return Response.json({ status: 'needs_setup' }, { status: 503 });
    return Response.json({ status: 'healthy' });
  } catch {
    return Response.json({ status: 'needs_setup' }, { status: 503 });
  }
}
