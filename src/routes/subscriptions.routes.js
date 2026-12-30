import { Router } from 'express';
import { z } from 'zod';
import * as controller from '../controllers/subscriptionsController.js';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/role.js';
import { validateBody } from '../middleware/validate.js';
import { fail } from '../utils/response.js';

const router = Router();
const uuid = z.string().uuid('ID harus berupa UUID valid.');
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD.');
const statuses = z.enum(['active', 'expired', 'cancelled'], 'Status membership tidak valid.');
// Saat dibuat, tanggal mulai opsional (default: hari ini saat request diproses)
// dan tanggal akhir dihitung dari duration_days paket. end_date tidak diterima
// dari client agar durasi selalu konsisten dengan paket.
const createSchema = z.object({ user_id: uuid, plan_id: uuid, start_date: date.optional(), status: z.literal('active').optional(), payment_method: z.enum(['cash', 'qris']), payment_confirmed: z.boolean().optional(), idempotency_key: uuid.optional(), expected_amount: z.number().finite().positive().optional() }).strict('Field tidak diizinkan.').refine((data) => data.payment_method !== 'qris' || data.payment_confirmed === true, { message: 'Konfirmasi pembayaran QRIS wajib.', path: ['payment_confirmed'] });
const updateSchema = z.object({ start_date: date.optional(), end_date: date.optional(), status: statuses.optional() }).strict('Field tidak diizinkan.').refine((data) => Object.keys(data).length > 0, 'Minimal satu data harus diisi.').refine((data) => !data.start_date || !data.end_date || data.end_date >= data.start_date, { message: 'Tanggal berakhir tidak boleh sebelum tanggal mulai.', path: ['end_date'] });
function validateId(req, res, next) { if (!uuid.safeParse(req.params.id).success) return fail(res, 400, 'ID membership tidak valid.', [{ field: 'id', message: 'ID harus UUID valid.' }]); return next(); }
function parseQuery(req, res, next) {
  const result = z.object({ q: z.string().trim().max(120).optional(), status: z.enum(['active', 'expired', 'cancelled', 'inactive']).optional(), user_id: uuid.optional(), plan_id: uuid.optional(), page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(20) }).strict().safeParse(req.query);
  if (!result.success) return fail(res, 400, 'Parameter query tidak valid.', result.error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message })));
  req.validatedQuery = result.data; return next();
}
router.get('/me', requireAuth, controller.mine);
router.get('/', requireAuth, requireAdmin, parseQuery, controller.list);
router.post('/', requireAuth, requireAdmin, validateBody(createSchema), controller.create);
router.get('/:id', requireAuth, validateId, controller.detail);
router.put('/:id', requireAuth, requireAdmin, validateId, validateBody(updateSchema), controller.update);
router.delete('/:id', requireAuth, requireAdmin, validateId, controller.remove);
export default router;
