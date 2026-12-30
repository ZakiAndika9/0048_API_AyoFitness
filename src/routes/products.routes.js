import { Router } from 'express';
import { z } from 'zod';
import * as controller from '../controllers/productsController.js';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/role.js';
import { validateBody } from '../middleware/validate.js';
import { fail } from '../utils/response.js';
const router = Router(); const uuid = z.string().uuid();
const fields = { category_id: uuid, name: z.string().trim().min(1, 'Nama wajib diisi.').max(150), description: z.string().trim().max(2000).nullable().optional(), price: z.coerce.number().min(0, 'Harga tidak boleh kurang dari 0.'), is_active: z.boolean().optional() };
const createSchema = z.object(fields).strict('Field tidak diizinkan.');
const updateSchema = z.object({ category_id: fields.category_id.optional(), name: fields.name.optional(), description: fields.description, price: fields.price.optional(), is_active: fields.is_active }).strict('Field tidak diizinkan.').refine((data) => Object.keys(data).length > 0, 'Minimal satu data harus diisi.');
function id(req, res, next) { if (!uuid.safeParse(req.params.id).success) return fail(res, 400, 'ID produk tidak valid.', [{ field: 'id', message: 'ID harus UUID valid.' }]); return next(); }
function listQuery(req, res, next) { const parsed = z.object({ q: z.string().trim().max(120).optional(), category_id: uuid.optional(), is_active: z.enum(['true', 'false']).optional(), page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(20) }).strict().safeParse(req.query); if (!parsed.success) return fail(res, 400, 'Parameter query tidak valid.', parsed.error.issues.map((x) => ({ field: x.path.join('.'), message: x.message }))); req.validatedQuery = { ...parsed.data, isActive: parsed.data.is_active === undefined ? undefined : parsed.data.is_active === 'true' }; return next(); }
router.get('/', requireAuth, requireAdmin, listQuery, controller.list); router.get('/:id', requireAuth, requireAdmin, id, controller.detail); router.post('/', requireAuth, requireAdmin, validateBody(createSchema), controller.create); router.put('/:id', requireAuth, requireAdmin, id, validateBody(updateSchema), controller.update); router.delete('/:id', requireAuth, requireAdmin, id, controller.remove);
export default router;
