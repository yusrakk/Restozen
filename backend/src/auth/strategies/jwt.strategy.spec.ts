import { UnauthorizedException } from '@nestjs/common';
import { JwtStrategy } from './jwt.strategy';

describe('JwtStrategy.validate', () => {
    const config = { get: () => 'rahasia-uji' } as any;
    const buat = (karyawan: any, pelanggan: any) => {
        const karyawanService = { findOne: jest.fn().mockResolvedValue(karyawan) };
        const prisma = { pelanggan: { findUnique: jest.fn().mockResolvedValue(pelanggan) } };
        return { strategy: new JwtStrategy(config, karyawanService as any, prisma as any), karyawanService, prisma };
    };

    it('karyawan: mengembalikan data tanpa password dan menambahkan role = jabatan', async () => {
        const { strategy, karyawanService } = buat({ id: 3, nama: 'Koki', jabatan: 'KOKI', password: 'hash' }, null);
        const user = await strategy.validate({ sub: 3, role: 'KOKI' });
        expect(karyawanService.findOne).toHaveBeenCalledWith(3);
        expect(user).toEqual({ id: 3, nama: 'Koki', jabatan: 'KOKI', role: 'KOKI' });
        expect(user).not.toHaveProperty('password');
    });

    it('karyawan tidak ditemukan -> Unauthorized', async () => {
        const { strategy } = buat(null, null);
        await expect(strategy.validate({ sub: 99, role: 'KASIR' })).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('pelanggan: role PELANGGAN dimuat dari tabel pelanggan (bukan karyawan)', async () => {
        const { strategy, karyawanService, prisma } = buat(null, { id: 'p-1', nama: 'Budi' });
        const user = await strategy.validate({ sub: 'p-1', role: 'PELANGGAN' });
        expect(prisma.pelanggan.findUnique).toHaveBeenCalledWith({ where: { id: 'p-1' } });
        expect(karyawanService.findOne).not.toHaveBeenCalled();
        expect(user).toEqual({ id: 'p-1', nama: 'Budi', role: 'PELANGGAN', jabatan: 'PELANGGAN' });
    });

    it('sesi pelanggan yang tidak ada di database -> Unauthorized', async () => {
        const { strategy } = buat(null, null);
        await expect(strategy.validate({ sub: 'hantu', role: 'PELANGGAN' })).rejects.toBeInstanceOf(UnauthorizedException);
    });
});
