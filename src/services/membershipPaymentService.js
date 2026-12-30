import crypto from 'node:crypto';
import { pool, query } from '../db/pool.js';
import { validatePayment, jakartaDateFilter } from '../utils/payment.js';
import { membershipRevenueReport } from './reportService.js';

const SELECT_PAYMENT = `SELECT mp.*,
  CASE WHEN EXISTS (SELECT 1 FROM subscriptions s WHERE s.id = mp.subscription_id AND s.status = 'cancelled')
       THEN 'cancelled' ELSE mp.status::text END AS status,
  u.full_name AS member_name, u.email AS member_email, p.name AS plan_name,
  p.duration_days AS plan_duration_days, recorder.full_name AS recorded_by_name
  FROM membership_payments mp JOIN users u ON u.id = mp.member_id
  JOIN membership_plans p ON p.id = mp.plan_id JOIN users recorder ON recorder.id = mp.recorded_by`;
function error(message, status) { return Object.assign(new Error(message), { status }); }

export async function insertMembershipPayment(client, sub, method, recordedBy) {
  if (sub.price_snapshot == null || !Number.isFinite(Number(sub.price_snapshot)) || Number(sub.price_snapshot) <= 0) throw error('Paket membership tidak memiliki snapshot harga yang valid.', 400);
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = `MPY/${new Date().toISOString().slice(0, 10).replaceAll('-', '')}/${crypto.randomInt(0, 1000000).toString().padStart(6, '0')}`;
    const inserted = await client.query(`INSERT INTO membership_payments (subscription_id, plan_id, member_id, amount, payment_method, transaction_code, status, recorded_by)
      VALUES ($1, $2, $3, $4, $5, $6, 'confirmed', $7) ON CONFLICT (transaction_code) DO NOTHING RETURNING *`,
    [sub.id, sub.plan_id, sub.user_id, sub.price_snapshot, method, code, recordedBy]);
    if (inserted.rows[0]) return inserted.rows[0];
  }
  throw error('Gagal membuat kode transaksi unik. Coba lagi.', 409);
}

export async function createMembershipPayment(data, recordedBy) {
  validatePayment(data);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query('SELECT id, user_id, plan_id, status, price_snapshot FROM subscriptions WHERE id = $1 FOR UPDATE', [data.subscription_id]);
    const sub = result.rows[0];
    if (!sub) throw error('Membership tidak ditemukan.', 404);
    if (sub.status !== 'active') throw error('Membership tidak aktif.', 409);
    if (sub.price_snapshot == null) throw error('Membership lama tidak memiliki snapshot harga. Pembayaran historis tidak dapat dibuat.', 409);
    const existing = await client.query("SELECT id FROM membership_payments WHERE subscription_id = $1", [sub.id]);
    if (existing.rows[0]) throw error('Pembayaran untuk membership ini sudah tercatat.', 409);
    const payment = await insertMembershipPayment(client, sub, data.payment_method, recordedBy);
    await client.query('COMMIT');
    return payment;
  } catch (err) { await client.query('ROLLBACK'); if (err.code === '23505') throw error('Pembayaran untuk membership ini sudah tercatat.', 409); throw err; } finally { client.release(); }
}

export async function listMembershipPayments({ q, from, to, status, payment_method, member_id, page = 1, limit = 20 }) {
  const values = [];
  const filters = jakartaDateFilter('mp.created_at', from, to, values);
  for (const [column, value] of [['status', status], ['payment_method', payment_method], ['member_id', member_id]]) {
    if (value) { values.push(value); filters.push(`mp.${column} = $${values.length}`); }
  }
  if (q) { values.push(`%${q}%`); filters.push(`(mp.transaction_code ILIKE $${values.length} OR u.full_name ILIKE $${values.length} OR p.name ILIKE $${values.length})`); }
  const where = filters.length ? ` WHERE ${filters.join(' AND ')}` : '';
  const count = await query(`SELECT COUNT(*)::int AS total FROM membership_payments mp JOIN users u ON u.id = mp.member_id JOIN membership_plans p ON p.id = mp.plan_id${where}`, values);
  const result = await query(`${SELECT_PAYMENT}${where} ORDER BY mp.created_at DESC, mp.id DESC LIMIT $${values.length + 1} OFFSET $${values.length + 2}`, [...values, limit, (page - 1) * limit]);
  return { items: result.rows, pagination: { page, limit, total: count.rows[0].total } };
}
export async function getMembershipPayment(id) {
  const result = await query(`${SELECT_PAYMENT} WHERE mp.id = $1`, [id]);
  if (!result.rows[0]) throw error('Pembayaran membership tidak ditemukan.', 404);
  return result.rows[0];
}
export async function cancelMembershipPayment(id, reason) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query('SELECT id, status FROM membership_payments WHERE id = $1 FOR UPDATE', [id]);
    if (!result.rows[0]) throw error('Pembayaran membership tidak ditemukan.', 404);
    if (result.rows[0].status === 'cancelled') throw error('Pembayaran ini sudah dibatalkan.', 409);
    const updated = await client.query("UPDATE membership_payments SET status = 'cancelled', cancellation_reason = $1, cancelled_at = now(), updated_at = now() WHERE id = $2 RETURNING *", [reason.trim(), id]);
    await client.query('COMMIT');
    return updated.rows[0];
  } catch (err) { await client.query('ROLLBACK'); throw err; } finally { client.release(); }
}
export async function getMembershipRevenue({ from, to, payment_method }) {
  return membershipRevenueReport({ from, to, metode: payment_method });
}
