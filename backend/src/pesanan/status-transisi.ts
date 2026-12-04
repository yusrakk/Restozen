import { BadRequestException } from '@nestjs/common';

/** Urutan alur pesanan: DIBUAT -> SELESAI (dimasak Koki) -> DIBAYAR (selesai dimasak & lunas). */
const URUTAN_STATUS: Record<string, number> = { DIBUAT: 0, SELESAI: 1, DIBAYAR: 2 };

/**
 * Aturan perubahan status (menjaga alur dapur, antrean Kasir, dan laporan tetap konsisten):
 *  - tidak boleh mundur (DIBAYAR -> SELESAI, SELESAI -> DIBUAT, ...);
 *  - DIBAYAR hanya untuk pesanan yang sudah SELESAI dimasak dan sudah punya pembayaran terkonfirmasi.
 * Mengirim status yang sama dengan status saat ini tetap diterima (idempoten) — alur lama Kasir
 * mengirim DIBAYAR dua kali (POST /pembayaran lalu PATCH /pesanan/:id).
 */
export function validasiTransisiStatus(
    current: { status: string; Pembayaran?: unknown[] | null },
    target: string,
): void {
    if (target === current.status) return;
    if (URUTAN_STATUS[target] < URUTAN_STATUS[current.status]) {
        throw new BadRequestException(`Status pesanan tidak boleh mundur dari ${current.status} ke ${target}`);
    }
    if (target === 'DIBAYAR') {
        if (current.status !== 'SELESAI') {
            throw new BadRequestException('Pesanan belum selesai dimasak, belum dapat ditandai DIBAYAR');
        }
        if (!current.Pembayaran || current.Pembayaran.length === 0) {
            throw new BadRequestException(
                'Pesanan belum memiliki pembayaran terkonfirmasi, tidak dapat ditandai DIBAYAR',
            );
        }
    }
}
