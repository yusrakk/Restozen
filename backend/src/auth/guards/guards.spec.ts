import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Jabatan } from '@prisma/client';
import { RolesGuard } from './roles.guard';
import { SelfOrKepalaTokoGuard } from './self-or-roles.guard';
import { BootstrapOrKepalaTokoGuard } from './bootstrap-or-kepala-toko.guard';
import { PesananStatusGuard } from '../../pesanan/pesanan-status.guard';
import { AuthGuard } from '@nestjs/passport';

const ctx = (req: any, handler: any = () => undefined, cls: any = class { }): ExecutionContext =>
    ({
        switchToHttp: () => ({ getRequest: () => req }),
        getHandler: () => handler,
        getClass: () => cls,
    }) as unknown as ExecutionContext;

describe('RolesGuard', () => {
    const reflector = { getAllAndOverride: jest.fn() } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    beforeEach(() => jest.clearAllMocks());

    it('lolos bila endpoint tidak membatasi role', () => {
        (reflector.getAllAndOverride as jest.Mock).mockReturnValue(undefined);
        expect(guard.canActivate(ctx({ user: undefined }))).toBe(true);
    });

    it('membaca user.role (diisi JwtStrategy) dan fallback ke user.jabatan', () => {
        (reflector.getAllAndOverride as jest.Mock).mockReturnValue([Jabatan.KASIR]);
        expect(guard.canActivate(ctx({ user: { role: 'KASIR' } }))).toBe(true);
        expect(guard.canActivate(ctx({ user: { jabatan: 'KASIR' } }))).toBe(true);
    });

    it('menolak role lain, PELANGGAN pada endpoint internal, dan request tanpa user', () => {
        (reflector.getAllAndOverride as jest.Mock).mockReturnValue([Jabatan.KASIR, Jabatan.KEPALA_TOKO]);
        expect(() => guard.canActivate(ctx({ user: { role: 'WAITER' } }))).toThrow(ForbiddenException);
        expect(() => guard.canActivate(ctx({ user: { role: 'PELANGGAN' } }))).toThrow(ForbiddenException);
        expect(() => guard.canActivate(ctx({}))).toThrow(ForbiddenException);
    });

    it('mengizinkan PELANGGAN hanya pada endpoint yang menyebutnya', () => {
        (reflector.getAllAndOverride as jest.Mock).mockReturnValue(['PELANGGAN']);
        expect(guard.canActivate(ctx({ user: { role: 'PELANGGAN' } }))).toBe(true);
        expect(() => guard.canActivate(ctx({ user: { role: 'KASIR' } }))).toThrow(ForbiddenException);
    });
});

describe('SelfOrKepalaTokoGuard', () => {
    const guard = new SelfOrKepalaTokoGuard();
    it('Kepala Toko boleh mengakses/mengubah siapa pun, termasuk jabatan', () => {
        expect(guard.canActivate(ctx({ user: { id: 1, role: 'KEPALA_TOKO' }, params: { id: '9' }, body: { jabatan: 'KASIR' } }))).toBe(true);
    });
    it('staf lain hanya boleh profil sendiri', () => {
        expect(guard.canActivate(ctx({ user: { id: 4, role: 'WAITER' }, params: { id: '4' }, body: { nama: 'Baru' } }))).toBe(true);
        expect(() => guard.canActivate(ctx({ user: { id: 4, role: 'WAITER' }, params: { id: '5' }, body: {} }))).toThrow(ForbiddenException);
    });
    it('staf tidak boleh mengubah jabatan/aktif sendiri (anti eskalasi hak akses)', () => {
        expect(() => guard.canActivate(ctx({ user: { id: 4, role: 'WAITER' }, params: { id: '4' }, body: { jabatan: 'KEPALA_TOKO' } }))).toThrow(ForbiddenException);
        expect(() => guard.canActivate(ctx({ user: { id: 4, role: 'KOKI' }, params: { id: '4' }, body: { aktif: false } }))).toThrow(ForbiddenException);
    });
    it('menolak bila tidak ada user', () => {
        expect(() => guard.canActivate(ctx({ params: { id: '1' } }))).toThrow(ForbiddenException);
    });
});

describe('BootstrapOrKepalaTokoGuard', () => {
    const buat = (total: number) => {
        const prisma = { karyawan: { count: jest.fn().mockResolvedValue(total) } };
        return { guard: new BootstrapOrKepalaTokoGuard(prisma as any), prisma };
    };

    it('instalasi baru (0 karyawan): pendaftaran akun pertama dibuka', async () => {
        const { guard } = buat(0);
        await expect(guard.canActivate(ctx({}))).resolves.toBe(true);
    });

    it('sudah ada karyawan: hanya Kepala Toko yang lolos', async () => {
        const { guard } = buat(3);
        const spy = jest.spyOn(AuthGuard('jwt').prototype, 'canActivate').mockResolvedValue(true as any);
        await expect(guard.canActivate(ctx({ user: { role: 'KEPALA_TOKO' } }))).resolves.toBe(true);
        await expect(guard.canActivate(ctx({ user: { role: 'WAITER' } }))).rejects.toThrow(ForbiddenException);
        await expect(guard.canActivate(ctx({ user: { role: 'PELANGGAN' } }))).rejects.toThrow(ForbiddenException);
        spy.mockRestore();
    });
});

describe('PesananStatusGuard', () => {
    const buat = (current: any) => {
        const service = { findOne: jest.fn().mockResolvedValue(current) };
        return { guard: new PesananStatusGuard(service as any), service };
    };
    const req = (role: string, status: any, id = 'o1') => ({ user: { role }, body: status === undefined ? {} : { status }, params: { id } });

    it('tanpa status pada body -> lolos tanpa membaca database', async () => {
        const { guard, service } = buat(null);
        await expect(guard.canActivate(ctx(req('KOKI', undefined)))).resolves.toBe(true);
        expect(service.findOne).not.toHaveBeenCalled();
    });

    it('otorisasi per-status', async () => {
        const { guard } = buat({ status: 'DIBUAT', Pembayaran: [] });
        await expect(guard.canActivate(ctx(req('KASIR', 'SELESAI')))).rejects.toThrow(ForbiddenException);
        await expect(guard.canActivate(ctx(req('WAITER', 'SELESAI')))).rejects.toThrow(ForbiddenException);
        await expect(guard.canActivate(ctx(req('KOKI', 'DIBAYAR')))).rejects.toThrow(ForbiddenException);
        await expect(guard.canActivate(ctx(req('PELANGGAN', 'DIBAYAR')))).rejects.toThrow(ForbiddenException);
        await expect(guard.canActivate(ctx(req('KOKI', 'SELESAI')))).resolves.toBe(true);
    });

    it('Kasir/Waiter dapat menandai DIBAYAR hanya bila pesanan SELESAI dan sudah ada pembayaran', async () => {
        await expect(buat({ status: 'SELESAI', Pembayaran: [{}] }).guard.canActivate(ctx(req('WAITER', 'DIBAYAR')))).resolves.toBe(true);
        await expect(buat({ status: 'SELESAI', Pembayaran: [] }).guard.canActivate(ctx(req('WAITER', 'DIBAYAR')))).rejects.toThrow(/pembayaran/);
        await expect(buat({ status: 'DIBUAT', Pembayaran: [{}] }).guard.canActivate(ctx(req('KASIR', 'DIBAYAR')))).rejects.toThrow(/belum selesai/);
    });

    it('pesanan tidak ada -> 404; nilai status tak dikenal dibiarkan ke validasi DTO', async () => {
        await expect(buat(null).guard.canActivate(ctx(req('KOKI', 'SELESAI')))).rejects.toThrow(/tidak ditemukan/);
        await expect(buat(null).guard.canActivate(ctx(req('KOKI', 'ASAL')))).resolves.toBe(true);
    });
});
