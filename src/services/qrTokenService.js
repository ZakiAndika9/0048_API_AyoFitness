import crypto from 'node:crypto';
import { pool, query } from '../db/pool.js';
import { hashToken } from '../utils/jwt.js';

function memberNotFound() { const error = new Error('Member tidak ditemukan.'); error.status = 404; return error; }

export async function regenerateMemberQr(memberId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const member = await client.query("SELECT id FROM users WHERE id = $1 AND role = 'member' AND is_active = TRUE FOR UPDATE", [memberId]);
    if (!member.rows[0]) throw memberNotFound();
    await client.query('UPDATE qr_tokens SET is_active = FALSE WHERE created_by = $1 AND is_active = TRUE', [memberId]);
    const tokenValue = crypto.randomBytes(16).toString('hex');
    const inserted = await client.query(
      `INSERT INTO qr_tokens (token_value, token_hash, is_active, expires_at, created_by)
       VALUES ($1, $2, TRUE, $3, $4)
       RETURNING id, token_value, is_active, expires_at, created_at`,
      [tokenValue, hashToken(tokenValue), null, memberId]
    );
    await client.query('COMMIT');
    return inserted.rows[0];
  } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
}

export async function revokeMemberQr(memberId) {
  const member = await query("SELECT id FROM users WHERE id = $1 AND role = 'member'", [memberId]);
  if (!member.rows[0]) throw memberNotFound();
  const result = await query('UPDATE qr_tokens SET is_active = FALSE WHERE created_by = $1 AND is_active = TRUE', [memberId]);
  return { member_id: memberId, revoked_count: result.rowCount };
}
