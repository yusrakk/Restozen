# Panduan Pengembangan, Pengujian, dan Demonstrasi

## 1. Prasyarat

- Node.js ≥ 20 (diuji pada Node 22), npm, PostgreSQL (lokal atau NeonDB).
- Akun Midtrans Sandbox untuk uji pembayaran sungguhan (opsional; lihat `docs/MIDTRANS.md`).

## 2. Menjalankan

```bash
# Backend
cd backend
cp .env.example .env          # isi DATABASE_URL, JWT_SECRET, CUSTOMER_APP_URL, MIDTRANS_* (lihat tabel env)
npm install
npx prisma generate
npx prisma migrate deploy     # terapkan migrasi (aman, aditif) — lihat §3
npm run start:dev             # http://localhost:3000

# Frontend
cd ../frontend
cp .env.example .env          # VITE_API_URL=http://localhost:3000
npm install
npm run dev                   # http://localhost:5173
```

### Variabel environment

| Variabel | Lokasi | Keterangan |
|---|---|---|
| `DATABASE_URL` | backend | Koneksi PostgreSQL/NeonDB |
| `JWT_SECRET` | backend | Rahasia JWT (wajib) |
| `CUSTOMER_JWT_EXPIRES_IN` | backend | Masa berlaku sesi tamu (default `12h`) |
| `PORT` | backend | Default 3000 |
| `CORS_ORIGINS` | backend | Origin frontend (koma). Kosong = semua origin |
| `TRUST_PROXY` | backend | `1` bila di belakang Nginx/Ngrok |
| `CUSTOMER_APP_URL` | backend | Basis URL frontend → isi QR Code & redirect Midtrans |
| `MIDTRANS_SERVER_KEY` | backend | **Rahasia**, hanya di backend |
| `MIDTRANS_CLIENT_KEY` | backend | Publik; dikirim ke browser lewat API |
| `MIDTRANS_IS_PRODUCTION` | backend | `false` (Sandbox) / `true` |
| `MIDTRANS_VERIFY_WITH_STATUS_API` | backend | `true` (disarankan) |
| `DATABASE_URL_TEST` | backend (uji) | Database **terpisah** untuk e2e |
| `VITE_API_URL` | frontend | Alamat backend (default `http://localhost:3000`) |
| `VITE_SOCKET_URL` | frontend | Opsional |

### Akun pertama

Setelah database kosong dimigrasi, buat Kepala Toko pertama (endpoint ini terbuka **hanya** saat belum ada karyawan):

```bash
curl -X POST http://localhost:3000/karyawan -H 'Content-Type: application/json' \
  -d '{"nama":"Kepala Toko","jabatan":"KEPALA_TOKO","email":"owner@resto.test","password":"GantiSandiIni123"}'
```

> Gunakan `POST /karyawan` (bukan `/auth/register`, lihat temuan #11 di `docs/AUDIT.md`). Selanjutnya karyawan lain dibuat dari halaman Kepala Toko.

## 3. Migrasi database yang aman

Migrasi baru: `backend/prisma/migrations/20261013090000_pelanggan_meja_midtrans/migration.sql`.

- **Aditif**: hanya `CREATE TYPE/TABLE/INDEX`, `ADD COLUMN` (semua dengan default / nullable), dan `ALTER COLUMN waiterId DROP NOT NULL`. Tidak ada `DROP`, `DELETE`, `TRUNCATE`.
- Sudah diuji pada PostgreSQL 16 dengan data lama (pesanan + pembayaran tetap utuh).
- **Jangan** menjalankan `prisma migrate reset` / `db push --force-reset`.
- Sebelum menerapkan ke NeonDB, buat **branch/backup** (Neon: *Branches*). Terapkan dengan `npx prisma migrate deploy`.
- `prisma migrate dev` memerlukan *shadow database*; pada NeonDB gunakan `migrate deploy` atau sediakan `SHADOW_DATABASE_URL`.
- Migrasi ditulis tangan mengikuti konvensi Prisma. Bila `migrate dev` melaporkan *drift*, jalankan `npx prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --shadow-database-url <url>` untuk meninjau.

## 4. Meja & QR Code

1. Masuk sebagai **Kepala Toko** → menu **Meja & QR** → **+ Tambah Meja** (nomor wajib unik).
2. **Lihat QR** → *Unduh PNG* atau *Cetak*. QR memuat `<CUSTOMER_APP_URL>/menu/<token-acak>`.
3. **Buat QR baru** bila QR bocor/rusak — QR lama langsung mati; pesanan lama tetap utuh.
4. Meja dengan pesanan aktif tidak dapat dinonaktifkan; meja yang punya riwayat tidak dapat dihapus (nonaktifkan saja).
5. Agar menu tampil lengkap, isi **kategori**, **URL gambar**, dan **ketersediaan** pada menu **Menu** (opsional).

## 5. Skenario demonstrasi (customer self-order)

1. Kepala Toko membuat meja & mencetak QR.
2. Pelanggan memindai QR (atau buka URL pada QR) → menu muncul, nomor meja otomatis.
3. Pilih menu → keranjang → **checkout** → **Pesan & Bayar Online** (atau *bayar di kasir*).
4. **Koki** (`/koki`) melihat pesanan QR muncul otomatis (lencana "Pesanan QR · Meja X") → *Tandai Selesai*.
5. Layar pelanggan berubah ≤ 3 detik; **Waiter** melihat di *Pesan Masuk*.
6. Pembayaran Midtrans selesai → **Kasir** melihat "Sudah lunas" tanpa konfirmasi manual; transaksi terpantau di *Transaksi Online*.
7. Waiter menekan **Sudah Diantar** (bila sudah lunas) → pesanan selesai.
8. Skenario Waiter: *Waiter → Menu* membuat pesanan manual (pilih meja opsional) → Koki → Kasir bayar tunai — alur lama tetap sama.

## 6. Pengujian

| Jenis | Perintah | Syarat |
|---|---|---|
| Unit backend | `cd backend && npm test` | tidak perlu database |
| Build backend | `npm run build` | — |
| Unit/komponen frontend | `cd frontend && npm test` | tidak perlu backend |
| Build/lint frontend | `npm run build && npm run lint` | — |
| **e2e backend (database nyata)** | `cd backend && DATABASE_URL_TEST=<db-uji> npm run test:e2e` | database **terpisah** yang sudah dimigrasi |
| **Full-stack** (React asli ↔ backend ↔ DB ↔ Socket.IO) | lihat §6.2 | database uji |

### 6.1 e2e backend

```bash
# 1) siapkan database uji (mis. branch NeonDB atau database lokal) dan migrasikan
DATABASE_URL=<db-uji> npx prisma migrate deploy
# 2) jalankan (Midtrans digantikan klien palsu; tidak memakai kredensial/Internet)
DATABASE_URL_TEST=<db-uji> npm run test:e2e
```

Tes hanya membuat & menghapus data bertag acak miliknya; tidak mengosongkan tabel. Tanpa `DATABASE_URL_TEST` suite e2e dilewati dengan peringatan.
`test/app.e2e-spec.ts` (bawaan) tetap memerlukan `DATABASE_URL` dan `JWT_SECRET` di `.env`.

### 6.2 Full-stack

```bash
# terminal 1 (backend uji + data contoh, berhenti dengan Ctrl+C membersihkan data)
cd backend && DATABASE_URL_TEST=<db-uji> npm run e2e:serve          # mencetak baseUrl & menulis fixture
# terminal 2
cd frontend && VITE_API_URL=<baseUrl> INTEGRATION_FIXTURE=/tmp/restozen-e2e-fixture.json npm run test:integration
```

## 7. Deployment (rencana capstone)

- **Frontend (Vercel):** root `frontend`, env `VITE_API_URL=https://<backend>`. `frontend/vercel.json` menambahkan *rewrite* ke `index.html` agar URL QR `/menu/<token>` dapat dibuka langsung.
- **Backend (VPS / Ngrok):** `npm run build && node dist/main`; env `CORS_ORIGINS=https://<frontend>`, `CUSTOMER_APP_URL=https://<frontend>`, `TRUST_PROXY=1`. WebSocket melewati Ngrok.
- **Database (NeonDB):** `DATABASE_URL` dengan `sslmode=require`; jalankan `prisma migrate deploy`.
- Setelah deploy: daftarkan `https://<backend>/midtrans/notification` di dashboard Midtrans.

## 8. Peta kode baru

```
backend/src/
  auth/            guards (JWT, Roles, SelfOrKepalaToko, BootstrapOrKepalaToko), JwtStrategy (karyawan + pelanggan)
  meja/            CRUD meja, token QR, regenerasi
  pelanggan/       sesi QR, menu, pesanan idempoten, riwayat, bayar, sinkron
  midtrans/        klien REST, mapper status/signature, service (Snap + webhook idempoten), controller
  realtime/        gateway Socket.IO (JWT) + RealtimeService
  common/          OmitPasswordInterceptor, RateLimitGuard
  pesanan/         aturan transisi status, guard per-status, bind koki
  pembayaran/      status-pembayaran (turunan), hook batal-online saat bayar manual
backend/test/      e2e (5 suite) + helpers + serve-e2e
frontend/src/
  config/ lib/                 API_BASE_URL, interceptor token karyawan, hook useRealtime
  pages/Pelanggan/             Menu, Detail menu, Keranjang, Checkout, DetailPesanan, Riwayat + logika & tes
  pages/KepalaToko/Meja.jsx    manajemen meja & QR
  pages/Kasir/TransaksiOnline.jsx
```

## 9. Keterbatasan

- Pembayaran Sandbox/production Midtrans **belum diuji dengan kredensial sungguhan** (perlu akun Anda) — lihat `docs/MIDTRANS.md`.
- Identitas pelanggan = tamu per **perangkat/browser** (token di localStorage); riwayat tidak berpindah antar perangkat.
- Gambar menu berupa **URL** (belum ada unggah berkas). Ketersediaan menu berupa penanda manual (belum terhubung stok bahan karena satuan stok vs resep tidak seragam).
- Refund/chargeback ditandai untuk tindak lanjut manual; tidak mengubah `pembayaran` otomatis.
- Pembatas laju bersifat in-memory (satu instance backend). Data tamu (`pelanggan`) belum dibersihkan otomatis.
- Pengujian UI memakai jsdom (tanpa browser sungguhan); popup Snap tidak diuji otomatis.
