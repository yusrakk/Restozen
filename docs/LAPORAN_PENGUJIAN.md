# Laporan Pengujian

Pengujian dijalankan pada lingkungan sandbox: Node 22, PostgreSQL 16 lokal (migrasi SQL diterapkan sama seperti `prisma migrate deploy`),
Socket.IO melalui *loopback*. Midtrans digantikan klien palsu (tanpa internet); signature diverifikasi dengan **kode asli**.

> **Catatan lingkungan.** Mesin biner Prisma tidak dapat diunduh di sandbox, sehingga tes yang memakai database dijalankan pada salinan
> backend yang **identik** kecuali dua hal khusus sandbox: generator Prisma `engineType="client"` dan `PrismaService` memakai
> `@prisma/adapter-pg`. Build dan unit test dijalankan pada kode asli dengan Prisma 6.6. Pada mesin Anda (internet normal) tes e2e memakai `PrismaService` standar.

## 1. Ringkasan hasil

| Jenis | Cakupan | Hasil |
|---|---|---|
| Unit backend (Jest) | 30 suite — **18 suite lama (128 tes) tidak diubah** + 12 suite baru (146 tes) | **274 / 274 lulus** |
| e2e backend (supertest + PostgreSQL nyata + Socket.IO) | 5 suite: alur pelanggan (32), Midtrans (29), RBAC & meja (80), real-time (6), bawaan (1) | **148 / 148 lulus** |
| Unit/komponen frontend (Vitest + Testing Library) | 9 file | **99 / 99 lulus** |
| Full-stack (komponen React asli ↔ backend ↔ DB ↔ Socket.IO) | 1 alur lengkap + 1 QR tidak valid | **2 / 2 lulus** |
| Build backend / frontend | `nest build` (Prisma 6.6) / `vite build` | berhasil |
| Lint frontend | 5 temuan **bawaan** (tidak ada temuan baru) | setara baseline |
| Pemindaian rahasia | bundle frontend & repository | server key tidak ditemukan |

Pass rate fungsional + integrasi: **100 %** (target ≥ 95 %). Critical bug terbuka: **tidak ada yang diketahui** (lihat §5 untuk keterbatasan).

## 2. Waktu sinkronisasi status (target ≤ 3 detik)

| Pengukuran | n | rata-rata | maksimum |
|---|---|---|---|
| e2e: Koki `PATCH` → event diterima socket pelanggan (3 kali run) | 10 / run | 19–33 ms | **35–109 ms** |
| Full-stack: Koki selesai → langkah "Siap disajikan" tampil di UI | 1 | 53 ms | — |
| Full-stack: webhook Midtrans → "Pembayaran diterima" tampil di UI | 1 | 101 ms | — |
| Full-stack: Waiter "Sudah Diantar" → status selesai tampil di UI | 1 | 61 ms | — |

Pengukuran dilakukan pada *loopback* (tanpa latensi jaringan). Pada deployment nyata (Vercel ↔ VPS/Ngrok) tambahkan latensi jaringan; polling cadangan menjamin pembaruan ≤ 3 detik walau WebSocket diblokir.
Ukur ulang di lingkungan demonstrasi Anda dengan menjalankan `npm run test:e2e` (menampilkan baris `[sinkronisasi]`).

## 3. Matriks keterlacakan — pengujian wajib

### 3.1 Fungsional

| Kebutuhan | Bukti (file → nama tes) |
|---|---|
| QR valid membuka meja yang benar | `pelanggan-flow` → "QR valid membuka meja yang benar…"; `PelangganService.mulaiSesi`; FE `MenuPelanggan` "QR valid…" |
| QR tidak valid / meja nonaktif ditolak | `pelanggan-flow` → "QR tidak dikenal ditolak (404)", "QR milik meja nonaktif ditolak (403)", "menolak token meja tidak valid… saat memesan"; `rbac-meja` → regenerasi QR (token lama 404) |
| Pelanggan dapat mengambil data menu | `pelanggan-flow` → "pelanggan mengambil menu beserta ketersediaan", "detail menu…" |
| Keranjang menghitung jumlah benar | FE `cartLogic.test` (13), `MenuPelanggan` "menambah ke keranjang…", `Keranjang` "mengubah jumlah… total" |
| Pesanan dapat dibuat dan tersimpan | `pelanggan-flow` → "membuat pesanan: total dihitung backend, tersimpan dengan relasi…" (verifikasi langsung ke database) |
| Pesanan muncul di sistem internal | `pelanggan-flow` → "pesanan pelanggan muncul pada sistem internal (Waiter, Koki, Kasir)…"; full-stack langkah 5 |
| Waiter tetap membuat pesanan manual | `pelanggan-flow` → "Waiter membuat pesanan → Koki SELESAI → Kasir bayar tunai → DIBAYAR"; FE "Waiter — input pesanan manual" |
| Pelanggan melihat status pesanan | `pelanggan-flow` → "Koki memperbarui status…"; `realtime`; full-stack |
| Pembayaran berhasil / pending / gagal | `pembayaran-midtrans` → "pending → … settlement", "deny → GAGAL … coba lagi", expire, cancel, capture+challenge; unit `midtrans.mapper` |

### 3.2 Integrasi

| Kebutuhan | Bukti |
|---|---|
| Relasi pesanan–item–meja–pembayaran | `pelanggan-flow` (cek baris `pesanan`/`order_item` di DB), `pembayaran-midtrans` (`pembayaran`, `transaksi_midtrans`) |
| Total dihitung backend | `pelanggan-flow` → "item yang sama digabung dan harga selalu dari database", "menolak manipulasi: totalHarga/status/mejaId/pelangganId" |
| Tidak ada pesanan ganda | `pelanggan-flow` → idempotensi (berurutan **dan** 5 request bersamaan); FE `Checkout` "klik ganda… hanya SATU pesanan" |
| Status internal → pelanggan | `realtime` (10 pengukuran), full-stack |
| Webhook valid memperbarui status | `pembayaran-midtrans` → "pending → tetap MENUNGGU; settlement → Pembayaran dibuat…" |
| Signature tidak valid ditolak | `pembayaran-midtrans` → "signature tidak valid ditolak (403)…", "nominal diubah tanpa menghitung ulang signature (403)" |
| Webhook berulang idempoten | `pembayaran-midtrans` → "notifikasi settlement yang sama dikirim berulang", "BERSAMAAN (5x) … tepat satu Pembayaran", "notifikasi tidak berurutan" |
| Nominal / order_id tidak cocok | `pembayaran-midtrans` → "nominal TIDAK cocok… (400)", "order_id yang tidak dikenal… diabaikan" |
| Midtrans tidak merusak alur manual | `pembayaran-midtrans` → "Kasir tidak dapat mencatat pembayaran manual… (409)", "pembayaran Midtrans tidak merusak laporan…", pembayaran manual membatalkan percobaan online |

### 3.3 Otorisasi & keamanan

| Kebutuhan | Bukti |
|---|---|
| Pelanggan tidak dapat mengakses data pelanggan lain | `pelanggan-flow` → "pelanggan lain TIDAK dapat melihat atau membayar pesanan milik pelanggan A (404)"; `realtime` → "pelanggan lain TIDAK menerima event…" |
| Pelanggan tidak dapat mengakses endpoint staf | `rbac-meja` → "token PELANGGAN: %s %s → 403" (15 endpoint) + "tanpa token → 401" (15 endpoint) |
| Staf tidak kehilangan hak lama | `rbac-meja` → "matriks role" (36 kombinasi role × endpoint) + alur Waiter→Koki→Kasir lama |
| Server key tidak terekspos | `pembayaran-midtrans` → "konfigurasi publik hanya memuat client key", "membuat transaksi… tidak memuat server key"; pemindaian bundle frontend |
| Nominal & status pembayaran tidak dapat dimanipulasi dari frontend | `pembayaran-midtrans` → "pelanggan tidak dapat memanipulasi nominal lewat request", "klaim dari browser (redirect sukses) bukan bukti bayar"; FE `DetailPesanan` "callback sukses dari Snap BUKAN bukti bayar" |
| Hash password tidak bocor, eskalasi jabatan diblokir | `rbac-meja` → "GET /karyawan tidak pernah membocorkan hash password", "tidak dapat menaikkan jabatan sendiri", "pendaftaran karyawan baru hanya oleh Kepala Toko" |

## 4. Target penerimaan

| Target | Hasil |
|---|---|
| ≥ 95 % tes fungsional & integrasi lulus | 100 % |
| Seluruh skenario kritis berhasil | ya |
| Kesesuaian data pesanan 100 % | ya (dicek langsung ke database & via API internal) |
| Sinkronisasi status ≤ 3 detik | maks 35–109 ms (e2e, 3 run), ≤ 101 ms (full-stack) pada loopback |
| Tidak ada critical bug terbuka | tidak ada yang diketahui |
| Build frontend & backend berhasil | ya |
| Seluruh tes lama tetap lulus | ya — 128 tes backend lama tidak diubah |

## 5. Yang BELUM / tidak dapat diuji

- **Pembayaran Midtrans Sandbox/production sungguhan** (butuh kredensial Anda; tidak ada akses internet di sandbox).
- Popup Midtrans Snap di browser nyata dan perangkat ponsel (pengujian UI memakai jsdom; tidak ada browser).
- Uji beban / banyak pengguna bersamaan; batas laju bersifat in-memory.
- Migrasi pada NeonDB Anda (diuji pada PostgreSQL 16 lokal dengan data lama); `prisma migrate dev` tidak dapat dijalankan di sandbox — migrasi ditulis tangan mengikuti konvensi Prisma.
