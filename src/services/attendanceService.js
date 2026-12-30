import { pool, query } from '../db/pool.js';

const SELECT_ATTENDANCE = `
 SELECT a.id, a.user_id, a.check_in_at,
        to_char(a.attendance_date, 'YYYY-MM-DD') AS attendance_date,
        a.status, a.method, a.recorded_by, a.updated_by, a.created_at, a.updated_at,
        u.member_code, u.full_name AS member_name, u.email AS member_email,
        recorder.full_name AS recorded_by_name, updater.full_name AS updated_by_name
 FROM attendance a
 JOIN users u ON u.id = a.user_id
 JOIN users recorder ON recorder.id = a.recorded_by
 LEFT JOIN users updater ON updater.id = a.updated_by`;
function error(message, status) { const result = new Error(message); result.status = status; return result; }
function attendanceDetail(row) { return row; }

const TODAY = "(now() AT TIME ZONE 'Asia/Jakarta')::date";
const PAID_ACTIVE_MEMBERSHIP = `s.status = 'active' AND ${TODAY} BETWEEN s.start_date AND s.end_date
  AND EXISTS (SELECT 1 FROM membership_payments mp
              WHERE mp.subscription_id = s.id AND mp.member_id = s.user_id AND mp.status = 'confirmed')`;

export async function checkIn(tokenValue, recordedBy) {
  return recordCheckIn({ tokenValue, recordedBy, method: 'QR' });
}

export async function manualCheckIn(memberId, recordedBy) {
  return recordCheckIn({ memberId, recordedBy, method: 'MANUAL' });
}

async function recordCheckIn({ tokenValue, memberId, recordedBy, method }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Resolve QR owner without locking token first. Both paths lock user before token.
    if (method === 'QR') {
      const owner = await client.query('SELECT created_by FROM qr_tokens WHERE token_value = $1', [tokenValue]);
      if (!owner.rows[0]) throw error('Token QR tidak valid atau sudah dicabut.', 404);
      memberId = owner.rows[0].created_by;
    }
    const users = await client.query(
      `SELECT id AS user_id, member_code, full_name, email, is_active FROM users WHERE id = $1 AND role = 'member' FOR UPDATE`, [memberId]
    );
    const member = users.rows[0];
    if (!member) throw error('Member tidak ditemukan.', 404);
    if (!member.is_active) throw error('Akun member tidak aktif. Check-in ditolak.', 403);
    if (method === 'QR') {
      const token = await client.query(
        `SELECT id FROM qr_tokens WHERE token_value = $1 AND created_by = $2
         AND is_active = TRUE AND (expires_at IS NULL OR expires_at > now()) FOR UPDATE`, [tokenValue, memberId]
      );
      if (!token.rows[0]) throw error('Token QR tidak valid atau sudah dicabut.', 404);
    }
    const membership = await client.query(
      `SELECT s.id, to_char(s.end_date, 'YYYY-MM-DD') AS end_date, p.name AS plan_name,
       CASE WHEN s.status = 'active' AND ${TODAY} BETWEEN s.start_date AND s.end_date THEN 'active'
            WHEN ${TODAY} > s.end_date THEN 'expired' ELSE 'inactive' END AS effective_status
       FROM subscriptions s JOIN membership_plans p ON p.id = s.plan_id
       WHERE s.user_id = $1 AND ${PAID_ACTIVE_MEMBERSHIP}
       ORDER BY s.end_date DESC LIMIT 1 FOR SHARE OF s`, [member.user_id]
    );
    if (!membership.rows[0]) throw error('Membership tidak aktif. Check-in ditolak.', 403);
    const duplicate = await client.query(`SELECT id FROM attendance WHERE user_id = $1 AND attendance_date = ${TODAY}`,  [member.user_id]);
    if (duplicate.rows[0]) throw error('Member ini sudah check-in hari ini.', 409);
    const inserted = await client.query(
      `INSERT INTO attendance (user_id, check_in_at, attendance_date, status, recorded_by, method)
       VALUES ($1, now(), ${TODAY}, 'present', $2, $3)
       RETURNING id, user_id, check_in_at, to_char(attendance_date, 'YYYY-MM-DD') AS attendance_date,
                 status, method, recorded_by, created_at, updated_at`,
      [member.user_id, recordedBy, method]
    );
    await client.query('COMMIT');
    return { ...inserted.rows[0], member: { id: member.user_id, name: member.full_name, member_code: member.member_code, email: member.email }, membership: { plan: membership.rows[0].plan_name, end_date: membership.rows[0].end_date, effective_status: membership.rows[0].effective_status } };
  } catch (caught) { await client.query('ROLLBACK'); if (caught.code === '23505') throw error('Member ini sudah check-in hari ini.', 409); throw caught; } finally { client.release(); }
}

export async function listCheckInMembers(filters) {
  const values = [];
  let where = `u.role = 'member' AND u.is_active = TRUE AND EXISTS (
    SELECT 1 FROM subscriptions s JOIN membership_plans p ON p.id = s.plan_id
    WHERE s.user_id = u.id AND ${PAID_ACTIVE_MEMBERSHIP}
  )`;
  if (filters.q) {
    // Search text literally, not as caller-supplied LIKE wildcards.
    values.push(`%${filters.q.replace(/[\\%_]/g, '\\$&')}%`);
    where += ` AND (u.full_name ILIKE $1 OR u.member_code ILIKE $1 OR u.email ILIKE $1 OR u.phone ILIKE $1 OR u.id::text ILIKE $1)`;
  }
  const count = await query(`SELECT COUNT(*)::int AS total FROM users u WHERE ${where}`, values);
  values.push(filters.limit, (filters.page - 1) * filters.limit);
  const result = await query(`
    SELECT u.id, u.member_code, u.full_name AS name, u.is_active,
           COALESCE(m.effective_status, 'inactive') AS membership_status,
           m.plan_name, to_char(m.end_date, 'YYYY-MM-DD') AS end_date,
           EXISTS (SELECT 1 FROM attendance a WHERE a.user_id = u.id AND a.attendance_date = ${TODAY}) AS checked_in_today,
           (u.is_active AND COALESCE(m.effective_status = 'active', FALSE)
            AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.user_id = u.id AND a.attendance_date = ${TODAY})) AS can_check_in
    FROM users u
    LEFT JOIN LATERAL (
      SELECT p.name AS plan_name, s.end_date,
             CASE WHEN s.status = 'active' AND ${TODAY} BETWEEN s.start_date AND s.end_date THEN 'active'
                  WHEN s.status = 'expired' OR (s.status = 'active' AND ${TODAY} > s.end_date) THEN 'expired'
                  ELSE 'inactive' END AS effective_status
      FROM subscriptions s JOIN membership_plans p ON p.id = s.plan_id
      WHERE s.user_id = u.id AND ${PAID_ACTIVE_MEMBERSHIP}
      ORDER BY (s.status = 'active' AND ${TODAY} BETWEEN s.start_date AND s.end_date) DESC,
               s.end_date DESC, s.created_at DESC, s.id
      LIMIT 1
    ) m ON TRUE
    WHERE ${where}
    ORDER BY lower(u.full_name), u.id LIMIT $${values.length - 1} OFFSET $${values.length}`, values);
  return { items: result.rows, pagination: { page: filters.page, limit: filters.limit, total: count.rows[0].total } };
}

export async function listAttendance(filters, requester) {
  const values = []; const clauses = [];
  const userId = requester.role === 'member' ? requester.id : filters.user_id;
  if (userId) { values.push(userId); clauses.push(`a.user_id = $${values.length}`); }
  if (filters.date) { values.push(filters.date); clauses.push(`a.attendance_date = $${values.length}`); }
  if (filters.from) { values.push(filters.from); clauses.push(`a.attendance_date >= $${values.length}`); }
  if (filters.to) { values.push(filters.to); clauses.push(`a.attendance_date <= $${values.length}`); }
  if (filters.q) { values.push(`%${filters.q}%`); clauses.push(`(u.full_name ILIKE $${values.length} OR a.attendance_date::text ILIKE $${values.length})`); }
  const where = clauses.length ? ` WHERE ${clauses.join(' AND ')}` : '';
  const count = await query(`SELECT COUNT(*)::int AS total FROM attendance a JOIN users u ON u.id = a.user_id${where}`, values);
  values.push(filters.limit, (filters.page - 1) * filters.limit);
  const result = await query(`${SELECT_ATTENDANCE}${where} ORDER BY a.check_in_at DESC LIMIT $${values.length - 1} OFFSET $${values.length}`, values);
  return { items: result.rows.map(attendanceDetail), pagination: { page: filters.page, limit: filters.limit, total: count.rows[0].total } };
}

export async function getAttendance(id, requester) {
  const result = await query(`${SELECT_ATTENDANCE} WHERE a.id = $1`, [id]);
  const row = result.rows[0];
  if (!row) throw error('Catatan absensi tidak ditemukan.', 404);
  if (requester.role !== 'admin' && requester.id !== row.user_id) throw error('Anda tidak berhak mengakses catatan absensi ini.', 403);
  return attendanceDetail(row);
}

export async function correctAttendance(id, data, updatedBy) {
  const fields = []; const values = [];
  if (data.check_in_at !== undefined) {
    values.push(data.check_in_at);
    // Tanggal kehadiran ikut tanggal kalender dari waktu check-in yang dikoreksi.
    fields.push(`check_in_at = $${values.length}`);
    fields.push(`attendance_date = ($${values.length}::timestamptz AT TIME ZONE 'Asia/Jakarta')::date`);
  }
  if (data.status !== undefined) { values.push(data.status); fields.push(`status = $${values.length}`); }
  values.push(updatedBy); fields.push(`updated_by = $${values.length}`); fields.push("updated_at = now()"); values.push(id);
  const result = await query(`UPDATE attendance SET ${fields.join(', ')} WHERE id = $${values.length} RETURNING id`, values);
  if (!result.rows[0]) throw error('Catatan absensi tidak ditemukan.', 404);
  return getAttendance(id, { role: 'admin', id: updatedBy });
}

export async function deleteAttendance(id) {
  const result = await query('DELETE FROM attendance WHERE id = $1 RETURNING id', [id]);
  if (!result.rows[0]) throw error('Catatan absensi tidak ditemukan.', 404);
  return { id, confirmation: 'Catatan absensi yang salah telah dihapus.' };
}
