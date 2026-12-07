import { createHash, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { normalizePermissions, permissions } from '../services/permissions.js';
import { database } from './database.js';
import { makeAuditEntry, writeAudit } from './audit.js';
import { RequestError } from './errors.js';

const dummyHash = bcrypt.hashSync(randomUUID(), 12);
const minute = 60_000;

export function publicAccount(row) {
  return {
    id: row.id, email: row.email, name: row.name, role: row.role, active: row.active,
    permissions: row.role === 'admin' ? permissions.map(permission => permission.id) : row.permissions
  };
}

export function validateIdentity(input) {
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new RequestError(400, 'Enter a valid email address.');
  if (!name || name.length > 100) throw new RequestError(400, 'Enter a name of up to 100 characters.');
  return { email, name };
}

export async function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 12 || Buffer.byteLength(password) > 72) {
    throw new RequestError(400, 'Use a password with at least 12 characters and at most 72 bytes.');
  }
  return await bcrypt.hash(password, 12);
}

export async function findAccount(id) {
  return (await (await database()).query('SELECT * FROM h2s_users WHERE id = $1', [id]))[0] ?? null;
}

function digest(input) {
  return createHash('sha256').update(input).digest('hex');
}

export async function authenticateCredentials(input, request) {
  const db = await database();
  const email = typeof input.email === 'string' && input.email.length <= 254 ? input.email.trim().toLowerCase() : '';
  const password = typeof input.password === 'string' && Buffer.byteLength(input.password) <= 72 ? input.password : '';
  const source = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim().slice(0, 60) || 'local';
  const bucket = Math.floor(Date.now() / (15 * minute));
  const identity = digest('account:' + email);
  const network = digest('network:' + source);

  const limited = await db.transaction(async tx => {
    await tx.query('DELETE FROM h2s_login_attempts WHERE bucket < $1', [bucket - 2]);
    const rows = await tx.query(`
      INSERT INTO h2s_login_attempts (identity, bucket) VALUES ($1, $3), ($2, $3)
      ON CONFLICT (identity, bucket) DO UPDATE SET attempts = LEAST(h2s_login_attempts.attempts + 1, 101)
      RETURNING identity, attempts
    `, [identity, network, bucket]);
    return rows.some(row => row.attempts > (row.identity === identity ? 12 : 100));
  });
  if (limited) throw new RequestError(429, 'Too many sign-in attempts. Try again in 15 minutes.');
  const row = (await db.query('SELECT * FROM h2s_users WHERE email = $1', [email]))[0];
  const matched = await bcrypt.compare(password, row?.password_hash ?? dummyHash);
  if (!row?.active || !matched) return null;
  await db.query('DELETE FROM h2s_login_attempts WHERE identity = $1 AND bucket = $2', [identity, bucket]);
  return { ...publicAccount(row), authVersion: row.auth_version, remember: input.remember === 'true' };
}

export async function listMembers(db) {
  const rows = await db.query("SELECT * FROM h2s_users WHERE role = 'member' ORDER BY lower(name), email");
  return { members: rows.map(publicAccount), permissions };
}

export async function createMember(db, actor, input) {
  const { email, name } = validateIdentity(input);
  const granted = normalizePermissions(input.permissions ?? []);
  const passwordHash = await hashPassword(input.password);
  return await db.transaction(async tx => {
    const rows = await tx.query(`
      INSERT INTO h2s_users (id, email, name, password_hash, role, permissions, created_at)
      VALUES ($1, $2, $3, $4, 'member', $5::text::jsonb, $6)
      ON CONFLICT (email) DO NOTHING RETURNING *
    `, [randomUUID(), email, name, passwordHash, JSON.stringify(granted), new Date().toISOString()]);
    if (!rows.length) throw new RequestError(409, 'That email is already assigned to an account.');
    const member = publicAccount(rows[0]);
    await writeAudit(tx, [makeAuditEntry({ table: 'MEMBERS', action: 'CREATE', recordId: member.id, newValues: member, userId: actor.id, userRole: actor.role })]);
    return member;
  });
}

export async function updateMember(db, actor, id, input) {
  const passwordHash = input.password === undefined ? null : await hashPassword(input.password);
  const granted = input.permissions === undefined ? null : normalizePermissions(input.permissions);
  if (input.active !== undefined && typeof input.active !== 'boolean') throw new RequestError(400, 'Provide a valid account status.');
  return await db.transaction(async tx => {
    const [previous] = await tx.query("SELECT * FROM h2s_users WHERE id = $1 AND role = 'member' FOR UPDATE", [id]);
    if (!previous) throw new RequestError(404, 'Member not found.');
    const active = input.active ?? previous.active;
    const version = previous.auth_version + (passwordHash || active !== previous.active ? 1 : 0);
    const [row] = await tx.query(`
      UPDATE h2s_users SET permissions = $2::text::jsonb, active = $3, password_hash = $4, auth_version = $5 WHERE id = $1 RETURNING *
    `, [id, JSON.stringify(granted ?? previous.permissions), active, passwordHash ?? previous.password_hash, version]);
    const member = publicAccount(row);
    await writeAudit(tx, [makeAuditEntry({ table: 'MEMBERS', action: 'UPDATE', recordId: member.id, previousValues: publicAccount(previous), newValues: member, userId: actor.id, userRole: actor.role })]);
    return member;
  });
}

export async function changePassword(db, user, input) {
  const candidate = typeof input.current === 'string' && Buffer.byteLength(input.current) <= 72 ? input.current : '';
  const row = await findAccount(user.id);
  if (!row?.active || !(await bcrypt.compare(candidate, row.password_hash))) throw new RequestError(400, 'The current password is incorrect.');
  const replacement = await hashPassword(input.password);
  const updated = await db.query(`
    UPDATE h2s_users SET password_hash = $2, auth_version = auth_version + 1
    WHERE id = $1 AND active AND auth_version = $3 RETURNING id
  `, [user.id, replacement, row.auth_version]);
  if (!updated.length) throw new RequestError(409, 'Your account changed. Sign in again.');
}
