# API AyoFitness

**Your Fitness, Your Hub.**

REST API backend untuk aplikasi Android AyoFitness (Node.js + Express + PostgreSQL/Supabase).
Aplikasi mobile ada di repository terpisah (**AyoFitness**); Android tidak mengakses database secara langsung, seluruh akses database dilakukan oleh API ini melalui `pg`.

## Struktur
- `src/` — kode server (routes, controllers, services, middleware, db).
- `test/` — unit/integration test (`node --test`).
- `database/schema.sql` — skema PostgreSQL; `database/migrations/` — migration bertahap.
- `seed-admin.js` — membuat akun admin awal.

## Konfigurasi lokal
1. Salin `.env.example` menjadi `.env`, lalu isi koneksi PostgreSQL dan JWT secret.
2. **Database baru saja:** jalankan `database/schema.sql` dengan SQL Editor Supabase atau klien PostgreSQL setelah memastikan target kosong:
   ```bash
   psql -U postgres -d AyoFitness -f database/schema.sql
   ```
   Untuk database yang sudah ada, tinjau migrasi, buat cadangan, dan uji di staging sebelum menerapkannya. Jangan jalankan ulang skema. Autentikasi membutuhkan `users.auth_version` (lihat [migrasi 003](database/migrations/003_auth_session_version.sql)). Migrasi tidak dijalankan otomatis.

## Menjalankan
```bash
npm ci
npm test
# Jalankan server hanya setelah schema/migration sesuai dan target DB dikonfirmasi.
npm start
```

Cek server aktif:
```bash
curl http://localhost:3000/health
```

Buat akun admin awal (opsional, hanya jika belum ada):
```bash
node seed-admin.js
```

## Dipakai dari Android
Di project Android, isi `local.properties`:
- Emulator: `BACKEND_URL=http://10.0.2.2:3000/`
- Device fisik: `BACKEND_URL=http://IP_KOMPUTER:3000/` (HP dan komputer satu Wi-Fi)

HTTP hanya untuk development lokal; deployment produksi memakai HTTPS.
