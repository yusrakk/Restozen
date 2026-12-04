# Audit Repository RestoZen — kondisi awal

Audit dilakukan pada kode aktif (`manajemen-restoran-main.zip`) **sebelum** perubahan apa pun.

## 1. Ringkasan teknis

| Bagian | Teknologi (versi aktual di `package.json`) |
|---|---|
| Backend | NestJS 11, Prisma 6.6, PostgreSQL (NeonDB), JWT (`passport-jwt`), `class-validator`, bcrypt, Jest |
| Frontend | React 19 + Vite 6 (JavaScript), Tailwind CSS 4, React Router 7, axios, react-toastify, lucide-react |
| Role | `Jabatan`: `KEPALA_TOKO`, `KASIR`, `KOKI`, `WAITER` |
| Real-time | Tidak ada (hanya polling 10 detik pada Sidebar Waiter) |
| Pembayaran | Manual oleh Kasir (`CASH` / `CARD`), tanpa payment gateway |

Skema awal: `Karyawan`, `Produk`, `StokBahan`, `Resep`, `Pesanan` (UUID, `waiterId` **wajib**), `OrderItem`, `Pembayaran` (1-1 dengan pesanan), `Pengeluaran`, `LaporanKeuangan`, `LaporanTransaksi`, `SnapshotStokBahan`.
`StatusPesanan`: `DIBUAT` → `SELESAI` → `DIBAYAR`.

## 2. Alur yang sudah berjalan (dipertahankan)

1. **Waiter** membuat pesanan (`POST /pesanan`, status `DIBUAT`).
2. **Koki** melihat pesanan yang belum `DIBAYAR`, menekan "Tandai Selesai" (`PATCH /pesanan/:id` → `SELESAI`).
3. **Waiter** melihat pesanan `SELESAI` di "Pesan Masuk" untuk diantar.
4. **Kasir** melihat pesanan `SELESAI`, menerima pembayaran (`POST /pembayaran` → pesanan `DIBAYAR`).
5. **Kepala Toko**: dashboard, laporan, stok, resep, menu, karyawan.

## 3. Hasil pengujian awal (baseline)

| Pemeriksaan | Hasil awal |
|---|---|
| Backend `jest` | 18 suite, **128 test lulus** |
| Backend `nest build` | berhasil |
| Frontend `vite build` | berhasil |
| Frontend `eslint` | 1 error + 4 warning bawaan (`Login.jsx` `err` tak terpakai; 4× `react-hooks/exhaustive-deps` di halaman Profile) |
| e2e bawaan | 1 test (`GET /` → "Hello World!") |

## 4. Temuan audit

| # | Temuan | Dampak | Tindakan |
|---|---|---|---|
| 1 | **Tidak ada satu pun endpoint yang dilindungi** (tidak ada `@UseGuards`) | Siapa pun (termasuk pelanggan) dapat membaca/menghapus pesanan, menandai pesanan "lunas", mengubah karyawan | **Diperbaiki**: JWT + role pada semua controller internal (lihat `docs/API.md`) |
| 2 | `RolesGuard` tidak pernah dipakai dan membaca `user.role`, padahal `JwtStrategy` mengembalikan record karyawan (`jabatan`) | RBAC yang ada tidak berfungsi | **Diperbaiki** (`role` diisi, guard mendukung level class) |
| 3 | `POST /auth/register` terbuka dan menerima `jabatan` bebas | Siapa pun dapat mendaftar sebagai `KEPALA_TOKO` | **Diperbaiki**: hanya Kepala Toko; saat belum ada karyawan sama sekali (instalasi baru) tetap terbuka untuk akun pertama |
| 4 | Hash password bocor di `GET /karyawan`, `GET /karyawan/:id`, dan relasi `waiter`/`koki` pada `GET /pesanan` | Kebocoran hash | **Diperbaiki** (interceptor menghapus `password` dari response) |
| 5 | `PATCH /karyawan/:id` dapat mengubah `jabatan` siapa pun | Eskalasi hak akses | **Diperbaiki**: non-Kepala-Toko hanya boleh mengubah profilnya sendiri dan tidak boleh mengubah `jabatan`/`aktif` |
| 6 | URL backend `http://localhost:3000` di-hardcode di **35 tempat (23 file)** frontend | Tidak dapat dipakai dari ponsel pelanggan / Vercel | **Diperbaiki**: `VITE_API_URL` (default tetap `http://localhost:3000`) |
| 7 | ID karyawan di-hardcode (Profile Koki=3, Kasir=4, Kepala Toko=5; Waiter Menu `waiterId:4, kokiId:3`; Koki `kokiId=3`) | Salah mengubah profil orang lain / FK error bila ID berbeda | **Diperbaiki**: memakai ID akun yang login |
| 8 | Halaman Koki/Kasir/Waiter hanya memuat data sekali (tanpa refresh) | Pesanan QR baru tidak terlihat tanpa reload | **Diperbaiki**: Socket.IO + polling cadangan |
| 9 | `Pesanan` tidak punya `updatedAt`, padahal "Pesan Masuk" Waiter mengurutkan dengan `updatedAt` | Urutan/tanggal tidak valid | **Diperbaiki**: kolom `updatedAt` ditambahkan |
| 10 | `LaporanService.getLaporanPesanan`: `ReferenceError` ("Cannot access 'itemTerlaris' before initialization") begitu ada data pesanan | Laporan pesanan Kepala Toko error 500 | **Diperbaiki minimal** (satu blok); tes lama tetap lulus |
| 11 | `AuthService.register` meng-hash password **dua kali** (sekali di AuthService, sekali di KaryawanService) | Akun hasil `/auth/register` tidak dapat login | **Tidak diubah** (test lama mengunci perilaku ini). Gunakan `POST /karyawan` (sekali hash). Dilaporkan terpisah |
| 12 | "Item terlaris" pada laporan tidak difilter tanggal | Angka laporan tidak mencerminkan rentang | Tidak diubah (di luar lingkup), dilaporkan |
| 13 | Dashboard "Penghasilan hari ini" menjumlah `totalHarga` semua pesanan (belum tentu sudah dibayar) | Angka dapat lebih besar dari kas | Tidak diubah (di luar lingkup), dilaporkan |
| 14 | `Pesanan.waiterId` wajib | Pesanan mandiri pelanggan tidak punya Waiter | **Diperbaiki**: dibuat opsional (migrasi aman) |
| 15 | Status `SEDANG_DIMASAK` dipakai di UI Koki tetapi tidak ada di enum | Tidak berbahaya (cabang mati) | Dibiarkan |
| 16 | ESLint backend tidak mengaktifkan aturan apa pun (konfigurasi kosong) | Tidak ada pemeriksaan gaya | Dibiarkan |

## 5. Kekurangan terhadap target capstone dan perubahan yang dibutuhkan

| Kebutuhan | Kondisi awal | Perubahan |
|---|---|---|
| Role Pelanggan | Tidak ada | Identitas tamu (`Pelanggan`) + JWT ber-role `PELANGGAN` (bukan karyawan) |
| Meja & QR | Tidak ada | Model `Meja` (token QR acak 128-bit), CRUD, regenerasi QR, halaman Kepala Toko |
| Self-order | Tidak ada | Modul `pelanggan` (menu, pesanan idempoten, riwayat, tracking) + 5 halaman pelanggan |
| Asal pesanan & meja pada pesanan | Tidak ada | Kolom `sumber`, `mejaId`, `mejaNomor`, `pelangganId`, `catatan`, `kunciIdempotensi`, `updatedAt` |
| Ketersediaan/gambar menu | Tidak ada | `Produk.tersedia`, `gambarUrl`, `kategori` |
| Real-time ≤ 3 detik | Tidak ada | Socket.IO (gateway ber-JWT) + polling cadangan |
| Midtrans Snap + webhook | Tidak ada | Model `TransaksiMidtrans`, modul `midtrans`, `POST /midtrans/notification` |
| RBAC untuk endpoint lama | Tidak ada | Guard JWT + role di semua controller |

Seluruh perubahan database bersifat **aditif** (`docs/PANDUAN_PENGEMBANGAN.md` §3).
