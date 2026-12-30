import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import authRoutes from './routes/auth.routes.js';
import memberRoutes from './routes/members.routes.js';
import planRoutes from './routes/plans.routes.js';
import subscriptionRoutes from './routes/subscriptions.routes.js';
import categoryRoutes from './routes/categories.routes.js';
import productRoutes from './routes/products.routes.js';
import attendanceRoutes from './routes/attendance.routes.js';
import salesRoutes from './routes/sales.routes.js';
import reportsRoutes from './routes/reports.routes.js';
import membershipPaymentRoutes from './routes/membershipPayments.routes.js';
import { errorHandler } from './middleware/errorHandler.js';
import { pool } from './db/pool.js';
import { fail, ok } from './utils/response.js';

const app = express();
const port = Number(process.env.PORT || 3000);

app.use(cors());
app.use(express.json({ limit: '100kb' }));

app.get('/health', async (_req, res, next) => {
  try {
    await pool.query('SELECT 1');
    return ok(res, { status: 'ok' }, 'AyoFitness API aktif.');
  } catch (error) {
    return next(error);
  }
});
app.use('/auth', authRoutes);
app.use('/members', memberRoutes);
app.use('/membership-plans', planRoutes);
app.use('/subscriptions', subscriptionRoutes);
app.use('/categories', categoryRoutes);
app.use('/products', productRoutes);
app.use('/attendance', attendanceRoutes);
app.use('/sales', salesRoutes);
app.use('/reports', reportsRoutes);
app.use('/membership-payments', membershipPaymentRoutes);
app.use((_req, res) => fail(res, 404, 'Endpoint tidak ditemukan.'));
app.use(errorHandler);

app.listen(port, () => {
  console.log(`AyoFitness API berjalan pada port ${port}.`);
});
