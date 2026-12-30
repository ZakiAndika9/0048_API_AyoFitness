import { Router } from 'express';
import { z } from 'zod';
import * as controller from '../controllers/attendanceController.js';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/role.js';
import { validateBody } from '../middleware/validate.js';
import { fail } from '../utils/response.js';
const router = Router(); const uuid = z.string().uuid(); const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD.');
const checkInSchema = z.object({ token_value: z.string().length(32, 'Token QR tidak valid.') }).strict('Field tidak diizinkan.');
const correctionSchema = z.object({ check_in_at: z.string().datetime('check_in_at harus format ISO datetime.').optional(), status: z.enum(['present', 'corrected'], 'Status koreksi harus present atau corrected.').optional() }).strict('Field tidak diizinkan.').refine((data) => Object.keys(data).length > 0, 'Minimal satu data koreksi harus diisi.');
function id(req, res, next) { if (!uuid.safeParse(req.params.id).success) return fail(res, 400, 'ID absensi tidak valid.', [{ field: 'id', message: 'ID harus UUID valid.' }]); return next(); }
function listQuery(req, res, next) { const parsed = z.object({ q: z.string().trim().max(120).optional(), user_id: uuid.optional(), date: date.optional(), from: date.optional(), to: date.optional(), page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(20) }).strict().safeParse(req.query); if (!parsed.success) return fail(res, 400, 'Parameter query tidak valid.', parsed.error.issues.map((x) => ({ field: x.path.join('.'), message: x.message }))); if (parsed.data.from && parsed.data.to && parsed.data.to < parsed.data.from) return fail(res, 400, 'Rentang tanggal tidak valid.', [{ field: 'to', message: 'Tanggal akhir tidak boleh sebelum tanggal mulai.' }]); req.validatedQuery = parsed.data; return next(); }
function memberQuery(req, res, next) {
  const parsed = z.object({ q: z.string().trim().max(120).optional(), page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(20) }).strict().safeParse(req.query);
  if (!parsed.success) return fail(res, 400, 'Parameter query tidak valid.', parsed.error.issues.map((x) => ({ field: x.path.join('.'), message: x.message })));
  req.validatedQuery = parsed.data; return next();
}
router.post('/check-in', requireAuth, requireAdmin, validateBody(checkInSchema), controller.checkIn);
router.post('/check-in/manual', requireAuth, requireAdmin, validateBody(z.object({ member_id: uuid }).strict('Field tidak diizinkan.')), controller.manualCheckIn);
router.get('/check-in/members', requireAuth, requireAdmin, memberQuery, controller.checkInMembers);
router.get('/', requireAuth, listQuery, controller.list);
router.get('/:id', requireAuth, id, controller.detail);
router.put('/:id', requireAuth, requireAdmin, id, validateBody(correctionSchema), controller.correct);
router.delete('/:id', requireAuth, requireAdmin, id, controller.remove);
export default router;
