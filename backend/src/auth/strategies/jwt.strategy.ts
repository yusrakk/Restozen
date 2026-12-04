import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { KaryawanService } from '../../karyawan/karyawan.service';
import { PrismaService } from '../../prisma/prisma.service';
import { ROLE_PELANGGAN } from '../auth.types';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
    constructor(
        private readonly configService: ConfigService,
        private readonly karyawanService: KaryawanService,
        private readonly prisma: PrismaService,
    ) {
        super({
            jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
            ignoreExpiration: false,
            secretOrKey: configService.get<string>('JWT_SECRET'), // Ambil secret key dari environment
        });
    }

    async validate(payload: any) {
        // Token sesi pelanggan (tamu): sub = id Pelanggan (uuid), role = PELANGGAN
        if (payload?.role === ROLE_PELANGGAN) {
            const pelanggan = await this.prisma.pelanggan.findUnique({ where: { id: String(payload.sub) } });
            if (!pelanggan) {
                throw new UnauthorizedException('Sesi pelanggan tidak valid');
            }
            return {
                id: pelanggan.id,
                nama: pelanggan.nama,
                role: ROLE_PELANGGAN,
                jabatan: ROLE_PELANGGAN,
            };
        }

        // Cari user berdasarkan ID dari payload JWT
        const user = await this.karyawanService.findOne(payload.sub); // Menggunakan findOne
        if (!user) {
            throw new UnauthorizedException('User not found');
        }

        // Kembalikan data user tanpa password
        const { password, ...result } = user;
        // `req.user` berisi data karyawan (termasuk `jabatan`) + `role` agar RolesGuard bekerja
        return { ...result, role: result.jabatan };
    }
}
