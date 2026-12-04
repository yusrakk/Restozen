// Format tampilan & pemetaan status untuk antarmuka pelanggan.

export const rupiah = (angka) => `Rp ${Number(angka || 0).toLocaleString('id-ID')}`;

export const waktuLokal = (iso) =>
  iso
    ? new Date(iso).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
    : '';

/** Langkah yang ditampilkan pelanggan — sesuai status SEBENARNYA di database (DIBUAT/SELESAI/DIBAYAR). */
export const LANGKAH_PESANAN = [
  { kunci: 'DIBUAT', judul: 'Pesanan diterima', deskripsi: 'Dapur sedang menyiapkan pesanan Anda' },
  { kunci: 'SELESAI', judul: 'Siap disajikan', deskripsi: 'Pesanan sudah siap dan sedang diantar ke meja' },
  { kunci: 'DIBAYAR', judul: 'Selesai', deskripsi: 'Pesanan selesai dan pembayaran lunas' },
];

export function indeksLangkah(status) {
  const i = LANGKAH_PESANAN.findIndex((l) => l.kunci === status);
  return i === -1 ? 0 : i;
}

/** Status pembayaran dari backend -> label + warna lencana. */
export const LABEL_PEMBAYARAN = {
  BELUM_BAYAR: { label: 'Belum dibayar', warna: 'bg-amber-100 text-amber-700' },
  MENUNGGU: { label: 'Menunggu pembayaran', warna: 'bg-amber-100 text-amber-700' },
  LUNAS: { label: 'Lunas', warna: 'bg-green-100 text-green-700' },
  GAGAL: { label: 'Pembayaran gagal', warna: 'bg-red-100 text-red-700' },
  KEDALUWARSA: { label: 'Pembayaran kedaluwarsa', warna: 'bg-gray-200 text-gray-600' },
  DIBATALKAN: { label: 'Pembayaran dibatalkan', warna: 'bg-gray-200 text-gray-600' },
  DIKEMBALIKAN: { label: 'Dana dikembalikan', warna: 'bg-purple-100 text-purple-700' },
};

export const labelPembayaran = (status) => LABEL_PEMBAYARAN[status] ?? LABEL_PEMBAYARAN.BELUM_BAYAR;

export const LABEL_STATUS_PESANAN = {
  DIBUAT: { label: 'Sedang disiapkan', warna: 'bg-blue-100 text-blue-700' },
  SELESAI: { label: 'Siap disajikan', warna: 'bg-indigo-100 text-indigo-700' },
  DIBAYAR: { label: 'Selesai', warna: 'bg-green-100 text-green-700' },
};

export const labelStatusPesanan = (status) => LABEL_STATUS_PESANAN[status] ?? LABEL_STATUS_PESANAN.DIBUAT;

/** Pesan ramah untuk kegagalan API (mendukung pesan validasi berupa array). */
export function pesanDariError(err, cadangan = 'Terjadi kesalahan. Silakan coba lagi.') {
  if (!err?.response) {
    return err?.code === 'ECONNABORTED'
      ? 'Koneksi terlalu lambat. Periksa jaringan Anda lalu coba lagi.'
      : 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda.';
  }
  const pesan = err.response.data?.message;
  if (Array.isArray(pesan)) return pesan.join(', ');
  return pesan || cadangan;
}

/** Ringkasan item untuk daftar riwayat, mis. "Nasi Goreng ×2, Es Teh +1 lainnya". */
export function ringkasItem(items = []) {
  if (items.length === 0) return '';
  const [pertama, ...sisa] = items;
  const dasar = `${pertama.nama ?? 'Menu'} ×${pertama.quantity}`;
  return sisa.length > 0 ? `${dasar}, +${sisa.length} lainnya` : dasar;
}
