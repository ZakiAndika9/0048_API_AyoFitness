import { Router } from 'express';
import { z } from 'zod';
import * as controller from '../controllers/salesController.js';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/role.js';
import { validateBody } from '../middleware/validate.js';
import { fail } from '../utils/response.js';
const router = Router(); const uuid = z.string().uuid('ID harus UUID valid.'); const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD.');
const createSchema = z.object({ member_id: uuid.nullable().optional(), items: z.array(z.object({ product_id: uuid, quantity: z.coerce.number().int('Jumlah harus bilangan bulat.').min(1, 'Jumlah minimal 1.') }).strict('Field item tidak diizinkan.')).min(1, 'Minimal satu item wajib diisi.'), payment_method: z.enum(['cash', 'qris'], { errorMap: () => ({ message: 'Metode pembayaran harus cash atau qris.' }) }).default('cash'), payment_confirmed: z.boolean().optional(), idempotency_key: uuid.optional(), expected_amount: z.number().finite().nonnegative().optional() }).strict('Field tidak diizinkan.').refine((data) => data.payment_method !== 'qris' || data.payment_confirmed === true, { message: 'Konfirmasi pembayaran QRIS wajib.', path: ['payment_confirmed'] });
const cancelSchema = z.object({ reason: z.string().trim().min(1, 'Alasan pembatalan wajib diisi.').max(500, 'Alasan maksimal 500 karakter.') }).strict('Field tidak diizinkan.');
function id(req, res, next) { if (!uuid.safeParse(req.params.id).success) return fail(res, 400, 'ID transaksi tidak valid.', [{ field: 'id', message: 'ID harus UUID valid.' }]); return next(); }
function queryParams(req, res, next) { const parsed = z.object({ q: z.string().trim().max(120).optional(), from: date.optional(), to: date.optional(), status: z.enum(['confirmed', 'cancelled']).optional(), payment_method: z.enum(['cash', 'qris']).optional(), member_id: uuid.optional(), page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(20) }).strict().safeParse(req.query); if (!parsed.success) return fail(res, 400, 'Parameter query tidak valid.', parsed.error.issues.map((x) => ({ field: x.path.join('.'), message: x.message }))); if (parsed.data.from && parsed.data.to && parsed.data.to < parsed.data.from) return fail(res, 400, 'Rentang tanggal tidak valid.'); req.validatedQuery = parsed.data; return next(); }
router.get('/', requireAuth, requireAdmin, queryParams, controller.list);
router.post('/', requireAuth, requireAdmin, validateBody(createSchema), controller.create);
router.get('/:id', requireAuth, requireAdmin, id, controller.detail);
router.post('/:id/cancel', requireAuth, requireAdmin, id, validateBody(cancelSchema), controller.cancel);
export default router;
