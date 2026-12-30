import { Router } from 'express';
import { z } from 'zod';
import * as controller from '../controllers/reportsController.js';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/role.js';
import { fail } from '../utils/response.js';
const router = Router(); const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD.');
function params(req, res, next) { const parsed = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(20), from: date.optional(), to: date.optional(), jenis: z.enum(['semua', 'membership', 'pos']).default('semua').optional(), metode: z.enum(['semua', 'cash', 'qris']).default('semua').optional() }).strict().safeParse(req.query); if (!parsed.success) return fail(res, 400, 'Parameter laporan tidak valid.', parsed.error.issues.map((x) => ({ field: x.path.join('.'), message: x.message }))); if (parsed.data.from && parsed.data.to && parsed.data.to < parsed.data.from) return fail(res, 400, 'Rentang tanggal tidak valid.'); req.validatedQuery = parsed.data; return next(); }
router.get('/sales', requireAuth, requireAdmin, params, controller.sales);
router.get('/membership', requireAuth, requireAdmin, params, controller.membership);
router.get('/revenue/sales', requireAuth, requireAdmin, params, controller.salesRevenue);
router.get('/revenue/membership', requireAuth, requireAdmin, params, controller.membershipRevenue);
router.get('/revenue/combined', requireAuth, requireAdmin, params, controller.combinedRevenue);
export default router;
