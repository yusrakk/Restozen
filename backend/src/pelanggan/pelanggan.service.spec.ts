import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PelangganService } from './pelanggan.service';

describe('PelangganService', () => {
    let prisma: any;
    let jwt: any;
    let midtrans: any;
    let realtime: any;
    let service: PelangganService;
    const config = { get: jest.fn((k: string) => (k === 'CUSTOMER_JWT_EXPIRES_IN' ? '6h' : undefined)) };
    const user = { id: 'pel-1', role: 'PELANGGAN', nama: 'Budi' } as any;
    const meja = { id: 'm1', nomor: '5', nama: null, aktif: true, qrToken: 'tok-5' };

    const pesananRow = (o: any = {}) => ({
        id: 'abcdef12-0000-0000-0000-000000000000', status: 'DIBUAT', sumber: 'QR_PELANGGAN', mejaNomor: '5', totalHarga: 58000,
        catatan: null, createdAt: new Date(), updatedAt: new Date(), pelangganId: 'pel-1',
        OrderItem: [{ productId: 'p1', quantity: 2, hargaSatuan: 25000, product: { nama: 'Nasi', gambarUrl: null } }],
        Pembayaran: [], TransaksiMidtrans: [], ...o,
    });

    beforeEach(() => {
        prisma = {
            meja: { findUnique: jest.fn().mockResolvedValue(meja) },
            pelanggan: { findUnique: jest.fn(), create: jest.fn().mockResolvedValue({ id: 'pel-1', nama: null }), update: jest.fn() },
            produk: { findMany: jest.fn(), findUnique: jest.fn() },
            pesanan: { findFirst: jest.fn(), findMany: jest.fn(), create: jest.fn() },
            $transaction: jest.fn(async (fn: any) => fn(prisma)),
        };
        jwt = { signAsync: jest.fn().mockResolvedValue('jwt-pelanggan'), verifyAsync: jest.fn() };
        midtrans = {
            konfigurasiPublik: jest.fn().mockReturnValue({ aktif: true, clientKey: 'CK', snapJsUrl: 'https://snap/snap.js', isProduction: false }),
            buatAtauLanjutkanTransaksi: jest.fn().mockResolvedValue({ snapToken: 'tok', redirectUrl: 'https://r', midtransOrderId: 'RZ-1', grossAmount: 58000 }),
            sinkronkanPesanan: jest.fn().mockResolvedValue(true),
        };
        realtime = { emitPesananBaru: jest.fn() };
        service = new PelangganService(prisma, jwt, config as any, midtrans, realtime);
    });

    describe('mulaiSesi', () => {
        it('QR valid: membuat identitas tamu dan token JWT ber-role PELANGGAN', async () => {
            const res = await service.mulaiSesi({ tokenMeja: 'tok-5' });
            expect(prisma.meja.findUnique).toHaveBeenCalledWith({ where: { qrToken: 'tok-5' } });
            expect(jwt.signAsync).toHaveBeenCalledWith({ sub: 'pel-1', role: 'PELANGGAN' }, { expiresIn: '6h' });
            expect(res).toMatchObject({ access_token: 'jwt-pelanggan', meja: { id: 'm1', nomor: '5' }, pelanggan: { id: 'pel-1' } });
        });

        it('QR tidak dikenal -> 404; meja nonaktif -> 403', async () => {
            prisma.meja.findUnique.mockResolvedValueOnce(null);
            await expect(service.mulaiSesi({ tokenMeja: 'x' })).rejects.toBeInstanceOf(NotFoundException);
            prisma.meja.findUnique.mockResolvedValueOnce({ ...meja, aktif: false });
            await expect(service.mulaiSesi({ tokenMeja: 'tok-5' })).rejects.toBeInstanceOf(ForbiddenException);
            expect(prisma.pelanggan.create).not.toHaveBeenCalled();
        });

        it('token pelanggan yang valid dipakai ulang (identitas & riwayat tetap), token staf tidak', async () => {
            jwt.verifyAsync.mockResolvedValueOnce({ sub: 'pel-9', role: 'PELANGGAN' });
            prisma.pelanggan.findUnique.mockResolvedValueOnce({ id: 'pel-9', nama: 'Lama' });
            const reuse = await service.mulaiSesi({ tokenMeja: 'tok-5' }, 'Bearer abc');
            expect(reuse.pelanggan.id).toBe('pel-9');
            expect(prisma.pelanggan.create).not.toHaveBeenCalled();

            jwt.verifyAsync.mockResolvedValueOnce({ sub: 3, role: 'KASIR' });
            const baru = await service.mulaiSesi({ tokenMeja: 'tok-5' }, 'Bearer token-staf');
            expect(baru.pelanggan.id).toBe('pel-1');
            expect(prisma.pelanggan.create).toHaveBeenCalledTimes(1);
        });

        it('token kedaluwarsa/rusak diabaikan dan sesi baru dibuat', async () => {
            jwt.verifyAsync.mockRejectedValueOnce(new Error('expired'));
            const res = await service.mulaiSesi({ tokenMeja: 'tok-5' }, 'Bearer basi');
            expect(res.pelanggan.id).toBe('pel-1');
        });
    });

    describe('buatPesanan', () => {
        const produk = [
            { id: 'p1', nama: 'Nasi', harga: 25000, tersedia: true },
            { id: 'p2', nama: 'Teh', harga: 8000, tersedia: true },
        ];
        beforeEach(() => {
            prisma.produk.findMany.mockResolvedValue(produk);
            prisma.pesanan.create.mockImplementation(async ({ data }: any) => pesananRow({ totalHarga: data.totalHarga }));
        });

        it('menghitung total dari harga DATABASE, menggabungkan item sama, dan menyimpan relasi meja/pelanggan', async () => {
            const res = await service.buatPesanan(user, {
                tokenMeja: 'tok-5',
                items: [{ productId: 'p1', quantity: 1 }, { productId: 'p1', quantity: 1 }, { productId: 'p2', quantity: 1 }],
                catatan: 'tanpa cabai',
            });
            const data = prisma.pesanan.create.mock.calls[0][0].data;
            expect(data).toMatchObject({
                sumber: 'QR_PELANGGAN', mejaId: 'm1', mejaNomor: '5', pelangganId: 'pel-1', catatan: 'tanpa cabai',
                totalHarga: 58000, kunciIdempotensi: null,
            });
            expect(data.OrderItem.create).toEqual([
                { productId: 'p1', quantity: 2, hargaSatuan: 25000 },
                { productId: 'p2', quantity: 1, hargaSatuan: 8000 },
            ]);
            expect(data).not.toHaveProperty('waiterId');
            expect(res).toMatchObject({ duplikat: false, sumber: 'QR_PELANGGAN' });
            expect(realtime.emitPesananBaru).toHaveBeenCalledTimes(1);
        });

        it('menolak menu tidak tersedia / tidak ada / jumlah gabungan > 50', async () => {
            prisma.produk.findMany.mockResolvedValueOnce([{ id: 'p1', nama: 'Nasi', harga: 1, tersedia: false }]);
            await expect(service.buatPesanan(user, { tokenMeja: 't', items: [{ productId: 'p1', quantity: 1 }] })).rejects.toThrow(/tidak tersedia/);
            prisma.produk.findMany.mockResolvedValueOnce([]);
            await expect(service.buatPesanan(user, { tokenMeja: 't', items: [{ productId: 'ngawur', quantity: 1 }] })).rejects.toBeInstanceOf(BadRequestException);
            await expect(
                service.buatPesanan(user, { tokenMeja: 't', items: [{ productId: 'p1', quantity: 30 }, { productId: 'p1', quantity: 30 }] }),
            ).rejects.toThrow(/maksimal 50/);
            expect(prisma.pesanan.create).not.toHaveBeenCalled();
        });

        it('meja tidak valid/nonaktif ditolak SEBELUM menyentuh produk', async () => {
            prisma.meja.findUnique.mockResolvedValueOnce(null);
            await expect(service.buatPesanan(user, { tokenMeja: 'x', items: [{ productId: 'p1', quantity: 1 }] })).rejects.toBeInstanceOf(NotFoundException);
            expect(prisma.produk.findMany).not.toHaveBeenCalled();
        });

        it('kunci idempotensi yang sudah dipakai mengembalikan pesanan lama tanpa membuat baru', async () => {
            prisma.pesanan.findFirst.mockResolvedValueOnce(pesananRow());
            const res = await service.buatPesanan(user, { tokenMeja: 'tok-5', items: [{ productId: 'p1', quantity: 1 }] }, 'kunci-12345');
            expect(res.duplikat).toBe(true);
            expect(prisma.pesanan.findFirst.mock.calls[0][0].where).toEqual({ pelangganId: 'pel-1', kunciIdempotensi: 'kunci-12345' });
            expect(prisma.pesanan.create).not.toHaveBeenCalled();
            expect(realtime.emitPesananBaru).not.toHaveBeenCalled();
        });

        it('balapan dua request dengan kunci sama: yang kalah (P2002) mengembalikan pesanan pemenang', async () => {
            prisma.pesanan.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(pesananRow({ id: 'pemenang' }));
            prisma.pesanan.create.mockRejectedValueOnce({ code: 'P2002' });
            const res = await service.buatPesanan(user, { tokenMeja: 'tok-5', items: [{ productId: 'p1', quantity: 1 }] }, 'kunci-12345');
            expect(res).toMatchObject({ id: 'pemenang', duplikat: true });
        });

        it('kunci idempotensi tidak valid (terlalu pendek) -> 400', async () => {
            await expect(service.buatPesanan(user, { tokenMeja: 't', items: [{ productId: 'p1', quantity: 1 }] }, 'abc')).rejects.toBeInstanceOf(BadRequestException);
        });

        it('nama pelanggan dari checkout ikut disimpan dalam transaksi yang sama', async () => {
            await service.buatPesanan(user, { tokenMeja: 'tok-5', items: [{ productId: 'p1', quantity: 1 }], namaPelanggan: 'Ani' });
            expect(prisma.pelanggan.update).toHaveBeenCalledWith({ where: { id: 'pel-1' }, data: { nama: 'Ani' } });
        });
    });

    describe('akses data pesanan (hanya milik sendiri)', () => {
        it('detailPesanan selalu memfilter pelangganId dan menjawab 404 untuk milik orang lain', async () => {
            prisma.pesanan.findFirst.mockResolvedValueOnce(null);
            await expect(service.detailPesanan(user, 'milik-orang')).rejects.toBeInstanceOf(NotFoundException);
            expect(prisma.pesanan.findFirst.mock.calls[0][0].where).toEqual({ id: 'milik-orang', pelangganId: 'pel-1' });
        });

        it('daftarPesanan hanya mengambil milik pelanggan dan tidak membocorkan data staf', async () => {
            prisma.pesanan.findMany.mockResolvedValue([pesananRow({ waiter: { nama: 'W', password: 'x' } })]);
            const hasil = await service.daftarPesanan(user);
            expect(prisma.pesanan.findMany.mock.calls[0][0].where).toEqual({ pelangganId: 'pel-1' });
            expect(JSON.stringify(hasil)).not.toMatch(/waiter|password/i);
            expect(hasil[0]).toMatchObject({ kode: 'ABCDEF12', pembayaran: { status: 'BELUM_BAYAR' }, bisaBayarOnline: true });
        });

        it('bayar & sinkron: kepemilikan dicek lebih dulu; pesanan orang lain tidak pernah sampai ke Midtrans', async () => {
            prisma.pesanan.findFirst.mockResolvedValue(null);
            await expect(service.bayar(user, 'x')).rejects.toBeInstanceOf(NotFoundException);
            await expect(service.sinkronPembayaran(user, 'x')).rejects.toBeInstanceOf(NotFoundException);
            expect(midtrans.buatAtauLanjutkanTransaksi).not.toHaveBeenCalled();
            expect(midtrans.sinkronkanPesanan).not.toHaveBeenCalled();
        });

        it('bayar memakai nama pelanggan dan hanya mengembalikan client key (bukan server key)', async () => {
            prisma.pesanan.findFirst.mockResolvedValue(pesananRow());
            const res = await service.bayar(user, 'o1');
            expect(midtrans.buatAtauLanjutkanTransaksi).toHaveBeenCalledWith('o1', 'Budi');
            expect(res).toEqual({ snapToken: 'tok', redirectUrl: 'https://r', midtransOrderId: 'RZ-1', grossAmount: 58000, clientKey: 'CK', snapJsUrl: 'https://snap/snap.js' });
        });

        it('sinkronPembayaran mengembalikan detail terbaru + penanda keberhasilan sinkron', async () => {
            prisma.pesanan.findFirst.mockResolvedValue(pesananRow());
            midtrans.sinkronkanPesanan.mockResolvedValueOnce(false);
            const res = await service.sinkronPembayaran(user, 'o1');
            expect(res.sinkron).toBe(false);
            expect(res.pembayaran.status).toBe('BELUM_BAYAR');
        });
    });
});
