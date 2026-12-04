import { ConflictException, NotFoundException } from '@nestjs/common';
import { buatTokenQr, MejaService } from './meja.service';

describe('MejaService', () => {
    let prisma: any;
    let service: MejaService;
    const config = { get: jest.fn((k: string) => (k === 'CUSTOMER_APP_URL' ? 'https://resto.test/' : undefined)) };

    const baris = (o: any = {}) => ({ id: 'm1', nomor: '1', nama: null, kapasitas: 4, aktif: true, qrToken: 'tok123', _count: { pesanan: 0 }, ...o });

    beforeEach(() => {
        prisma = {
            meja: { create: jest.fn(), findMany: jest.fn(), findUnique: jest.fn(), update: jest.fn(), delete: jest.fn() },
            pesanan: { count: jest.fn() },
        };
        service = new MejaService(prisma, config as any);
    });

    it('buatTokenQr: 22 karakter base64url, acak, unik', () => {
        const set = new Set(Array.from({ length: 200 }, () => buatTokenQr()));
        expect(set.size).toBe(200);
        set.forEach((t) => expect(t).toMatch(/^[A-Za-z0-9_-]{22}$/));
    });

    it('urlMenu memakai CUSTOMER_APP_URL tanpa garis miring ganda', () => {
        expect(service.urlMenu('abc')).toBe('https://resto.test/menu/abc');
    });

    describe('create', () => {
        it('membuat meja dengan token QR acak dan default kapasitas 4 / aktif', async () => {
            prisma.meja.create.mockImplementation(async ({ data }: any) => baris({ ...data }));
            const res = await service.create({ nomor: '5' });
            const data = prisma.meja.create.mock.calls[0][0].data;
            expect(data).toMatchObject({ nomor: '5', kapasitas: 4, aktif: true, nama: null });
            expect(data.qrToken).toMatch(/^[A-Za-z0-9_-]{22}$/);
            expect(res.urlMenu).toBe(`https://resto.test/menu/${data.qrToken}`);
            expect(res).toMatchObject({ terisi: false, pesananAktif: 0 });
        });

        it('nomor ganda -> ConflictException', async () => {
            prisma.meja.create.mockRejectedValue({ code: 'P2002' });
            await expect(service.create({ nomor: '1' })).rejects.toBeInstanceOf(ConflictException);
        });
    });

    it('findAll mengurutkan nomor secara natural dan menandai meja terisi', async () => {
        prisma.meja.findMany.mockResolvedValue([
            baris({ id: 'a', nomor: '10' }),
            baris({ id: 'b', nomor: '2', _count: { pesanan: 2 } }),
            baris({ id: 'c', nomor: '1' }),
        ]);
        const hasil = await service.findAll();
        expect(hasil.map((m) => m.nomor)).toEqual(['1', '2', '10']);
        expect(hasil.find((m) => m.nomor === '2')).toMatchObject({ terisi: true, pesananAktif: 2 });
    });

    it('findOne: tidak ada -> NotFoundException', async () => {
        prisma.meja.findUnique.mockResolvedValue(null);
        await expect(service.findOne('x')).rejects.toBeInstanceOf(NotFoundException);
    });

    describe('update', () => {
        it('menonaktifkan meja yang masih punya pesanan aktif ditolak', async () => {
            prisma.meja.findUnique.mockResolvedValue(baris({ _count: { pesanan: 2 } }));
            await expect(service.update('m1', { aktif: false })).rejects.toThrow(/pesanan aktif/);
            expect(prisma.meja.update).not.toHaveBeenCalled();
        });

        it('menonaktifkan meja kosong berhasil; nomor ganda -> Conflict', async () => {
            prisma.meja.findUnique.mockResolvedValue(baris());
            prisma.meja.update.mockResolvedValue(baris({ aktif: false }));
            await expect(service.update('m1', { aktif: false })).resolves.toMatchObject({ aktif: false });
            prisma.meja.update.mockRejectedValue({ code: 'P2002' });
            await expect(service.update('m1', { nomor: '2' })).rejects.toBeInstanceOf(ConflictException);
        });

        it('hanya mengirim field yang diubah (tidak menyentuh qrToken)', async () => {
            prisma.meja.findUnique.mockResolvedValue(baris());
            prisma.meja.update.mockResolvedValue(baris({ nama: 'VIP' }));
            await service.update('m1', { nama: 'VIP' });
            expect(prisma.meja.update.mock.calls[0][0].data).toEqual({ nama: 'VIP' });
        });
    });

    describe('remove', () => {
        it('ditolak bila punya riwayat pesanan; menyarankan menonaktifkan', async () => {
            prisma.meja.findUnique.mockResolvedValue(baris());
            prisma.pesanan.count.mockResolvedValue(3);
            await expect(service.remove('m1')).rejects.toThrow(/Nonaktifkan/);
            expect(prisma.meja.delete).not.toHaveBeenCalled();
        });

        it('berhasil bila belum pernah dipakai', async () => {
            prisma.meja.findUnique.mockResolvedValue(baris());
            prisma.pesanan.count.mockResolvedValue(0);
            prisma.meja.delete.mockResolvedValue({});
            await expect(service.remove('m1')).resolves.toEqual({ id: 'm1', dihapus: true });
        });
    });

    it('regenerasiQr membuat token baru yang berbeda dan mencatat waktunya', async () => {
        prisma.meja.findUnique.mockResolvedValue(baris());
        prisma.meja.update.mockImplementation(async ({ data }: any) => baris({ ...data }));
        const res = await service.regenerasiQr('m1');
        const data = prisma.meja.update.mock.calls[0][0].data;
        expect(data.qrToken).not.toBe('tok123');
        expect(data.qrDiregenerasiPada).toBeInstanceOf(Date);
        expect(res.qrToken).toBe(data.qrToken);
    });
});
