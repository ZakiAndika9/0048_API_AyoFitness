import { ZodError } from 'zod';
import { fail } from '../utils/response.js';

export function errorHandler(error, _req, res, _next) {
  console.error('Kesalahan server:', error.message);

  // Only explicitly public reset-service errors may expose a safe 503 message.
  if (error.status === 503 && error.publicError === true) {
    return fail(res, 503, 'Layanan reset password tidak tersedia. Coba lagi nanti.');
  }

  if (error instanceof ZodError) {
    return fail(res, 400, 'Data permintaan tidak valid.', error.issues.map((issue) => ({
      field: issue.path.join('.') || 'body',
      message: issue.message
    })));
  }
  if (error.code === '23P01' && error.constraint === 'subscriptions_no_overlap') return fail(res, 409, 'Periode membership bertumpuk.');
  if (error.code === '23505' && error.constraint === 'attendance_one_check_in_per_day') {
    return fail(res, 409, 'Member ini sudah check-in hari ini.');
  }
  if (error.code === '23505') {
    const isEmailConflict = error.constraint === 'users_email_key';
    return fail(res, 409, isEmailConflict ? 'Alamat email sudah terdaftar.' : 'Data unik sudah digunakan.', [{
      field: isEmailConflict ? 'email' : 'data',
      message: isEmailConflict ? 'Alamat email sudah terdaftar.' : 'Nilai data harus unik.'
    }]);
  }
  if (error.status && Number.isInteger(error.status) && error.status >= 400 && error.status < 500) {
    return fail(res, error.status, error.message);
  }
  const detailMessage = process.env.NODE_ENV === 'production'
    ? 'Terjadi kesalahan pada server.'
    : `Terjadi kesalahan pada server: ${error.message}`;
  return fail(res, 500, detailMessage);
}
