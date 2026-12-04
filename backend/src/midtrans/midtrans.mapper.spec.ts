import { StatusTransaksi } from '@prisma/client';
import {
    hitungSignature,
    parseGrossAmount,
    parseWaktuMidtrans,
    petaStatusMidtrans,
    signatureValid,
    transisiDiizinkan,
} from './midtrans.mapper';

describe('midtrans.mapper', () => {
    const SERVER_KEY = 'SB-Mid-server-contoh';

    describe('signature (SHA512 order_id+status_code+gross_amount+serverKey)', () => {
        it('menghasilkan nilai yang sama dengan perhitungan referensi', () => {
            expect(hitungSignature('RZ-abc-1234', '200', '35000.00', SERVER_KEY)).toBe(
                'ce0e7c33430cfcae1b41cd68bbab61dd3f5d78498cee58ad2a683d9e35002eb063e20f99efdae567523c2b01f3622b4f40df958a27800f634f19a555299afb0d',
            );
        });

        it('menerima signature yang benar dan memakai gross_amount persis seperti string yang diterima', () => {
            const data = {
                order_id: 'RZ-abc-1234',
                status_code: '200',
                gross_amount: '35000.00',
                signature_key: hitungSignature('RZ-abc-1234', '200', '35000.00', SERVER_KEY),
            };
            expect(signatureValid(data, SERVER_KEY)).toBe(true);
            // "35000" (tanpa .00) menghasilkan hash berbeda -> harus ditolak
            expect(signatureValid({ ...data, gross_amount: '35000' }, SERVER_KEY)).toBe(false);
        });

        it('menolak signature salah, server key salah, atau field kosong', () => {
            const data = {
                order_id: 'RZ-1',
                status_code: '200',
                gross_amount: '1000.00',
                signature_key: hitungSignature('RZ-1', '200', '1000.00', SERVER_KEY),
            };
            expect(signatureValid({ ...data, signature_key: 'x'.repeat(128) }, SERVER_KEY)).toBe(false);
            expect(signatureValid(data, 'server-key-lain')).toBe(false);
            expect(signatureValid(data, '')).toBe(false);
            expect(signatureValid({ ...data, signature_key: undefined }, SERVER_KEY)).toBe(false);
            expect(signatureValid({ order_id: 'RZ-1', signature_key: data.signature_key }, SERVER_KEY)).toBe(false);
            expect(signatureValid({ ...data, order_id: 'RZ-2' }, SERVER_KEY)).toBe(false);
        });
    });

    describe('petaStatusMidtrans (pemetaan status resmi Midtrans)', () => {
        it.each([
            ['settlement', undefined, StatusTransaksi.BERHASIL],
            ['capture', 'accept', StatusTransaksi.BERHASIL],
            ['capture', 'challenge', StatusTransaksi.MENUNGGU],
            ['capture', 'deny', StatusTransaksi.GAGAL],
            ['capture', undefined, StatusTransaksi.MENUNGGU],
            ['pending', undefined, StatusTransaksi.MENUNGGU],
            ['authorize', undefined, StatusTransaksi.MENUNGGU],
            ['deny', undefined, StatusTransaksi.GAGAL],
            ['failure', undefined, StatusTransaksi.GAGAL],
            ['cancel', undefined, StatusTransaksi.DIBATALKAN],
            ['expire', undefined, StatusTransaksi.KEDALUWARSA],
            ['refund', undefined, StatusTransaksi.DIKEMBALIKAN],
            ['partial_refund', undefined, StatusTransaksi.DIKEMBALIKAN],
            ['chargeback', undefined, StatusTransaksi.DIKEMBALIKAN],
            ['partial_chargeback', undefined, StatusTransaksi.DIKEMBALIKAN],
            ['SETTLEMENT', undefined, StatusTransaksi.BERHASIL],
        ])('%s (fraud=%s) -> %s', (status, fraud, harapan) => {
            expect(petaStatusMidtrans(status as string, fraud as string).status).toBe(harapan);
        });

        it('status tidak dikenal -> null', () => {
            expect(petaStatusMidtrans('apa-ini').status).toBeNull();
            expect(petaStatusMidtrans(undefined).status).toBeNull();
        });
    });

    describe('transisiDiizinkan (idempoten & tahan notifikasi tidak berurutan)', () => {
        const { MENUNGGU, BERHASIL, GAGAL, KEDALUWARSA, DIBATALKAN, DIKEMBALIKAN } = StatusTransaksi;
        it.each([
            [MENUNGGU, BERHASIL, true], [MENUNGGU, GAGAL, true], [MENUNGGU, KEDALUWARSA, true], [MENUNGGU, DIBATALKAN, true],
            [BERHASIL, MENUNGGU, false], [BERHASIL, KEDALUWARSA, false], [BERHASIL, GAGAL, false], [BERHASIL, DIKEMBALIKAN, true],
            [GAGAL, BERHASIL, true], [GAGAL, KEDALUWARSA, false], [KEDALUWARSA, BERHASIL, true], [DIBATALKAN, BERHASIL, true],
            [DIKEMBALIKAN, BERHASIL, false], [BERHASIL, BERHASIL, false], [MENUNGGU, MENUNGGU, false],
        ])('%s -> %s = %s', (dari, ke, harapan) => {
            expect(transisiDiizinkan(dari, ke)).toBe(harapan);
        });
    });

    describe('parser', () => {
        it('parseGrossAmount', () => {
            expect(parseGrossAmount('35000.00')).toBe(35000);
            expect(parseGrossAmount(35000)).toBe(35000);
            expect(parseGrossAmount('abc')).toBeNull();
            expect(parseGrossAmount('')).toBeNull();
            expect(parseGrossAmount(undefined)).toBeNull();
        });
        it('parseWaktuMidtrans menganggap WIB (UTC+7)', () => {
            expect(parseWaktuMidtrans('2026-10-13 10:15:30')?.toISOString()).toBe('2026-10-13T03:15:30.000Z');
            expect(parseWaktuMidtrans('bukan tanggal')).toBeNull();
            expect(parseWaktuMidtrans(undefined)).toBeNull();
        });
    });
});
