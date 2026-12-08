import { hasPermission, isAdmin } from '../services/permissions.js';
import { changePassword, createMember, listMembers, updateMember } from './accounts.js';
import { readAudit } from './audit.js';
import { inventoryStatus, createBackup, listBackups, mutateInventory, readInventory, restoreBackup } from './inventory-repository.js';
import { RequestError } from './errors.js';
import { maxUploadBytes, parseWorkbook } from './workbook-parser.js';
import { getWorkbook, getWorksheet, listWorkbooks, saveWorkbook } from './workbooks.js';

const response = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });

async function boundedBytes(request, maximum) {
  if (Number(request.headers.get('content-length')) > maximum) throw new RequestError(413, 'This request exceeds the size limit.');
  const reader = request.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks, length);
      length += value.byteLength;
      if (length > maximum) throw new RequestError(413, 'This request exceeds the size limit.');
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}

async function jsonBody(request) {
  const bytes = await boundedBytes(request, 256 * 1024);
  if (!bytes.length) return {};
  if (!request.headers.get('content-type')?.startsWith('application/json')) throw new RequestError(415, 'Send data as JSON.');
  try {
    const result = JSON.parse(bytes.toString('utf8'));
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error();
    return result;
  } catch {
    throw new RequestError(400, 'Send a valid JSON object.');
  }
}

function checkOrigin(request) {
  const origin = request.headers.get('origin');
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || new URL(request.url).host;
  if (request.headers.get('sec-fetch-site') === 'cross-site') throw new RequestError(403, 'Cross-origin requests are not allowed.');
  if (!origin) return;
  try {
    if (new URL(origin).host === host) return;
  } catch {}
  throw new RequestError(403, 'Cross-origin requests are not allowed.');
}

function route(method, pattern, access, handle) {
  return { method, pattern, access, handle };
}

function inventoryRead(path, access, method, filtered = true) {
  return route('GET', path, access, ({ db, user, query }) => readInventory(db, inventory => (
    filtered ? inventory[method](user, query) : inventory[method](user)
  )));
}

function inventoryWrite(verb, path, access, method, { key, parameter, result }) {
  return route(verb, path, access, async ({ request, db, user, args, query }) => {
    const body = await jsonBody(request);
    const data = key ? body[key] : args[parameter];
    if (key && (!data || typeof data !== 'object' || Array.isArray(data))) throw new RequestError(400, key + ' is required.');
    if (key === 'orderData' && (typeof data.orderId !== 'string' || !data.orderId.trim())) throw new RequestError(400, 'Enter a valid order ID.');
    if (body.recordMode !== undefined && !['create', 'edit'].includes(body.recordMode)) {
      throw new RequestError(400, 'Choose whether to create or edit the record.');
    }
    const saved = await mutateInventory(db, inventory => inventory[method](user, data, body.reason ?? query.reason, body.recordMode));
    return { success: true, [result]: saved };
  });
}

const routes = [
  route('GET', ['me'], null, ({ user }) => ({ user })),
  route('POST', ['account', 'password'], null, async ({ db, user, request }) => {
    await changePassword(db, user, await jsonBody(request));
    return new Response(null, { status: 204 });
  }),
  route('GET', ['members'], 'admin', ({ db }) => listMembers(db)),
  route('POST', ['members'], 'admin', async ({ db, user, request }) => response(await createMember(db, user, await jsonBody(request)), 201)),
  route('PATCH', ['members', ':id'], 'admin', async ({ db, user, args, request }) => updateMember(db, user, args.id, await jsonBody(request))),
  route('GET', ['workbooks'], 'workbook.read', async ({ db }) => ({ workbooks: await listWorkbooks(db) })),
  route('POST', ['workbooks'], 'admin', async ({ db, user, request }) => {
    let filename;
    try {
      filename = decodeURIComponent(request.headers.get('x-h2s-filename') || '');
    } catch {
      throw new RequestError(400, 'Use a valid spreadsheet filename.');
    }
    if (!filename || filename.length > 160 || /[\\/\x00-\x1f]/.test(filename)) throw new RequestError(400, 'Use a valid spreadsheet filename.');
    const workbook = await parseWorkbook(await boundedBytes(request, maxUploadBytes), filename);
    const imported = await db.transaction(tx => saveWorkbook(tx, {
      ...workbook, name: filename, kind: 'upload', source: 'administrator upload', actor: user
    }));
    return response(imported, imported.created ? 201 : 200);
  }),
  route('GET', ['workbooks', ':id'], 'workbook.read', ({ db, args }) => getWorkbook(db, args.id)),
  route('GET', ['workbooks', ':id', ':position'], 'workbook.read', ({ db, args, params }) => getWorksheet(db, args.id, args.position, params)),

  inventoryRead(['dashboard'], 'dashboard.read', 'getDashboard'),
  inventoryRead(['manufacturing'], 'manufacturing.read', 'getManufacturing'),
  inventoryWrite('POST', ['manufacturing'], 'manufacturing.write', 'saveBatch', { key: 'batchData', result: 'batch' }),
  inventoryWrite('DELETE', ['manufacturing', ':id'], 'manufacturing.write', 'deleteBatch', { parameter: 'id', result: 'deleted' }),
  inventoryWrite('POST', ['manufacturing', 'toggle-restock', ':id'], 'manufacturing.write', 'toggleBatchRestock', { parameter: 'id', result: 'batch' }),
  inventoryRead(['sales'], 'sales.read', 'getSales'),
  inventoryWrite('POST', ['sales'], 'sales.write', 'saveSalesOrder', { key: 'orderData', result: 'order' }),
  inventoryWrite('DELETE', ['sales', ':id'], 'sales.write', 'deleteSalesOrder', { parameter: 'id', result: 'deleted' }),
  inventoryWrite('POST', ['sales', 'toggle-return-restock', ':id'], 'sales.write', 'toggleReturnRestock', { parameter: 'id', result: 'order' }),
  inventoryWrite('POST', ['sales', 'approve-return', ':id'], 'sales.write', 'approveReturn', { parameter: 'id', result: 'order' }),
  inventoryRead(['raw-materials'], 'materials.read', 'getRawMaterials', false),
  inventoryRead(['purchases'], 'purchases.read', 'getPurchases', false),
  inventoryWrite('POST', ['purchases'], 'purchases.write', 'savePurchase', { key: 'purchaseData', result: 'purchase' }),
  inventoryWrite('DELETE', ['purchases', ':id'], 'purchases.write', 'deletePurchase', { parameter: 'id', result: 'deleted' }),
  inventoryRead(['bom'], 'bom.read', 'getBom', false),
  inventoryWrite('POST', ['bom', 'version'], 'bom.write', 'createBomVersion', { key: 'versionData', result: 'version' }),
  inventoryRead(['analytics'], 'finance.read', 'getAnalytics'),
  inventoryRead(['expenses'], 'expenses.read', 'getExpenses'),
  inventoryWrite('POST', ['expenses'], 'expenses.write', 'saveExpense', { key: 'expenseData', result: 'expense' }),
  inventoryWrite('DELETE', ['expenses', ':id'], 'expenses.write', 'deleteExpense', { parameter: 'id', result: 'deleted' }),
  route('GET', ['audit'], 'admin', ({ db, query }) => readAudit(db, query)),
  route('GET', ['backups'], 'admin', ({ db }) => listBackups(db)),
  route('POST', ['backups'], 'admin', async ({ db, user, request }) => createBackup(db, user, (await jsonBody(request)).label)),
  route('POST', ['backups', 'restore'], 'admin', async ({ db, user, request }) => {
    const { filename, confirmToken } = await jsonBody(request);
    if (typeof filename !== 'string') throw new RequestError(400, 'Choose a backup to restore.');
    return restoreBackup(db, user, filename, confirmToken);
  }),
  route('GET', ['sync', 'status'], 'admin', ({ db }) => inventoryStatus(db)),
  route('POST', ['sync', 'now'], 'admin', async ({ db }) => ({ success: true, status: await inventoryStatus(db) }))
];

export async function handleApi(request, parts, getSession, getDatabase) {
  const selected = routes.find(candidate => candidate.method === request.method && candidate.pattern.length === parts.length &&
    candidate.pattern.every((segment, i) => segment.startsWith(':') || segment === parts[i]));
  if (!selected) return response({ error: 'Endpoint not found.' }, 404);
  try {
    if (request.method !== 'GET') checkOrigin(request);
    const user = (await getSession())?.user;
    if (!user) throw new RequestError(401, 'Sign in to continue.');
    if (selected.access === 'admin' ? !isAdmin(user) : selected.access && !hasPermission(user, selected.access)) {
      throw new RequestError(403, 'You do not have permission for this action.');
    }
    const args = Object.fromEntries(selected.pattern.flatMap((part, i) => part.startsWith(':') ? [[part.slice(1), parts[i]]] : []));
    const params = new URL(request.url).searchParams;
    const result = await selected.handle({ request, db: await getDatabase(), user, args, params, query: Object.fromEntries(params) });
    return result instanceof Response ? result : response(result);
  } catch (error) {
    const status = typeof error.status === 'number' ? error.status : 500;
    if (status >= 500) console.error('Workspace API error', request.method, selected.pattern.join('/'), error.code || error.name);
    return response({ error: status === 500 ? 'The operation could not be completed.' : error.message }, status);
  }
}
