/**
 * Status pembayaran sebuah pesanan (diturunkan, tidak disimpan sebagai kolom agar tidak
 * pernah tidak sinkron dengan tabel pembayaran / transaksi_midtrans).
 */
export type StatusPembayaran =
    | 'BELUM_BAYAR'
    | 'MENUNGGU'
    | 'LUNAS'
    | 'GAGAL'
    | 'KEDALUWARSA'
    | 'DIBATALKAN'
    | 'DIKEMBALIKAN';

interface TransaksiRingkas {
    status: string;
    createdAt: Date | string;
}

/**
 * - Ada baris `pembayaran` (Kasir manual ATAU Midtrans yang sudah dikonfirmasi backend) => LUNAS
 * - Selain itu ikuti percobaan Midtrans terbaru; bila belum ada => BELUM_BAYAR
 */
export function hitungStatusPembayaran(pesanan: {
    Pembayaran?: unknown[] | null;
    TransaksiMidtrans?: TransaksiRingkas[] | null;
}): StatusPembayaran {
    if (pesanan.Pembayaran && pesanan.Pembayaran.length > 0) return 'LUNAS';

    const transaksi = [...(pesanan.TransaksiMidtrans ?? [])].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
    const terbaru = transaksi[0];
    if (!terbaru) return 'BELUM_BAYAR';

    switch (terbaru.status) {
        case 'MENUNGGU':
            return 'MENUNGGU';
        case 'BERHASIL':
            return 'LUNAS';
        case 'GAGAL':
            return 'GAGAL';
        case 'KEDALUWARSA':
            return 'KEDALUWARSA';
        case 'DIBATALKAN':
            return 'DIBATALKAN';
        case 'DIKEMBALIKAN':
            return 'DIKEMBALIKAN';
        default:
            return 'BELUM_BAYAR';
    }
}
