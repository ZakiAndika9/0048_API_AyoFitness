import crypto from 'node:crypto';
import { pool, query } from '../db/pool.js';
import { hashPassword } from '../utils/password.js';
import { hashToken } from '../utils/jwt.js';

// CRUDS-1 Member
const USER_COLUMNS = 'id, member_code, full_name, email, phone, role, is_active, created_at, updated_at';
const QUALIFIED_USER_COLUMNS = USER_COLUMNS.split(', ').map((column) => `u.${column}`).join(', ');

function toMember(row, includeQrToken = false) {
  const member = {
    id: row.id,
    name: row.full_name,
    member_code: row.member_code ?? null,
    email: row.email,
    phone: row.phone,
    role: row.role,
    is_active: row.is_active,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
  if (includeQrToken && row.token_value) {
    member.qr_token = {
      token_value: row.token_value,
      is_active: row.qr_is_active,
      expires_at: row.qr_expires_at
    };
  }
  return member;
}

function notFound() {
  const error = new Error('Member tidak ditemukan.');
  error.status = 404;
  return error;
}

export async function listMembers({ q, isActive, page, limit }) {
  const filters = ['role = $1'];
  const values = ['member'];
  if (isActive !== undefined) {
    values.push(isActive);
    filters.push(`is_active = $${values.length}`);
  }
  if (q) {
    values.push(`%${q}%`);
    const position = values.length;
    filters.push(`(full_name ILIKE $${position} OR email ILIKE $${position} OR phone ILIKE $${position} OR member_code ILIKE $${position} OR CAST(id AS TEXT) ILIKE $${position})`);
  }
  const where = `WHERE ${filters.join(' AND ')}`;
  const offset = (page - 1) * limit;
  values.push(limit, offset);
  const [rowsResult, countResult] = await Promise.all([
    query(`SELECT ${USER_COLUMNS} FROM users ${where} ORDER BY created_at DESC LIMIT $${values.length - 1} OFFSET $${values.length}`, values),
    query(`SELECT COUNT(*)::int AS total FROM users ${where}`, values.slice(0, -2))
  ]);
  return {
    items: rowsResult.rows.map((row) => toMember(row)),
    pagination: { page, limit, total: countResult.rows[0].total }
  };
}

export async function createMember({ name, email, password, phone, is_active }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `INSERT INTO users (full_name, email, phone, password_hash, role, is_active)
       VALUES ($1, $2, $3, $4, 'member', $5)
       RETURNING ${USER_COLUMNS}`,
      [name.trim(), email.trim().toLowerCase(), phone?.trim() || null, await hashPassword(password), is_active ?? true]
    );
    const member = result.rows[0];
    const tokenValue = crypto.randomBytes(16).toString('hex');
    await client.query(
      `INSERT INTO qr_tokens (token_value, token_hash, is_active, expires_at, created_by)
       VALUES ($1, $2, $5, $3, $4)`,
      [tokenValue, hashToken(tokenValue), null, member.id, member.is_active]
    );
    await client.query('COMMIT');
    return toMember(member);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function getMember(id) {
  const result = await query(
    `SELECT ${QUALIFIED_USER_COLUMNS}, qt.token_value, qt.is_active AS qr_is_active, qt.expires_at AS qr_expires_at
     FROM users u
     LEFT JOIN LATERAL (
       SELECT token_value, is_active, expires_at FROM qr_tokens
       WHERE created_by = u.id AND is_active = TRUE AND (expires_at IS NULL OR expires_at > now()) ORDER BY created_at DESC LIMIT 1
     ) qt ON TRUE
     WHERE u.id = $1 AND u.role = 'member'`,
    [id]
  );
  if (!result.rows[0]) throw notFound();
  return toMember(result.rows[0], true);
}

export async function updateMember(id, { name, phone, is_active: isActive }, isAdmin) {
  const fields = [];
  const values = [];
  if (name !== undefined) {
    values.push(name.trim());
    fields.push(`full_name = $${values.length}`);
  }
  if (phone !== undefined) {
    values.push(phone?.trim() || null);
    fields.push(`phone = $${values.length}`);
  }
  if (isAdmin && isActive !== undefined) {
    values.push(isActive);
    fields.push(`is_active = $${values.length}`);
    if (!isActive) fields.push('auth_version = auth_version + 1');
  }
  if (!fields.length) {
    const error = new Error('Tidak ada data yang dapat diperbarui.');
    error.status = 400;
    throw error;
  }
  fields.push('updated_at = now()');
  values.push(id);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const before = await client.query("SELECT is_active FROM users WHERE id = $1 AND role = 'member' FOR UPDATE", [id]);
    if (!before.rows[0]) throw notFound();
    const result = await client.query(
      `UPDATE users SET ${fields.join(', ')} WHERE id = $${values.length} AND role = 'member' RETURNING ${USER_COLUMNS}`, values);
    if (isAdmin && isActive === false) {
      await client.query('UPDATE qr_tokens SET is_active = FALSE WHERE created_by = $1', [id]);
      await client.query('UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, now()) WHERE user_id = $1', [id]);
    } else if (isAdmin && isActive === true && !before.rows[0].is_active) {
      await client.query('UPDATE qr_tokens SET is_active = FALSE WHERE created_by = $1', [id]);
      await client.query('UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, now()) WHERE user_id = $1', [id]);
      const token = crypto.randomBytes(16).toString('hex');
      await client.query('INSERT INTO qr_tokens (token_value, token_hash, is_active, created_by) VALUES ($1, $2, TRUE, $3)', [token, hashToken(token), id]);
    }
    await client.query('COMMIT');
    return toMember(result.rows[0]);
  } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
}

export async function deleteMember(id, currentUserId) {
  if (id === currentUserId) {
    const error = new Error('Admin tidak dapat menghapus akun sendiri.');
    error.status = 400;
    throw error;
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const memberResult = await client.query("SELECT id FROM users WHERE id = $1 AND role = 'member' FOR UPDATE", [id]);
    if (!memberResult.rows[0]) throw notFound();
    const references = await client.query(
      `SELECT EXISTS (SELECT 1 FROM subscriptions WHERE user_id = $1)
           OR EXISTS (SELECT 1 FROM attendance WHERE user_id = $1)
           OR EXISTS (SELECT 1 FROM sales WHERE member_id = $1)
           OR EXISTS (SELECT 1 FROM sales WHERE cashier_admin_id = $1) AS has_history`,
      [id]
    );
    const softDelete = references.rows[0].has_history;
    if (softDelete) {
      await client.query('UPDATE users SET is_active = FALSE, auth_version = auth_version + 1, updated_at = now() WHERE id = $1', [id]);
      await client.query('UPDATE qr_tokens SET is_active = FALSE WHERE created_by = $1', [id]);
      await client.query('UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, now()) WHERE user_id = $1', [id]);
    } else {
      await client.query('DELETE FROM qr_tokens WHERE created_by = $1', [id]);
      await client.query('DELETE FROM refresh_tokens WHERE user_id = $1', [id]);
      await client.query('DELETE FROM users WHERE id = $1', [id]);
    }
    await client.query('COMMIT');
    return { id, deletion: softDelete ? 'soft' : 'hard' };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
