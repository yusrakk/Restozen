import { createHash, timingSafeEqual } from 'crypto';
import { StatusTransaksi } from '@prisma/client';

/** Bentuk data status/notifikasi Midtrans yang dipakai backend (field lain diabaikan). */
export interface MidtransStatusData {
    order_id: string;
    status_code?: string;
    gross_amount: string | number;
    transaction_status: string;
    fraud_status?: string;
    transaction_id?: string;
    payment_type?: string;
    transaction_time?: string;
    settlement_time?: string;
    signature_key?: string;
    [key: string]: unknown;
}

/** SHA512(order_id + status_code + gross_amount + ServerKey) — sesuai dokumentasi resmi Midtrans. */
export function hitungSignature(
    orderId: string,
    statusCode: string,
    grossAmount: string,
    serverKey: string,
): string {
    return createHash('sha512').update(`${orderId}${statusCode}${grossAmount}${serverKey}`).digest('hex');
}

/** Memvalidasi signature_key notifikasi. `gross_amount` dipakai persis seperti string yang diterima. */
export function signatureValid(data: Partial<MidtransStatusData>, serverKey: string): boolean {
    if (!serverKey || !data?.signature_key) return false;
    if (data.order_id === undefined || data.status_code === undefined || data.gross_amount === undefined) {
        return false;
    }
    const expected = hitungSignature(
        String(data.order_id),
        String(data.status_code),
        String(data.gross_amount),
        serverKey,
    );
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(String(data.signature_key), 'utf8');
    return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Pemetaan status resmi Midtrans -> StatusTransaksi RestoZen.
 *  capture+accept / settlement => BERHASIL
 *  capture+challenge, pending, authorize => MENUNGGU
 *  deny, failure, capture+deny => GAGAL
 *  cancel => DIBATALKAN, expire => KEDALUWARSA
 *  refund, partial_refund, chargeback, partial_chargeback => DIKEMBALIKAN
 */
export function petaStatusMidtrans(
    transactionStatus: string | undefined,
    fraudStatus?: string,
): { status: StatusTransaksi | null; catatan?: string } {
    switch ((transactionStatus ?? '').toLowerCase()) {
        case 'capture':
            if (fraudStatus === 'accept') return { status: StatusTransaksi.BERHASIL };
            if (fraudStatus === 'deny') return { status: StatusTransaksi.GAGAL, catatan: 'Ditolak deteksi fraud' };
            return { status: StatusTransaksi.MENUNGGU, catatan: 'Menunggu review fraud (challenge)' };
        case 'settlement':
            return { status: StatusTransaksi.BERHASIL };
        case 'pending':
        case 'authorize':
            return { status: StatusTransaksi.MENUNGGU };
        case 'deny':
        case 'failure':
            return { status: StatusTransaksi.GAGAL };
        case 'cancel':
            return { status: StatusTransaksi.DIBATALKAN };
        case 'expire':
            return { status: StatusTransaksi.KEDALUWARSA };
        case 'refund':
        case 'partial_refund':
        case 'chargeback':
        case 'partial_chargeback':
            return { status: StatusTransaksi.DIKEMBALIKAN };
        default:
            return { status: null };
    }
}

/** Mengurai gross_amount Midtrans ("35000.00") menjadi angka; null bila tidak valid. */
export function parseGrossAmount(value: unknown): number | null {
    if (value === undefined || value === null || value === '') return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
}

/** Midtrans mengirim waktu tanpa zona ("2026-10-13 10:15:30") dalam WIB (UTC+7). */
export function parseWaktuMidtrans(value: unknown): Date | null {
    if (typeof value !== 'string' || !value) return null;
    const d = new Date(`${value.trim().replace(' ', 'T')}+07:00`);
    return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Transisi yang diizinkan (membuat pemrosesan idempoten & tahan notifikasi tidak berurutan):
 *  - MENUNGGU -> semua status lain
 *  - BERHASIL -> hanya DIKEMBALIKAN (refund/chargeback)
 *  - GAGAL / KEDALUWARSA / DIBATALKAN -> hanya BERHASIL (Midtrans adalah sumber kebenaran)
 *  - DIKEMBALIKAN -> final
 */
export function transisiDiizinkan(dari: StatusTransaksi, ke: StatusTransaksi): boolean {
    if (dari === ke) return false;
    switch (dari) {
        case StatusTransaksi.MENUNGGU:
            return true;
        case StatusTransaksi.BERHASIL:
            return ke === StatusTransaksi.DIKEMBALIKAN;
        case StatusTransaksi.GAGAL:
        case StatusTransaksi.KEDALUWARSA:
        case StatusTransaksi.DIBATALKAN:
            return ke === StatusTransaksi.BERHASIL;
        default:
            return false;
    }
}
