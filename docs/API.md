# Dokumentasi API (tambahan & perubahan kebijakan akses)

Semua endpoint internal memakai header `Authorization: Bearer <JWT>` dari `POST /auth/login`. Pelanggan memakai JWT sesi tamu dari `POST /pelanggan/sesi`.
Role: `KEPALA_TOKO`, `KASIR`, `KOKI`, `WAITER` (karyawan) dan `PELANGGAN` (tamu). Respons error umum: `401` (tanpa/invalid token), `403` (role tidak berhak), `404`, `409`, `400`.

## 1. Endpoint BARU

### Pelanggan (`/pelanggan`)

| Method & path | Akses | Keterangan |
|---|---|---|
| `POST /pelanggan/sesi` | Publik (batas 30/menit/token meja) | Body `{ tokenMeja, nama? }`. Validasi QR (404 tidak valid, 403 meja nonaktif). Mengembalikan `{ access_token, pelanggan, meja }`. Bila header `Authorization` pelanggan lama valid, identitas dipakai ulang |
| `GET /pelanggan/menu` | PELANGGAN | Menu + `tersedia`, `gambarUrl`, `kategori` |
| `GET /pelanggan/menu/:id` | PELANGGAN | Detail menu |
| `POST /pelanggan/pesanan` | PELANGGAN (10/menit/pelanggan) | Body `{ tokenMeja, items:[{productId, quantity 1..50}], catatan?, namaPelanggan? }`, header `Idempotency-Key` (8–100 karakter). Field lain ditolak. Status awal `DIBUAT`, `sumber=QR_PELANGGAN`. Respons memuat `duplikat: true/false` |
| `GET /pelanggan/pesanan` | PELANGGAN | Riwayat milik sendiri (maks 50 terbaru) |
| `GET /pelanggan/pesanan/:id` | PELANGGAN | Detail + status pesanan + status pembayaran; milik orang lain → 404 |
| `GET /pelanggan/pembayaran/konfigurasi` | PELANGGAN | `{ aktif, clientKey, snapJsUrl, isProduction }` (tanpa server key) |
| `POST /pelanggan/pesanan/:id/bayar` | PELANGGAN (10/menit) | Membuat/melanjutkan transaksi Snap → `{ snapToken, redirectUrl, midtransOrderId, grossAmount, clientKey, snapJsUrl }`. 409 bila sudah dibayar, 503 bila Midtrans belum dikonfigurasi |
| `POST /pelanggan/pesanan/:id/sinkron-pembayaran` | PELANGGAN (20/menit) | Backend memeriksa status ke Midtrans lalu mengembalikan pesanan terbaru (`sinkron:false` bila Midtrans tak terjangkau) |

### Meja (`/meja`)

| Method & path | Akses | Keterangan |
|---|---|---|
| `GET /meja`, `GET /meja/:id` | semua karyawan | Memuat `qrToken`, `urlMenu`, `aktif`, `terisi`, `pesananAktif` |
| `POST /meja` | KEPALA_TOKO | `{ nomor, nama?, kapasitas?, aktif? }` → token QR acak dibuat otomatis. 409 nomor ganda |
| `PATCH /meja/:id` | KEPALA_TOKO | 409 bila menonaktifkan meja yang masih punya pesanan aktif |
| `DELETE /meja/:id` | KEPALA_TOKO | 409 bila punya riwayat pesanan (nonaktifkan saja) |
| `POST /meja/:id/regenerasi-qr` | KEPALA_TOKO | Token baru; QR lama langsung tidak berlaku |

### Midtrans (`/midtrans`)

| Method & path | Akses | Keterangan |
|---|---|---|
| `POST /midtrans/notification` | Publik, **diverifikasi signature** | Webhook. `200` diproses/duplikat/order tak dikenal; `403` signature salah; `400` payload tak lengkap atau nominal/order_id tak cocok; `503` Midtrans belum dikonfigurasi / Get Status API tak terjangkau (Midtrans akan mengirim ulang) |
| `GET /midtrans/transaksi?status=&limit=` | KASIR, KEPALA_TOKO | Pemantauan transaksi online (tanpa `snapToken`) |

## 2. Endpoint LAMA — kebijakan akses (sebelumnya tidak ada)

| Endpoint | Role yang diizinkan |
|---|---|
| `POST /auth/login` | publik |
| `POST /auth/register` | KEPALA_TOKO (publik **hanya** bila belum ada karyawan) |
| `POST /karyawan` | KEPALA_TOKO (publik hanya bila belum ada karyawan — akun pertama) |
| `GET /karyawan`, `DELETE /karyawan/:id` | KEPALA_TOKO |
| `GET/PATCH /karyawan/:id` | KEPALA_TOKO; role lain hanya **diri sendiri** dan tanpa mengubah `jabatan`/`aktif` |
| `GET /menu`, `GET /menu/:id` | semua karyawan |
| `POST/PATCH/DELETE /menu` | KEPALA_TOKO (DTO menerima `gambarUrl`, `kategori`, `tersedia`) |
| `GET /pesanan`, `GET /pesanan/:id` | semua karyawan |
| `POST /pesanan` | WAITER, KEPALA_TOKO (opsional `mejaId`) |
| `PATCH /pesanan/:id` | KOKI, KASIR, WAITER, KEPALA_TOKO + aturan per-status (lihat `ALUR_PESANAN_PEMBAYARAN.md` §2.1) |
| `DELETE /pesanan/:id` | KEPALA_TOKO |
| `POST /pembayaran`, `GET /pembayaran`, `GET /pembayaran/:id` | KASIR, KEPALA_TOKO |
| `GET /pembayaran/pesanan/:pesananId` | KASIR, KEPALA_TOKO, WAITER |
| `DELETE /pembayaran/:id` | KEPALA_TOKO |
| `GET /resep*`, `GET /stok-bahan*` | semua karyawan |
| `POST/PATCH/DELETE /resep*`, `/stok-bahan*` | KEPALA_TOKO |
| `GET /laporan` | KEPALA_TOKO |

Response endpoint yang menyertakan data karyawan tidak lagi memuat field `password`.

## 3. Socket.IO (real-time)

Koneksi ke host backend yang sama, wajib JWT: `io(URL, { auth: { token } })`. Token tidak valid → event `auth_error` lalu koneksi diputus.
Room ditentukan **server**: karyawan → `staf`; pelanggan → `pelanggan:<id>` (hanya pesanan miliknya).

| Event (server → klien) | Penerima | Payload |
|---|---|---|
| `pesanan:baru` | staf | `{ id, status, sumber, mejaNomor, updatedAt, ts }` |
| `pesanan:diperbarui` | staf + pemilik pesanan | idem |
| `pembayaran:diperbarui` | staf + pemilik pesanan | `{ pesananId, statusTransaksi, ts }` |

Frontend memakai polling cadangan (3 detik saat socket terputus, 30 detik saat tersambung).
