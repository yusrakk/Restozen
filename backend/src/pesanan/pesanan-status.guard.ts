import {
    CanActivate,
    ExecutionContext,
    ForbiddenException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { Jabatan } from '@prisma/client';
import { PesananService } from './pesanan.service';
import { validasiTransisiStatus } from './status-transisi';

/** Siapa yang boleh menetapkan status tertentu pada PATCH /pesanan/:id. */
const IZIN_STATUS: Record<string, Jabatan[]> = {
    SELESAI: [Jabatan.KOKI, Jabatan.KEPALA_TOKO],
    // DIBAYAR: Kasir (pembayaran), Waiter (menandai pesanan lunas sudah diantar), Kepala Toko
    DIBAYAR: [Jabatan.KASIR, Jabatan.WAITER, Jabatan.KEPALA_TOKO],
    DIBUAT: [Jabatan.KEPALA_TOKO],
};

/**
 * Guard perubahan status pesanan (dipasang SETELAH JwtAuthGuard & RolesGuard):
 *  1) otorisasi per-status: hanya role yang berhak yang boleh menetapkan status tertentu;
 *  2) aturan transisi: tidak boleh mundur; DIBAYAR butuh SELESAI + pembayaran terkonfirmasi.
 */
@Injectable()
export class PesananStatusGuard implements CanActivate {
    constructor(private readonly pesananService: PesananService) { }

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const req = context.switchToHttp().getRequest();
        const status = req.body?.status;
        if (status === undefined) return true;

        const izin = IZIN_STATUS[String(status)];
        if (!izin) return true; // nilai tak dikenal -> biarkan validasi DTO menghasilkan 400
        if (!izin.includes(req.user?.role)) {
            throw new ForbiddenException(`Role Anda tidak berhak mengubah status pesanan menjadi ${status}`);
        }

        // findOne() sudah menyertakan relasi Pembayaran
        const current = await this.pesananService.findOne(String(req.params?.id));
        if (!current) {
            throw new NotFoundException(`Pesanan dengan ID ${req.params?.id} tidak ditemukan`);
        }
        validasiTransisiStatus(current, String(status));
        return true;
    }
}
