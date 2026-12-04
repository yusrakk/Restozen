import { BadRequestException, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { PesananService } from './pesanan.service';

/** Perilaku tambahan PesananService (meja opsional, realtime, error not-found). Spec lama tidak diubah. */
describe('PesananService (integrasi meja & realtime)', () => {
    let prisma: any;
    let realtime: any;
    let service: PesananService;

    beforeEach(() => {
        prisma = {
            pesanan: { create: jest.fn(), update: jest.fn() },
            produk: { findUnique: jest.fn().mockResolvedValue({ id: 'p1', harga: 10000 }) },
            meja: { findUnique: jest.fn() },
        };
        realtime = { emitPesananBaru: jest.fn(), emitPesananDiperbarui: jest.fn() };
        service = new PesananService(prisma, realtime);
    });

    const dto = (extra: any = {}) => ({ waiterId: 1, kokiId: 2, items: [{ productId: 'p1', quantity: 2 }], ...extra }) as any;

    it('pesanan Waiter tanpa meja tetap seperti semula (tidak menyentuh tabel meja)', async () => {
        prisma.pesanan.create.mockResolvedValue({ id: 'o1' });
        await service.create(dto());
        expect(prisma.meja.findUnique).not.toHaveBeenCalled();
        expect(prisma.pesanan.create.mock.calls[0][0].data).not.toHaveProperty('mejaId');
        expect(realtime.emitPesananBaru).toHaveBeenCalledWith({ id: 'o1' });
    });

    it('menyimpan mejaId dan salinan nomor meja bila meja aktif', async () => {
        prisma.meja.findUnique.mockResolvedValue({ id: 'm1', nomor: '7', aktif: true });
        prisma.pesanan.create.mockResolvedValue({ id: 'o1' });
        await service.create(dto({ mejaId: 'm1' }));
        expect(prisma.pesanan.create.mock.calls[0][0].data).toMatchObject({ mejaId: 'm1', mejaNomor: '7', totalHarga: 20000 });
    });

    it.each([[null], [{ id: 'm1', nomor: '7', aktif: false }]])('meja tidak ada/nonaktif -> BadRequest (bukan 500)', async (meja) => {
        prisma.meja.findUnique.mockResolvedValue(meja);
        await expect(service.create(dto({ mejaId: 'm1' }))).rejects.toBeInstanceOf(BadRequestException);
        expect(prisma.pesanan.create).not.toHaveBeenCalled();
    });

    it('update memancarkan event ke tampilan pelanggan', async () => {
        prisma.pesanan.update.mockResolvedValue({ id: 'o1', status: 'SELESAI', pelangganId: 'p1' });
        await service.update('o1', { status: 'SELESAI' } as any);
        expect(realtime.emitPesananDiperbarui).toHaveBeenCalledWith({ id: 'o1', status: 'SELESAI', pelangganId: 'p1' });
    });

    it('update pesanan yang tidak ada (P2025) -> NotFound; error lain tetap 500', async () => {
        prisma.pesanan.update.mockRejectedValueOnce({ code: 'P2025' });
        await expect(service.update('x', { status: 'SELESAI' } as any)).rejects.toBeInstanceOf(NotFoundException);
        prisma.pesanan.update.mockRejectedValueOnce(new Error('db down'));
        await expect(service.update('x', { status: 'SELESAI' } as any)).rejects.toBeInstanceOf(InternalServerErrorException);
    });
});
