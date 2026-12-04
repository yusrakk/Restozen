import { ExecutionContext, HttpException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { of, lastValueFrom } from 'rxjs';
import { hapusPassword, OmitPasswordInterceptor } from './omit-password.interceptor';
import { RateLimitGuard } from './rate-limit.guard';

describe('hapusPassword / OmitPasswordInterceptor', () => {
    it('menghapus password di semua level (array, objek bersarang) dan menjaga tipe Date', () => {
        const tanggal = new Date('2026-01-01T00:00:00Z');
        const hasil = hapusPassword([{ id: 1, password: 'hash', waiter: { id: 2, password: 'hash2', nama: 'W' }, dibuat: tanggal }]);
        expect(hasil).toEqual([{ id: 1, waiter: { id: 2, nama: 'W' }, dibuat: tanggal }]);
        expect(hasil[0].dibuat).toBeInstanceOf(Date);
    });

    it('nilai primitif/null tidak berubah', () => {
        expect(hapusPassword(null)).toBeNull();
        expect(hapusPassword('x')).toBe('x');
        expect(hapusPassword(5)).toBe(5);
    });

    it('interceptor menerapkan penghapusan pada response', async () => {
        const interceptor = new OmitPasswordInterceptor();
        const out = await lastValueFrom(interceptor.intercept({} as ExecutionContext, { handle: () => of({ id: 1, password: 'x' }) }) as any);
        expect(out).toEqual({ id: 1 });
    });
});

describe('RateLimitGuard', () => {
    const handler = function buatPesanan() { };
    class Kontroler { }
    const ctx = (req: any): ExecutionContext =>
        ({ switchToHttp: () => ({ getRequest: () => req }), getHandler: () => handler, getClass: () => Kontroler }) as any;
    const buat = (opsi: any) => new RateLimitGuard({ get: () => opsi } as unknown as Reflector);

    it('tanpa metadata -> tidak membatasi', () => {
        const guard = buat(undefined);
        for (let i = 0; i < 100; i++) expect(guard.canActivate(ctx({ ip: '1.1.1.1' }))).toBe(true);
    });

    it('membatasi per user dan mengembalikan 429 setelah melewati batas', () => {
        const guard = buat({ limit: 3, windowMs: 60000, by: 'user' });
        for (let i = 0; i < 3; i++) expect(guard.canActivate(ctx({ user: { id: 'u1' } }))).toBe(true);
        try {
            guard.canActivate(ctx({ user: { id: 'u1' } }));
            fail('seharusnya 429');
        } catch (e) {
            expect((e as HttpException).getStatus()).toBe(429);
        }
        // pelanggan lain (mis. berbagi IP WiFi yang sama) tidak terdampak
        expect(guard.canActivate(ctx({ user: { id: 'u2' }, ip: '1.1.1.1' }))).toBe(true);
    });

    it('membatasi per token meja', () => {
        const guard = buat({ limit: 1, windowMs: 60000, by: 'meja' });
        expect(guard.canActivate(ctx({ body: { tokenMeja: 'A' } }))).toBe(true);
        expect(() => guard.canActivate(ctx({ body: { tokenMeja: 'A' } }))).toThrow(HttpException);
        expect(guard.canActivate(ctx({ body: { tokenMeja: 'B' } }))).toBe(true);
    });

    it('jendela waktu bergeser: permintaan lama kedaluwarsa', () => {
        jest.useFakeTimers();
        try {
            const guard = buat({ limit: 1, windowMs: 1000, by: 'ip' });
            expect(guard.canActivate(ctx({ ip: '9.9.9.9' }))).toBe(true);
            expect(() => guard.canActivate(ctx({ ip: '9.9.9.9' }))).toThrow(HttpException);
            jest.advanceTimersByTime(1500);
            expect(guard.canActivate(ctx({ ip: '9.9.9.9' }))).toBe(true);
        } finally {
            jest.useRealTimers();
        }
    });
});
