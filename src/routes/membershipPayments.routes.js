import { Router } from 'express';
import { z } from 'zod';
import * as controller from '../controllers/membershipPaymentController.js';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/role.js';
import { validateBody, validateQuery, validateParams } from '../middleware/validate.js';

const router = Router();

const createSchema = z.object({
  subscription_id: z.string().uuid('ID membership tidak valid.'),
  payment_method: z.enum(['cash', 'qris']),
  payment_confirmed: z.boolean().optional()
}).strict().refine((data) => data.payment_method !== 'qris' || data.payment_confirmed === true, { message: 'Konfirmasi pembayaran QRIS wajib.', path: ['payment_confirmed'] });

const cancelSchema = z.object({
  reason: z.string().trim().min(1, 'Alasan pembatalan wajib diisi.')
}).strict();

const querySchema = z.object({
  q: z.string().trim().max(100).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal from harus YYYY-MM-DD.').optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal to harus YYYY-MM-DD.').optional(),
  status: z.enum(['confirmed', 'cancelled']).optional(),
  payment_method: z.enum(['cash', 'qris']).optional(),
  member_id: z.string().uuid().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20)
}).strict();

router.post('/', requireAuth, requireAdmin, validateBody(createSchema), controller.create);
router.get('/', requireAuth, requireAdmin, validateQuery(querySchema), controller.list);
router.get('/revenue', requireAuth, requireAdmin, validateQuery(querySchema), controller.revenue);
router.get('/:id', requireAuth, requireAdmin, validateParams(z.object({ id: z.string().uuid() })), controller.detail);
router.delete('/:id', requireAuth, requireAdmin, validateParams(z.object({ id: z.string().uuid() })), validateBody(cancelSchema), controller.cancel);

export default router;