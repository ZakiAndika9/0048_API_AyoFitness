import { pool, query } from '../db/pool.js';

// CRUDS-2 Paket Membership
const COLUMNS = 'id, name, description, duration_days, price, is_active, created_at, updated_at';

function notFound() {
  const error = new Error('Paket membership tidak ditemukan.');
  error.status = 404;
  return error;
}

export async function listPlans({ q, isActive, page, limit }) {
  const filters = [];
  const values = [];
  if (isActive !== undefined) {
    values.push(isActive);
    filters.push(`is_active = $${values.length}`);
  }
  if (q) {
    values.push(`%${q}%`);
    filters.push(`(name ILIKE $${values.length} OR COALESCE(description, '') ILIKE $${values.length})`);
  }
  const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
  const count = await query(`SELECT COUNT(*)::int AS total FROM membership_plans ${where}`, values);
  values.push(limit, (page - 1) * limit);
  const result = await query(`SELECT ${COLUMNS} FROM membership_plans ${where} ORDER BY created_at DESC LIMIT $${values.length - 1} OFFSET $${values.length}`, values);
  return { items: result.rows, pagination: { page, limit, total: count.rows[0].total } };
}

export async function createPlan({ name, description, duration_days, price, is_active }) {
  const result = await query(
    `INSERT INTO membership_plans (name, description, duration_days, price, is_active)
     VALUES ($1, $2, $3, $4, $5) RETURNING ${COLUMNS}`,
    [name.trim(), description?.trim() || null, duration_days, price ?? null, is_active ?? true]
  );
  return result.rows[0];
}

export async function getPlan(id) {
  const result = await query(`SELECT ${COLUMNS} FROM membership_plans WHERE id = $1`, [id]);
  if (!result.rows[0]) throw notFound();
  return result.rows[0];
}

export async function updatePlan(id, data) {
  const fields = [];
  const values = [];
  for (const [column, value] of Object.entries(data)) {
    if (value === undefined) continue;
    values.push(column === 'name' || column === 'description' ? (value?.trim() || null) : value);
    fields.push(`${column} = $${values.length}`);
  }
  if (!fields.length) {
    const error = new Error('Tidak ada data yang dapat diperbarui.');
    error.status = 400;
    throw error;
  }
  fields.push('updated_at = now()');
  values.push(id);
  const result = await query(`UPDATE membership_plans SET ${fields.join(', ')} WHERE id = $${values.length} RETURNING ${COLUMNS}`, values);
  if (!result.rows[0]) throw notFound();
  return result.rows[0];
}

export async function deletePlan(id) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const plan = await client.query('SELECT id FROM membership_plans WHERE id = $1 FOR UPDATE', [id]);
    if (!plan.rows[0]) throw notFound();
    const used = await client.query('SELECT EXISTS (SELECT 1 FROM subscriptions WHERE plan_id = $1) AS has_subscriptions', [id]);
    const softDelete = used.rows[0].has_subscriptions;
    if (softDelete) await client.query('UPDATE membership_plans SET is_active = FALSE, updated_at = now() WHERE id = $1', [id]);
    else await client.query('DELETE FROM membership_plans WHERE id = $1', [id]);
    await client.query('COMMIT');
    return { id, deletion: softDelete ? 'soft' : 'hard' };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
