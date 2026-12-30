import { pool, query } from '../db/pool.js';

// CRUDS-4 Kategori Produk
const COLUMNS = 'id, name, description, is_active, created_at, updated_at';
function notFound() { const error = new Error('Kategori tidak ditemukan.'); error.status = 404; return error; }
export async function listCategories({ q, isActive, page, limit }) {
  const values = []; const filters = [];
  if (isActive !== undefined) { values.push(isActive); filters.push(`is_active = $${values.length}`); }
  if (q) { values.push(`%${q}%`); filters.push(`(name ILIKE $${values.length} OR COALESCE(description, '') ILIKE $${values.length})`); }
  const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
  const count = await query(`SELECT COUNT(*)::int AS total FROM categories ${where}`, values);
  values.push(limit, (page - 1) * limit);
  const rows = await query(`SELECT ${COLUMNS} FROM categories ${where} ORDER BY name LIMIT $${values.length - 1} OFFSET $${values.length}`, values);
  return { items: rows.rows, pagination: { page, limit, total: count.rows[0].total } };
}
export async function createCategory({ name, description, is_active }) { const result = await query(`INSERT INTO categories (name, description, is_active) VALUES ($1, $2, $3) RETURNING ${COLUMNS}`, [name.trim(), description?.trim() || null, is_active ?? true]); return result.rows[0]; }
export async function getCategory(id) { const result = await query(`SELECT ${COLUMNS} FROM categories WHERE id = $1`, [id]); if (!result.rows[0]) throw notFound(); return result.rows[0]; }
export async function updateCategory(id, data) { const fields = []; const values = []; for (const [key, value] of Object.entries(data)) { values.push(key === 'name' || key === 'description' ? (value?.trim() || null) : value); fields.push(`${key} = $${values.length}`); } fields.push('updated_at = now()'); values.push(id); const result = await query(`UPDATE categories SET ${fields.join(', ')} WHERE id = $${values.length} RETURNING ${COLUMNS}`, values); if (!result.rows[0]) throw notFound(); return result.rows[0]; }
export async function deleteCategory(id) { const client = await pool.connect(); try { await client.query('BEGIN'); const category = await client.query('SELECT id FROM categories WHERE id = $1 FOR UPDATE', [id]); if (!category.rows[0]) throw notFound(); const used = await client.query('SELECT EXISTS (SELECT 1 FROM products WHERE category_id = $1) AS used', [id]); const softDelete = used.rows[0].used; if (softDelete) await client.query('UPDATE categories SET is_active = FALSE, updated_at = now() WHERE id = $1', [id]); else await client.query('DELETE FROM categories WHERE id = $1', [id]); await client.query('COMMIT'); return { id, deletion: softDelete ? 'soft' : 'hard' }; } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); } }
