import { Router } from 'express';
import { z } from 'zod';
import * as controller from '../controllers/plansController.js';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/role.js';
import { validateBody } from '../middleware/validate.js';
import { fail } from '../utils/response.js';

const router = Router();
const idSchema = z.string().uuid('ID paket membership tidak valid.');
const planFields = {
  name: z.string().trim().min(1, 'Nama wajib diisi.').max(100, 'Nama maksimal 100 karakter.'),
  description: z.string().trim().max(1000, 'Deskripsi maksimal 1000 karakter.').nullable().optional(),
  duration_days: z.coerce.number().int('Durasi harus bilangan bulat.').positive('Durasi harus lebih dari 0 hari.'),
  price: z.coerce.number().min(0, 'Harga tidak boleh kurang dari 0.').nullable().optional(),
  is_active: z.boolean().optional()
};
const createSchema = z.object({
  name: planFields.name,
  description: planFields.description,
  duration_days: planFields.duration_days,
  price: planFields.price,
  is_active: planFields.is_active
}).strict('Field tidak diizinkan.');
const updateSchema = z.object({
  name: planFields.name.optional(),
  description: planFields.description,
  duration_days: planFields.duration_days.optional(),
  price: planFields.price,
  is_active: planFields.is_active
}).strict('Field tidak diizinkan.').refine((data) => Object.keys(data).length > 0, 'Minimal satu data harus diisi.');

function validateId(req, res, next) {
  const result = idSchema.safeParse(req.params.id);
  if (!result.success) return fail(res, 400, 'ID paket membership tidak valid.', [{ field: 'id', message: 'ID paket membership harus UUID valid.' }]);
  return next();
}
function parseListQuery(req, res, next) {
  const result = z.object({
    q: z.string().trim().max(120, 'Kata pencarian maksimal 120 karakter.').optional(),
    is_active: z.enum(['true', 'false']).optional(),
    page: z.coerce.number().int().min(1, 'Halaman minimal 1.').default(1),
    limit: z.coerce.number().int().min(1, 'Limit minimal 1.').max(100, 'Limit maksimal 100.').default(20)
  }).strict().safeParse(req.query);
  if (!result.success) return fail(res, 400, 'Parameter query tidak valid.', result.error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message })));
  req.validatedQuery = { ...result.data, isActive: result.data.is_active === undefined ? undefined : result.data.is_active === 'true' };
  return next();
}

router.get('/', requireAuth, parseListQuery, controller.list);
router.get('/:id', requireAuth, validateId, controller.detail);
router.post('/', requireAuth, requireAdmin, validateBody(createSchema), controller.create);
router.put('/:id', requireAuth, requireAdmin, validateId, validateBody(updateSchema), controller.update);
router.delete('/:id', requireAuth, requireAdmin, validateId, controller.remove);

export default router;
