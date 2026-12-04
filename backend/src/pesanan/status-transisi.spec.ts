import { BadRequestException } from '@nestjs/common';
import { validasiTransisiStatus } from './status-transisi';

describe('validasiTransisiStatus', () => {
    const bayar = [{ id: 'b1' }];

    it('mengizinkan alur normal DIBUAT -> SELESAI -> DIBAYAR (dengan pembayaran)', () => {
        expect(() => validasiTransisiStatus({ status: 'DIBUAT', Pembayaran: [] }, 'SELESAI')).not.toThrow();
        expect(() => validasiTransisiStatus({ status: 'SELESAI', Pembayaran: bayar }, 'DIBAYAR')).not.toThrow();
    });

    it('status yang sama diterima (idempoten) — frontend lama mengirim DIBAYAR dua kali', () => {
        expect(() => validasiTransisiStatus({ status: 'DIBAYAR', Pembayaran: bayar }, 'DIBAYAR')).not.toThrow();
        expect(() => validasiTransisiStatus({ status: 'SELESAI', Pembayaran: [] }, 'SELESAI')).not.toThrow();
    });

    it.each([
        ['DIBAYAR', 'SELESAI'],
        ['DIBAYAR', 'DIBUAT'],
        ['SELESAI', 'DIBUAT'],
    ])('menolak status mundur %s -> %s', (dari, ke) => {
        expect(() => validasiTransisiStatus({ status: dari, Pembayaran: bayar }, ke)).toThrow(BadRequestException);
    });

    it('DIBAYAR butuh pesanan SELESAI dan pembayaran terkonfirmasi', () => {
        expect(() => validasiTransisiStatus({ status: 'DIBUAT', Pembayaran: bayar }, 'DIBAYAR')).toThrow(/belum selesai/);
        expect(() => validasiTransisiStatus({ status: 'SELESAI', Pembayaran: [] }, 'DIBAYAR')).toThrow(/belum memiliki pembayaran/);
        expect(() => validasiTransisiStatus({ status: 'SELESAI' }, 'DIBAYAR')).toThrow(BadRequestException);
    });
});
