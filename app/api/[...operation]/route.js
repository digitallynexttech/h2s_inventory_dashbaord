import { auth } from '../../../auth.js';
import { handleApi } from '../../../server/next/api.js';
import { database } from '../../../server/next/database.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handle(request, { params }) {
  return handleApi(request, (await params).operation, auth, database);
}

export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
