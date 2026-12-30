import nodemailer from 'nodemailer';

// Server-only credentials. Never log transport errors, email contents, or passwords.
export function smtpOptions() {
  return {
    host: process.env.SMTP_HOST?.trim(),
    port: Number(process.env.SMTP_PORT),
    secure: process.env.SMTP_SECURE === 'true',
    requireTLS: true,
    auth: {
      user: process.env.SMTP_USER?.trim(),
      pass: process.env.SMTP_PASS?.replace(/\s/g, '')
    },
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 10000,
    logger: false,
    debug: false,
    tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true }
  };
}

export function resetEmailConfigured() {
  const options = smtpOptions();
  const from = process.env.RESET_FROM_EMAIL?.trim() || '';
  const match = from.match(/<([^<>]+)>$/);
  const address = match ? match[1].trim() : from;
  return Boolean(options.host === 'smtp.gmail.com'
    && ((options.port === 465 && options.secure) || (options.port === 587 && !options.secure))
    && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(options.auth.user || '')
    && options.auth.pass && address.toLowerCase() === options.auth.user?.toLowerCase()
    && process.env.RESET_CODE_SECRET?.length >= 32);
}

// Lazy construction reads configuration after dotenv initialization.
// Transport injection keeps unit tests independent of Gmail and real credentials.
export function createResetEmailSender({ transportFactory = nodemailer.createTransport } = {}) {
  return async (email, code) => {
    let transport;
    try {
      if (!resetEmailConfigured()) throw new Error();
      transport = transportFactory(smtpOptions());
      const result = await transport.sendMail({
        from: process.env.RESET_FROM_EMAIL.trim(),
        to: email,
        subject: 'Kode reset password AyoFitness',
        text: `Kode reset password Anda: ${code}. Berlaku 15 menit, hanya sekali pakai. Jika Anda tidak meminta reset, abaikan email ini. Jangan bagikan kode ini.`
      });
      if (!result.accepted?.some(address => address.toLowerCase() === email.toLowerCase())
        || result.rejected?.length) throw new Error();
    } catch (_) {
      throw new Error('Pengiriman email tidak tersedia.');
    } finally {
      transport?.close();
    }
  };
}

export async function verifyResetEmailConnection() {
  let transport;
  try {
    if (!resetEmailConfigured()) throw new Error();
    transport = nodemailer.createTransport(smtpOptions());
    await transport.verify();
  } catch (_) {
    throw new Error('Koneksi SMTP gagal. Periksa jaringan, Gmail pengirim, dan App Password.');
  } finally {
    transport?.close();
  }
}

export const sendPasswordResetEmail = createResetEmailSender();
