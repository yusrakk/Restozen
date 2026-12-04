# Laporan Implementasi — Pengembangan Fitur Pemesanan Pelanggan, Pengelolaan Meja, dan Pembayaran Digital Terintegrasi (RestoZen)

## 1. Kondisi awal repository
NestJS 11 + Prisma 6.6 + PostgreSQL (backend), React 19 + Vite 6 + Tailwind 4 (frontend), 4 role karyawan, alur Waiter → Koki → Kasir dengan pembayaran manual.
Baseline: 18 suite / 128 test backend lulus; build backend & frontend berhasil; 5 temuan lint bawaan.
Audit menemukan **seluruh endpoint tanpa autentikasi**, `RolesGuard` tidak berfungsi, `/auth/register` terbuka untuk membuat Kepala Toko, hash password bocor, URL backend di-hardcode di 35 tempat, ID karyawan di-hardcode, dan bug laporan (lihat `docs/AUDIT.md`).

## 2. Yang benar-benar berhasil diimplementasikan
- **Role Pelanggan** (tamu QR, tanpa login) dengan JWT ber-role `PELANGGAN`; RBAC kini berlaku di **semua** endpoint.
- **Meja & QR Code**: CRUD, token acak 128-bit unik, URL `<CUSTOMER_APP_URL>/menu/<token>`, unduh PNG / cetak, regenerasi (riwayat pesanan tidak rusak), perlindungan hapus/nonaktif terhadap pesanan aktif.
- **Customer self-order** end-to-end: menu dari API, detail menu, keranjang (tersimpan per meja), checkout, pesanan idempoten (tanpa ganda), tracking, riwayat. Total dihitung backend; request pelanggan hanya `productId` + `quantity`.
- **Integrasi** dengan sistem internal: pesanan QR memakai tabel/alur yang sama (Waiter, Koki, Kasir, laporan); pesanan Waiter manual tetap berjalan dan dapat dihubungkan ke meja (opsional). Lencana asal pesanan, meja, status bayar, dan catatan pelanggan di layar staf.
- **Real-time ≤ 3 detik**: Socket.IO ber-JWT (room per pelanggan/staf) + polling cadangan; layar Koki/Waiter/Kasir/Meja ikut diperbarui otomatis.
- **Midtrans Snap (Sandbox)**: transaksi dari data server, webhook ber-signature SHA512 + Get Status API, idempoten & aman terhadap notifikasi ganda/tidak berurutan, validasi order_id & nominal, retry setelah gagal/kedaluwarsa, sinkron manual server-to-server, penanganan pembayaran ganda, halaman **Transaksi Online** untuk Kasir. Pembayaran manual Kasir tetap ada.
- Perbaikan keamanan/bug lama yang diperlukan agar fitur aman (lihat §10 di bawah & `docs/AUDIT.md`).

**Aturan kapan pesanan QR masuk dapur** (didokumentasikan di `docs/ALUR_PESANAN_PEMBAYARAN.md`): langsung `DIBUAT` saat checkout, tanpa menunggu pembayaran; pembayaran terpisah; `DIBAYAR` = selesai dimasak + lunas.

## 3. File utama (95 file baru, 49 file lama diubah, 0 dihapus; 0 test lama diubah)
- **Backend baru**: `src/meja/*`, `src/pelanggan/*`, `src/midtrans/*`, `src/realtime/*`, `src/common/*`, `src/auth/guards/*`, `src/auth/auth.types.ts`, `src/pesanan/{pesanan-status.guard,bind-koki.interceptor,status-transisi}.ts`, `src/pembayaran/status-pembayaran.ts`, `src/app.setup.ts`, `prisma/migrations/20261013090000_pelanggan_meja_midtrans/`, `test/*.e2e-spec.ts`, `test/helpers/e2e-app.ts`, `test/serve-e2e.ts`, `.env.example`.
- **Backend diubah**: `prisma/schema.prisma`, `main.ts`, `app.module.ts`, `auth/*` (strategy, roles guard/decorator, controller, module), controller `pesanan|pembayaran|menu|karyawan|resep|stok-bahan|laporan`, `pesanan.service.ts`, `pembayaran.service.ts` (+module), DTO menu & pesanan, `laporan.service.ts` (perbaikan bug), `package.json`.
- **Frontend baru**: `src/pages/Pelanggan/*` (Menu, DetailMenuModal, Keranjang, Checkout, DetailPesanan, Riwayat, logika, hook, tes), `src/pages/KepalaToko/Meja.jsx`, `src/pages/Kasir/TransaksiOnline.jsx`, `src/lib/{http,useRealtime}.js`, `src/config/api.js`, `src/components/OrderBadges.jsx`, `src/test/*`, `vercel.json`, `.env.example`.
- **Frontend diubah**: `App.jsx`, `main.jsx`, `Sidebar.jsx`, halaman Koki/Waiter/Kasir/Kepala Toko (URL ke `API_BASE_URL`, token, realtime, lencana, field menu, ID akun login), `package.json`.
- **Dokumen**: `README.md`, `docs/{AUDIT,ALUR_PESANAN_PEMBAYARAN,API,MIDTRANS,PANDUAN_PENGEMBANGAN,LAPORAN_PENGUJIAN}.md`.

## 4. Perubahan skema & migrasi (aditif, aman)
`20261013090000_pelanggan_meja_midtrans`: enum `SumberPesanan`, `StatusTransaksi`; tabel `meja`, `pelanggan`, `transaksi_midtrans`; kolom baru `produk(gambarUrl, kategori, tersedia)` dan `pesanan(sumber, mejaId, mejaNomor, pelangganId, catatan, kunciIdempotensi, updatedAt)`; `pesanan.waiterId` menjadi nullable. **Tidak ada DROP/DELETE/TRUNCATE.** Diuji pada PostgreSQL 16 dengan data lama (pesanan & pembayaran lama utuh).

## 5. Endpoint baru & akses
`POST /pelanggan/sesi` (publik, ber-batas laju) · `GET /pelanggan/menu[/:id]`, `POST|GET /pelanggan/pesanan`, `GET /pelanggan/pesanan/:id`, `GET /pelanggan/pembayaran/konfigurasi`, `POST /pelanggan/pesanan/:id/bayar`, `POST /pelanggan/pesanan/:id/sinkron-pembayaran` (PELANGGAN, hanya data sendiri) · `GET /meja[/:id]` (semua karyawan), `POST|PATCH|DELETE /meja…`, `POST /meja/:id/regenerasi-qr` (Kepala Toko) · `POST /midtrans/notification` (publik, diverifikasi signature), `GET /midtrans/transaksi` (Kasir, Kepala Toko) · Socket.IO `pesanan:baru|diperbarui`, `pembayaran:diperbarui`. Kebijakan lengkap termasuk endpoint lama: `docs/API.md`.

## 6. Menjalankan
```bash
cd backend  && cp .env.example .env && npm install && npx prisma generate && npx prisma migrate deploy && npm run start:dev
cd frontend && cp .env.example .env && npm install && npm run dev
# akun pertama (database kosong): POST /karyawan  (lihat docs/PANDUAN_PENGEMBANGAN.md §2)
```
**Cadangkan database / buat branch NeonDB sebelum `migrate deploy`. Jangan jalankan `migrate reset`.**

## 7. Environment variables
`DATABASE_URL`, `JWT_SECRET`, `CUSTOMER_JWT_EXPIRES_IN`, `PORT`, `CORS_ORIGINS`, `TRUST_PROXY`, `CUSTOMER_APP_URL`, `MIDTRANS_SERVER_KEY`, `MIDTRANS_CLIENT_KEY`, `MIDTRANS_IS_PRODUCTION`, `MIDTRANS_VERIFY_WITH_STATUS_API` (backend); `DATABASE_URL_TEST` (uji); `VITE_API_URL`, `VITE_SOCKET_URL` (frontend). Contoh tanpa rahasia: `backend/.env.example`, `frontend/.env.example`.

## 8. Hasil build & pengujian
| | Hasil |
|---|---|
| Build backend / frontend | berhasil / berhasil |
| Unit backend | **274 / 274** (128 lama tidak diubah + 146 baru) |
| e2e backend (PostgreSQL nyata, Socket.IO) | **148 / 148** (5 suite) |
| Frontend (Vitest + Testing Library) | **99 / 99** |
| Full-stack (React asli ↔ backend ↔ DB ↔ socket) | **2 / 2** |
| Lint frontend | setara baseline (5 temuan lama) |
| Sinkronisasi status | maks 35–109 ms (e2e), ≤ 101 ms (full-stack), target ≤ 3000 ms (loopback) |
| Server key di bundle/repo | tidak ada |

Rincian & matriks keterlacakan: `docs/LAPORAN_PENGUJIAN.md`. Catatan: karena mesin biner Prisma tidak dapat diunduh di sandbox, tes berbasis database dijalankan pada salinan identik dengan `engineType="client"` + adapter pg (dua patch khusus sandbox).

## 9. Menguji Midtrans Sandbox & webhook
Ikuti `docs/MIDTRANS.md`: isi kunci Sandbox → daftarkan `https://<backend>/midtrans/notification` di dashboard (ngrok untuk lokal) → jalankan skenario §4 (berhasil, menunggu, gagal, kedaluwarsa, notifikasi ganda). Tanpa webhook: tombol **Cek status pembayaran** memverifikasi server-to-server.

## 10. Belum selesai / keterbatasan / temuan lama
- **Pembayaran Sandbox/production sungguhan belum diuji** (butuh kredensial Anda & internet); popup Snap tidak diuji di browser nyata. Jangan menyatakan integrasi *live* berhasil sebelum itu.
- Tes UI memakai jsdom (tanpa browser sungguhan); migrasi ditulis tangan (belum diuji di NeonDB Anda; `migrate dev` tidak tersedia di sandbox).
- Tamu diidentifikasi per perangkat (token di localStorage); gambar menu berupa URL; ketersediaan menu manual (belum terhubung stok); refund/chargeback ditandai untuk tindak lanjut manual; batas laju in-memory; data tamu belum dibersihkan otomatis.
- **Temuan lama yang diperbaiki** karena menyangkut keamanan/fitur: endpoint tanpa autentikasi, `RolesGuard`, `/auth/register` terbuka, hash password bocor, eskalasi jabatan, URL & ID di-hardcode, `Pesanan.updatedAt`, bug `ReferenceError` pada laporan pesanan (perbaikan minimal).
- **Temuan lama TIDAK diubah** (dilaporkan): `AuthService.register` meng-hash password dua kali (test lama mengunci perilaku itu; gunakan `POST /karyawan`), "item terlaris" tidak difilter tanggal, dashboard "penghasilan hari ini" menjumlah semua pesanan, 1 error + 4 warning lint frontend bawaan.
