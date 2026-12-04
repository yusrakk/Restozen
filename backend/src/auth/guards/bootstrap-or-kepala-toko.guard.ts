import { ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Jabatan } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtAuthGuard } from './jwt-auth.guard';

/**
 * Untuk POST /auth/register.
 *  - Bila belum ada satu pun karyawan (instalasi baru), pendaftaran dibuka agar akun Kepala Toko
 *    pertama dapat dibuat (bootstrap).
 *  - Selain itu hanya Kepala Toko (JWT valid) yang boleh mendaftarkan karyawan baru.
 * Tanpa ini, siapa pun (termasuk pelanggan) dapat mendaftarkan diri sebagai KEPALA_TOKO.
 */
@Injectable()
export class BootstrapOrKepalaTokoGuard extends JwtAuthGuard {
    constructor(private readonly prisma: PrismaService) {
        super();
    }

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const total = await this.prisma.karyawan.count();
        if (total === 0) return true;

        await super.canActivate(context);
        const { user } = context.switchToHttp().getRequest();
        if (user?.role !== Jabatan.KEPALA_TOKO) {
            throw new ForbiddenException('Hanya Kepala Toko yang dapat mendaftarkan karyawan baru');
        }
        return true;
    }
}
