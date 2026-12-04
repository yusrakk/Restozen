import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Jabatan } from '@prisma/client';

/** Kolom yang hanya boleh diubah Kepala Toko pada data karyawan. */
const KOLOM_KHUSUS_KEPALA_TOKO = ['jabatan', 'aktif'];

/**
 * Untuk /karyawan/:id — Kepala Toko boleh mengakses semua karyawan; role lain hanya boleh
 * mengakses/mengubah profilnya sendiri dan tidak boleh mengubah `jabatan` atau `aktif`
 * (mencegah eskalasi hak akses). Pasang SETELAH JwtAuthGuard.
 */
@Injectable()
export class SelfOrKepalaTokoGuard implements CanActivate {
    canActivate(context: ExecutionContext): boolean {
        const req = context.switchToHttp().getRequest();
        const user = req.user;
        if (!user) throw new ForbiddenException('Akses ditolak');
        if (user.role === Jabatan.KEPALA_TOKO) return true;

        if (String(user.id) !== String(req.params?.id)) {
            throw new ForbiddenException('Anda hanya boleh mengakses data profil Anda sendiri');
        }
        const body = req.body ?? {};
        if (KOLOM_KHUSUS_KEPALA_TOKO.some((k) => k in body)) {
            throw new ForbiddenException('Hanya Kepala Toko yang dapat mengubah jabatan atau status aktif');
        }
        return true;
    }
}
