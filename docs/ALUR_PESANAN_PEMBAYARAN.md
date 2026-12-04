# Alur Data: Pelanggan, Pesanan, Meja, dan Pembayaran

Dokumen ini menjelaskan **aturan bisnis** yang diterapkan dan alasannya. Semua pesanan (QR maupun Waiter) berada
pada **satu tabel `pesanan`** dan **satu alur dapur** yang sama.

## 1. Aturan utama: kapan pesanan QR masuk antrean dapur?

> **Pesanan QR langsung masuk antrean dapur (status `DIBUAT`) begitu checkout berhasil — tidak menunggu pembayaran.**
> Pembayaran bersifat **terpisah**: pelanggan dapat membayar online (Midtrans) kapan saja setelah checkout, atau bayar di kasir.

Alasan:

1. Sesuai proposal capstone: pelanggan *memesan → dapur memproses → diantar Waiter → pembayaran*; pembayaran digital menggantikan konfirmasi manual Kasir.
2. Dapur tidak bergantung pada kecepatan/keandalan webhook Midtrans (webhook dapat tertunda).
3. Alur pesanan manual (Waiter → Koki → Kasir) **tidak berubah**.
4. Risiko pesanan iseng dibatasi oleh: token meja acak yang hanya ada pada QR fisik, batas laju (10 pesanan/menit/pelanggan), lencana "Belum dibayar" pada layar staf, dan hak Kepala Toko untuk menghapus pesanan.

Pembayaran yang `pending`, gagal, atau kedaluwarsa **tidak membatalkan pesanan**; pelanggan dapat mencoba lagi (order_id Midtrans baru) atau membayar di kasir.

## 2. Status

### 2.1 Status pesanan (enum lama, tidak diubah)

`DIBUAT` (diterima, di antrean/diproses dapur) → `SELESAI` (selesai dimasak, diantar Waiter) → `DIBAYAR` (**selesai dimasak DAN lunas**)

Aturan perubahan (diterapkan di backend, `PesananStatusGuard`):

| Perubahan | Siapa | Syarat |
|---|---|---|
| `DIBUAT → SELESAI` | Koki, Kepala Toko | — (`kokiId` otomatis = akun yang login) |
| `SELESAI → DIBAYAR` | Kasir, Waiter, Kepala Toko | harus sudah ada pembayaran terkonfirmasi |
| mundur (mis. `DIBAYAR → SELESAI`) | — | ditolak (400) |
| status yang sama | — | diterima (idempoten; frontend lama mengirim `DIBAYAR` dua kali) |

### 2.2 Status pembayaran (diturunkan, tidak disimpan sebagai kolom)

| Nilai | Arti | Sumber |
|---|---|---|
| `BELUM_BAYAR` | belum ada pembayaran maupun percobaan online | — |
| `MENUNGGU` | pelanggan membuka Snap, belum selesai | `transaksi_midtrans.status = MENUNGGU` |
| `LUNAS` | ada baris `pembayaran` (Kasir manual **atau** Midtrans terverifikasi backend) | `pembayaran` |
| `GAGAL` / `KEDALUWARSA` / `DIBATALKAN` | percobaan online terakhir gagal / habis waktu / dibatalkan | `transaksi_midtrans` |
| `DIKEMBALIKAN` | refund/chargeback (perlu tindak lanjut manual) | `transaksi_midtrans` |

### 2.3 Kombinasi dan siapa yang bertindak

| Status pesanan | Pembayaran | Layar Koki | Layar Waiter | Layar Kasir | Layar pelanggan |
|---|---|---|---|---|---|
| `DIBUAT` | belum | di antrean | "Pesanan diproses" | — | "Pesanan diterima" + tombol Bayar |
| `DIBUAT` | **lunas (online)** | di antrean (lencana *Lunas*) | idem | tercatat sudah lunas | "Pesanan diterima" + *Lunas* |
| `SELESAI` | belum | selesai | **Pesan Masuk** (antar) | **Pembayaran** (bayar manual) | "Siap disajikan" + tombol Bayar |
| `SELESAI` | **lunas** | selesai | **Pesan Masuk** + tombol **Sudah Diantar** | daftar "Sudah lunas — menunggu diantar" | "Siap disajikan" + *Lunas* |
| `DIBAYAR` | lunas | — | — | Riwayat transaksi | "Selesai" |

Aturan penutupan: **`DIBAYAR` = selesai dimasak + lunas**, siapa pun yang terakhir terpenuhi:

- dibayar **setelah** `SELESAI` → webhook langsung menjadikan `DIBAYAR`;
- dibayar **sebelum** `SELESAI` → status dapur tidak diganggu; setelah `SELESAI` Waiter menekan **Sudah Diantar** → `DIBAYAR`.

## 3. Diagram

### 3.1 Pemesanan oleh pelanggan

```mermaid
sequenceDiagram
    actor P as Pelanggan
    participant FE as Frontend (React)
    participant BE as Backend (NestJS)
    participant DB as PostgreSQL
    participant K as Koki/Waiter/Kasir

    P->>FE: Pindai QR  → /menu/<token-meja>
    FE->>BE: POST /pelanggan/sesi {tokenMeja}
    BE->>DB: cari meja by qrToken (aktif?)
    BE-->>FE: JWT role PELANGGAN + nomor meja
    FE->>BE: GET /pelanggan/menu
    P->>FE: pilih menu, keranjang, checkout
    FE->>BE: POST /pelanggan/pesanan (Idempotency-Key, hanya id+jumlah)
    BE->>DB: validasi meja & menu, hitung total dari harga DB, simpan (transaksi)
    BE-->>K: Socket.IO "pesanan:baru"
    BE-->>FE: pesanan (status DIBUAT)
    K->>BE: PATCH /pesanan/:id {status: SELESAI}
    BE->>DB: simpan
    BE-->>FE: Socket.IO "pesanan:diperbarui" (≤ 3 dtk)
```

### 3.2 Pembayaran Midtrans

```mermaid
sequenceDiagram
    actor P as Pelanggan
    participant FE as Frontend
    participant BE as Backend
    participant MT as Midtrans
    participant DB as PostgreSQL

    P->>FE: "Bayar sekarang"
    FE->>BE: POST /pelanggan/pesanan/:id/bayar
    BE->>DB: hitung gross_amount dari item pesanan
    BE->>MT: POST /snap/v1/transactions (order_id unik, Basic Auth server key)
    MT-->>BE: token Snap
    BE-->>FE: snapToken + clientKey (bukan server key)
    FE->>MT: snap.pay(token)  (popup)
    P->>MT: bayar (QRIS / e-wallet / VA / kartu)
    MT->>BE: POST /midtrans/notification (webhook)
    BE->>BE: verifikasi signature SHA512 + Get Status API + cocokkan order_id & nominal
    BE->>DB: (transaksi, kunci baris) buat pembayaran sekali saja; DIBAYAR bila dapur sudah SELESAI
    BE-->>FE: Socket.IO "pembayaran:diperbarui"
    Note over FE: Callback/redirect browser BUKAN bukti bayar.<br/>FE hanya meminta backend memeriksa ke Midtrans.
```

### 3.3 Status transaksi Midtrans → `StatusTransaksi`

| Midtrans `transaction_status` (+ `fraud_status`) | RestoZen |
|---|---|
| `settlement`; `capture` + `accept` | `BERHASIL` (membuat `pembayaran`) |
| `pending`; `authorize`; `capture` + `challenge` | `MENUNGGU` |
| `deny`; `failure`; `capture` + `deny` | `GAGAL` |
| `cancel` | `DIBATALKAN` |
| `expire` | `KEDALUWARSA` |
| `refund`, `partial_refund`, `chargeback`, `partial_chargeback` | `DIKEMBALIKAN` (tindak lanjut manual) |

Transisi yang diizinkan (membuat pemrosesan **idempoten** dan tahan notifikasi tidak berurutan):
`MENUNGGU → semua` · `BERHASIL → DIKEMBALIKAN` · `GAGAL/KEDALUWARSA/DIBATALKAN → BERHASIL` · lainnya diabaikan.

## 4. Jaminan keamanan & konsistensi

| Risiko | Penanganan |
|---|---|
| Harga/total dimanipulasi dari browser | Request pelanggan hanya `productId` + `quantity`; total dihitung backend dari harga database. Field tak dikenal (`totalHarga`, `status`, `mejaId`, …) ditolak (400) |
| Pesanan ganda (klik ganda/kirim ulang) | Header `Idempotency-Key` + unique `(pelangganId, kunciIdempotensi)`; request bersamaan dengan kunci sama menghasilkan satu pesanan |
| Pelanggan melihat pesanan orang lain | Semua query difilter `pelangganId` dari JWT; pesanan orang lain dijawab **404**; room Socket.IO per pelanggan |
| Webhook palsu | Signature SHA512 (`order_id+status_code+gross_amount+ServerKey`) dibandingkan *timing-safe*; ditambah Get Status API |
| Notifikasi ganda / tidak berurutan | Baris transaksi dikunci (`SELECT … FOR UPDATE`), transisi dibatasi, `pembayaran.orderId` unik → paling banyak satu pembayaran |
| Nominal / order_id tidak cocok | Ditolak 400; pesanan tidak menjadi lunas |
| Double pay (kasir + online) | Percobaan online yang menunggu dibatalkan saat kasir menerima pembayaran; bila Midtrans tetap settle, transaksi ditandai `PEMBAYARAN GANDA` (refund manual), **tidak** membuat pembayaran kedua |
| Server key bocor | Hanya dibaca dari env backend; endpoint konfigurasi hanya mengirim client key |
| Regenerasi QR merusak riwayat | Pesanan terhubung ke meja lewat **ID** dan menyimpan **salinan nomor meja**; token QR hanya dipakai saat memesan |
| Pesanan lama / laporan | Kolom baru aditif; `pembayaran` Midtrans memakai tabel & kolom yang sama dengan pembayaran Kasir sehingga laporan keuangan tetap benar |

## 5. Pengecualian yang ditangani Kasir / Kepala Toko

- **Transaksi Online** (`/kasir/transaksi-online`): memantau semua percobaan Midtrans; kolom **Catatan** menandai `PEMBAYARAN GANDA` dan `DIKEMBALIKAN`.
- Refund/chargeback: `pembayaran` **tidak** dihapus otomatis. Tindak lanjut manual (refund via dashboard Midtrans; Kepala Toko dapat menghapus baris pembayaran bila perlu).
- Webhook tertunda/tidak terjangkau (mis. pengembangan lokal): pelanggan menekan **Cek status pembayaran** → backend bertanya langsung ke Midtrans (server-to-server).
