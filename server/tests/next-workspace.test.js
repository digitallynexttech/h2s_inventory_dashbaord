import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import XLSX from 'xlsx';

process.env.H2S_PG_DIR = mkdtempSync(path.join(tmpdir(), 'h2s-next-test-'));
delete process.env.DATABASE_URL;
delete process.env.VERCEL;

const { database, closeDatabase } = await import('../next/database.js');
const { initializeSchema } = await import('../next/schema.js');
const { hashPassword, authenticateCredentials, findAccount } = await import('../next/accounts.js');
const { handleApi } = await import('../next/api.js');
const { Inventory } = await import('../next/inventory.js');
const { saveInventory } = await import('../next/inventory-repository.js');
const { parseWorkbook, googleWorkbook } = await import('../next/workbook-parser.js');
const { saveWorkbook } = await import('../next/workbooks.js');

function workbookFile() {
  const book = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([['ORDER ID', 'Quantity'], ['SEED-ID', 5], ['NEXT-ID', 8]]);
  sheet.B3.f = 'B2+3';
  XLSX.utils.book_append_sheet(book, sheet, 'ORDER SUMMARY');
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([]), 'Empty tab');
  return XLSX.write(book, { bookType: 'xlsx', type: 'buffer' });
}

test('Next API preserves the Google seed, scopes uploaded files, and persists concurrent updates', async () => {
  try {
    const db = await database();
    await initializeSchema(db);
    const password = randomBytes(20).toString('base64url');
    const admin = { id: 'admin-test', role: 'admin' };
    await db.query(`
      INSERT INTO h2s_users (id,email,name,password_hash,role,created_at)
      VALUES ($1,'admin@example.test','Test Admin',$2,'admin',$3)
    `, [admin.id, await hashPassword(password), new Date().toISOString()]);
    await saveInventory(db, new Inventory({}).snapshot());

    const workbook = workbookFile();
    const parsed = await parseWorkbook(workbook, 'seed.xlsx');
    await db.transaction(tx => saveWorkbook(tx, {
      ...parsed, id: googleWorkbook.id, name: googleWorkbook.name, source: "Test workbook", kind: 'google'
    }));

    const request = async (pathname, { user = admin, method = 'GET', payload, raw, headers = {} } = {}) => {
      const url = new URL(pathname, 'http://localhost');
      const r = new Request(url, {
        method, headers: { ...(payload != null && { 'Content-Type': 'application/json' }), ...headers },
        body: payload != null ? JSON.stringify(payload) : raw
      });
      const response = await handleApi(r, url.pathname.split('/').filter(Boolean), async () => user ? { user } : null, database);
      return { status: response.status, data: response.status === 204 ? null : await response.json() };
    };

    assert.equal((await request('/workbooks', { user: null })).status, 401);
    const memberPassword = randomBytes(18).toString('base64url');
    const memberResponse = await request('/members', { method: 'POST', payload: {
      name: 'Test Member', email: 'member@example.test', password: memberPassword, role: 'admin', permissions: ['workbook.read']
    } });
    assert.equal(memberResponse.status, 201);
    const member = memberResponse.data;
    assert.equal(member.role, 'member');
    assert.equal((await request('/members', { user: member })).status, 403);
    const authResult = await authenticateCredentials({ email: 'member@example.test', password: memberPassword }, new Request('http://localhost'));
    assert.equal(authResult.id, member.id);

    const initial = await request('/workbooks/google-order-summary/0?q=next-id', { user: member });
    assert.equal(initial.data.rows[0].cells['1'].formula, 'B2+3');
    assert.equal(initial.data.rows[0].cells['1'].value, 8);
    const upload = { method: 'POST', raw: workbook, headers: { 'X-H2S-Filename': 'ops.xlsx' } };
    assert.equal((await request('/workbooks', { ...upload, user: member })).status, 403);
    assert.equal((await request('/workbooks', { ...upload, headers: { ...upload.headers, Origin: 'https://different.example' } })).status, 403);
    const imported = await request('/workbooks', upload);
    assert.equal(imported.status, 201);
    assert.equal((await request('/workbooks', upload)).data.id, imported.data.id);
    assert.equal((await request('/workbooks')).data.workbooks.length, 2);
    assert.equal((await request('/workbooks/' + imported.data.id + '/1')).data.total, 0);

    const csv = await request('/workbooks', {
      method: 'POST', raw: 'Identifier,Status\n00123,Delivered', headers: { 'X-H2S-Filename': 'orders.csv' }
    });
    assert.equal(csv.status, 201);
    assert.equal((await request('/workbooks/' + csv.data.id + '/0')).data.rows[0].cells[0].value, '00123');
    const rejected = await request('/workbooks', { method: 'POST', raw: 'invalid', headers: { 'X-H2S-Filename': 'bad.xlsx' } });
    assert.equal(rejected.status, 400);
    assert.equal((await request('/workbooks')).data.workbooks.length, 3);

    const sales = ['NEW-A', 'NEW-B'].map(orderId => request('/sales', { method: 'POST', payload: {
      orderData: { orderId, date: '2026-12-01', qty: 1, totalAmount: 118, dispatched: 'NO', status: 'PENDING' }
    } }));
    assert.deepEqual((await Promise.all(sales)).map(item => item.status), [200, 200]);
    const saved = await request('/sales');
    assert.deepEqual(saved.data.map(order => order.orderId).sort(), ['NEW-A', 'NEW-B']);
    const duplicate = await request('/sales', { method: 'POST', payload: {
      recordMode: 'create', orderData: { orderId: 'NEW-A', qty: 7 }
    } });
    assert.equal(duplicate.status, 409);
    assert.equal((await request('/sales')).data.find(order => order.orderId === 'NEW-A').qty, 1);
    const missing = await request('/sales', { method: 'POST', payload: {
      recordMode: 'edit', orderData: { orderId: 'NOT-FOUND', qty: 7 }
    } });
    assert.equal(missing.status, 404);
    const backup = await request('/backups', { method: 'POST', payload: { label: 'QA' } });
    assert.equal(backup.status, 200);
    await request('/sales/NEW-A', { method: 'DELETE' });
    const restore = await request('/backups/restore', { method: 'POST', payload: {
      filename: backup.data.filename, confirmToken: 'CONFIRM_RESTORE'
    } });
    assert.equal(restore.status, 200);

    const update = await request('/members/' + member.id, { method: 'PATCH', payload: { active: false } });
    assert.equal(update.data.active, false);
    const account = await findAccount(member.id);
    assert.equal(account.auth_version, 2);
    assert.equal(await authenticateCredentials({ email: 'member@example.test', password: memberPassword }, new Request('http://localhost')), null);

    await closeDatabase();
    assert.equal((await request('/sales')).data.length, 2);
    assert.equal((await request('/workbooks')).data.workbooks.length, 3);
    assert.equal((await request('/audit')).data.some(entry => entry.action === 'IMPORT'), true);
  } finally {
    await closeDatabase();
  }
});
