import { Router } from 'express';
import { z } from 'zod';
import * as controller from '../controllers/membersController.js';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/role.js';
import { selfOrAdmin } from '../middleware/selfOrAdmin.js';
import { validateBody } from '../middleware/validate.js';
import { fail } from '../utils/response.js';

const router = Router();
const uuid = z.string().uuid('ID member tidak valid.');
const memberInput = {
  name: z.string().trim().min(2, 'Nama wajib diisi, minimal 2 karakter.').max(120, 'Nama maksimal 120 karakter.'),
  email: z.string().trim().email('Email tidak valid.').max(255, 'Email maksimal 255 karakter.'),
  password: z.string().min(8, 'Password minimal 8 karakter.').max(72, 'Password maksimal 72 karakter.'),
  phone: z.string().trim().min(8, 'Nomor telepon minimal 8 karakter.').max(30, 'Nomor telepon maksimal 30 karakter.').optional()
};
const createSchema = z.object({ ...memberInput, is_active: z.boolean().optional() }).strict('Field tidak diizinkan.');
const updateSchema = z.object({
  name: memberInput.name.optional(),
  phone: memberInput.phone,
  is_active: z.boolean('Status aktif harus bernilai true atau false.').optional()
}).strict('Field tidak diizinkan.').refine((data) => Object.keys(data).length > 0, 'Minimal satu data harus diisi.');

function validateId(req, res, next) {
  const result = uuid.safeParse(req.params.id);
  if (!result.success) return fail(res, 400, 'ID member tidak valid.', [{ field: 'id', message: 'ID member harus UUID valid.' }]);
  return next();
}
function parseListQuery(req, res, next) {
  const schema = z.object({
    q: z.string().trim().max(120, 'Kata pencarian maksimal 120 karakter.').optional(),
    is_active: z.enum(['true', 'false']).optional(),
    page: z.coerce.number().int().min(1, 'Halaman minimal 1.').default(1),
    limit: z.coerce.number().int().min(1, 'Limit minimal 1.').max(100, 'Limit maksimal 100.').default(20)
  }).strict();
  const result = schema.safeParse(req.query);
  if (!result.success) return fail(res, 400, 'Parameter query tidak valid.', result.error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message })));
  req.validatedQuery = { ...result.data, isActive: result.data.is_active === undefined ? undefined : result.data.is_active === 'true' };
  return next();
}

router.get('/', requireAuth, requireAdmin, parseListQuery, controller.list);
router.post('/', requireAuth, requireAdmin, validateBody(createSchema), controller.create);
router.post('/:id/qr/regenerate', requireAuth, requireAdmin, validateId, controller.regenerateQr);
router.delete('/:id/qr', requireAuth, requireAdmin, validateId, controller.revokeQr);
router.get('/:id', requireAuth, validateId, selfOrAdmin, controller.detail);
router.put('/:id', requireAuth, validateId, selfOrAdmin, validateBody(updateSchema), controller.update);
router.delete('/:id', requireAuth, requireAdmin, validateId, controller.remove);

export default router;
