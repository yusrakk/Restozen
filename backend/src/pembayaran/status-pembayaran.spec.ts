import { hitungStatusPembayaran } from './status-pembayaran';

describe('hitungStatusPembayaran', () => {
    const t = (status: string, menit: number) => ({ status, createdAt: new Date(Date.now() - menit * 60000) });

    it('BELUM_BAYAR bila tidak ada pembayaran maupun transaksi', () => {
        expect(hitungStatusPembayaran({})).toBe('BELUM_BAYAR');
        expect(hitungStatusPembayaran({ Pembayaran: [], TransaksiMidtrans: [] })).toBe('BELUM_BAYAR');
    });

    it('LUNAS bila ada baris pembayaran (Kasir manual maupun Midtrans), apa pun status transaksinya', () => {
        expect(hitungStatusPembayaran({ Pembayaran: [{}], TransaksiMidtrans: [t('GAGAL', 1)] })).toBe('LUNAS');
    });

    it('mengikuti percobaan Midtrans TERBARU', () => {
        expect(hitungStatusPembayaran({ TransaksiMidtrans: [t('GAGAL', 30), t('MENUNGGU', 5)] })).toBe('MENUNGGU');
        expect(hitungStatusPembayaran({ TransaksiMidtrans: [t('MENUNGGU', 30), t('KEDALUWARSA', 5)] })).toBe('KEDALUWARSA');
        expect(hitungStatusPembayaran({ TransaksiMidtrans: [t('DIBATALKAN', 1)] })).toBe('DIBATALKAN');
        expect(hitungStatusPembayaran({ TransaksiMidtrans: [t('GAGAL', 1)] })).toBe('GAGAL');
        expect(hitungStatusPembayaran({ TransaksiMidtrans: [t('DIKEMBALIKAN', 1)] })).toBe('DIKEMBALIKAN');
        expect(hitungStatusPembayaran({ TransaksiMidtrans: [t('BERHASIL', 1)] })).toBe('LUNAS');
    });
});
