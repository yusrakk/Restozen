# Integrasi Midtrans (Snap + Webhook)

Integrasi memakai **Midtrans Snap** dan **HTTP Notification (webhook)** sesuai dokumentasi resmi
([Snap](https://docs.midtrans.com/docs/snap), [Webhook](https://docs.midtrans.com/docs/https-notification-webhooks)).
Panggilan ke API Midtrans memakai `fetch` bawaan Node (tanpa library tambahan).

> **Status:** terverifikasi dengan **klien Midtrans palsu** pada pengujian otomatis (tanpa internet). Pembayaran
> **Sandbox sungguhan belum diuji** karena membutuhkan kredensial Midtrans Anda. Ikuti §4 untuk mengujinya.
> Jangan menyatakan integrasi *live* berhasil sebelum langkah §4 dan §6 selesai.

## 1. Mendapatkan kredensial (Sandbox)

1. Daftar di <https://dashboard.midtrans.com> lalu pilih lingkungan **Sandbox**.
2. **Settings → Access Keys**: salin **Client Key** (`SB-Mid-client-…`) dan **Server Key** (`SB-Mid-server-…`).
3. Isi `backend/.env`:

```env
MIDTRANS_SERVER_KEY="SB-Mid-server-xxxxxxxx"   # RAHASIA — hanya di backend
MIDTRANS_CLIENT_KEY="SB-Mid-client-xxxxxxxx"
MIDTRANS_IS_PRODUCTION="false"
MIDTRANS_VERIFY_WITH_STATUS_API="true"
CUSTOMER_APP_URL="https://<domain-frontend>"    # dipakai untuk redirect selesai Midtrans & QR Code
```

Server key **tidak pernah** dikirim ke browser; frontend hanya menerima client key dari `GET /pelanggan/pembayaran/konfigurasi`.
Tanpa kredensial, endpoint pembayaran menjawab 503 dan layar pelanggan menyarankan **bayar di kasir** (pesanan tetap berjalan).

## 2. Mengatur Notification URL (webhook)

Di dashboard Midtrans (Sandbox): **Settings → Configuration → Payment Notification URL**, isi:

```
https://<domain-backend>/midtrans/notification
```

Backend harus dapat dijangkau dari internet (HTTPS). Setiap notifikasi diverifikasi dengan:

1. `signature_key` = `SHA512(order_id + status_code + gross_amount + ServerKey)` (dibandingkan *timing-safe*);
2. (default) **Get Status API** Midtrans — status resmi dari Midtrans dipakai, sehingga notifikasi usang tidak berbahaya;
3. kecocokan `order_id` dan `gross_amount` dengan transaksi yang tersimpan.

Tombol **Test notification** di dashboard dibalas `200` (order_id tidak dikenal diabaikan).

## 3. Menguji webhook secara lokal

Midtrans tidak dapat menjangkau `localhost`. Dua pilihan:

**A. URL publik sementara (ngrok)**

```bash
ngrok http 3000                       # salin URL https://xxxx.ngrok-free.app
# isi Payment Notification URL = https://xxxx.ngrok-free.app/midtrans/notification
# set backend: CORS_ORIGINS, CUSTOMER_APP_URL; frontend: VITE_API_URL=https://xxxx.ngrok-free.app
```

Catatan ngrok gratis: frontend otomatis mengirim header `ngrok-skip-browser-warning` bila `VITE_API_URL` memuat "ngrok".

**B. Tanpa webhook:** setelah membayar di Snap, tekan **Cek status pembayaran** pada halaman pesanan. Backend bertanya langsung
ke Midtrans (server-to-server) dan memperbarui status dengan jalur yang sama seperti webhook.

## 4. Skenario uji Sandbox (checklist)

| # | Skenario | Cara | Hasil yang diharapkan |
|---|---|---|---|
| 1 | Berhasil | Pesan → **Bayar sekarang** → pilih QRIS/e-wallet/VA → selesaikan lewat [Simulator Midtrans](https://simulator.sandbox.midtrans.com) atau kartu uji Sandbox | Status pembayaran **Lunas**; `pembayaran` terbuat (`MIDTRANS_<metode>`); Kasir melihat "Sudah lunas" |
| 2 | Menunggu | Pilih VA/QRIS lalu **jangan** dibayar | Status **Menunggu pembayaran**; pesanan tetap diproses dapur |
| 3 | Gagal | Kartu uji yang ditolak (Deny) | Status **Pembayaran gagal**; tombol bayar muncul lagi |
| 4 | Kedaluwarsa | Biarkan melewati batas waktu metode | Status **kedaluwarsa** |
| 5 | Notifikasi ganda | Kirim ulang notifikasi dari dashboard Midtrans | Tetap satu `pembayaran` |

Daftar kartu/akun uji terbaru: <https://docs.midtrans.com/docs/testing-payment-on-sandbox>.
Simulasi tanpa internet tersedia di test otomatis (`backend/test/pembayaran-midtrans.e2e-spec.ts`).

## 5. Pemetaan status dan aturan

Lihat `docs/ALUR_PESANAN_PEMBAYARAN.md` §3.3. Ringkas: `settlement`/`capture+accept` → berhasil; `pending` → menunggu;
`deny`/`failure` → gagal; `cancel` → dibatalkan; `expire` → kedaluwarsa; `refund`/`chargeback` → dikembalikan (manual).

Detail implementasi:

- `order_id` = `RZ-<12 hex id pesanan>-<8 hex acak>` (≤ 50 karakter, unik per percobaan).
- `gross_amount` = Σ(`price` × `quantity`) item pesanan dibulatkan ke Rupiah bulat — sama persis dengan `item_details` (syarat Midtrans).
- Token Snap yang masih segar (< 20 jam) dipakai ulang agar tidak membuat tagihan ganda.
- Metode tersimpan di `pembayaran.metode` sebagai `MIDTRANS_<payment_type>` (mis. `MIDTRANS_QRIS`).
- Data kartu/rekening **tidak** disimpan; hanya `transaction_id`, `payment_type`, `transaction_status`, `fraud_status`, nominal, dan waktu.

## 6. Aktivasi production

1. Selesaikan verifikasi bisnis/merchant di Midtrans sampai akun **Production** aktif.
2. Ambil **Production Server Key & Client Key** (Settings → Access Keys, lingkungan Production).
3. Ubah env backend: `MIDTRANS_SERVER_KEY`, `MIDTRANS_CLIENT_KEY` (kunci production), `MIDTRANS_IS_PRODUCTION="true"`.
4. Atur **Payment Notification URL** pada dashboard **Production** → `https://<domain-backend>/midtrans/notification` (HTTPS valid).
5. Uji transaksi nominal kecil end-to-end; pastikan webhook diterima (lihat `GET /midtrans/transaksi`).
6. Batasi `CORS_ORIGINS` ke domain frontend; putar (rotate) kunci bila pernah terekspos.

## 7. Pemecahan masalah

| Gejala | Penyebab umum |
|---|---|
| `502 Gagal membuat transaksi pembayaran` | Server Key salah / tidak cocok dengan lingkungan (Sandbox vs Production); lihat log backend (`HTTP 401`) |
| Webhook `403 Signature tidak valid` | Server Key di backend berbeda dengan akun yang mengirim notifikasi |
| Webhook `400 Nominal tidak sesuai` | Data pesanan berubah setelah transaksi dibuat (seharusnya tidak terjadi) — periksa log |
| Status tetap "Menunggu" | Webhook tidak sampai (URL/HTTPS/ngrok) — tekan **Cek status pembayaran** atau periksa Notification URL |
| `503 Pembayaran digital belum dikonfigurasi` | `MIDTRANS_SERVER_KEY`/`MIDTRANS_CLIENT_KEY` kosong |
