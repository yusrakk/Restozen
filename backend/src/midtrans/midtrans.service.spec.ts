import { BadGatewayException, BadRequestException, ConflictException, ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { MidtransApiError } from './midtrans.client';
import { hitungSignature } from './midtrans.mapper';
import { MidtransService } from './midtrans.service';

const SERVER_KEY = 'SB-Mid-server-unit-test';

function notif(orderId: string, gross: number, status: string, extra: any = {}) {
    const status_code = '200';
    const gross_amount = gross.toFixed(2);
    return { order_id: orderId, status_code, gross_amount, transaction_status: status, payment_type: 'qris', fraud_status: 'accept',
        transaction_id: 'trx-1', transaction_time: '2026-10-13 10:00:00', signature_key: hitungSignature(orderId, status_code, gross_amount, SERVER_KEY), ...extra };
}

describe('MidtransService', () => {
    let prisma: any;
    let tx: any;
    let client: any;
    let realtime: any;
    let service: MidtransService;
    const config = { get: jest.fn((k: string) => ({ CUSTOMER_APP_URL: 'https://resto.test', MIDTRANS_VERIFY_WITH_STATUS_API: 'false' } as any)[k]) };

    const transaksi = (o: any = {}) => ({
        id: 't1', pesananId: 'o1', midtransOrderId: 'RZ-aaa-1111', grossAmount: 58000, status: 'MENUNGGU', snapToken: 'tok', paymentType: null,
        fraudStatus: null, statusMidtrans: null, midtransTransactionId: null, waktuTransaksi: null, waktuSettlement: null, createdAt: new Date(),
        pesanan: { id: 'o1', status: 'DIBUAT', sumber: 'QR_PELANGGAN', mejaNomor: '5', pelangganId: 'pel-1', Pembayaran: [] }, ...o,
    });

    beforeEach(() => {
        tx = {
            $queryRaw: jest.fn(),
            transaksiMidtrans: { findUnique: jest.fn(), update: jest.fn(), findMany: jest.fn().mockResolvedValue([]), updateMany: jest.fn() },
            pembayaran: { create: jest.fn() },
            pesanan: { update: jest.fn() },
        };
        prisma = {
            $transaction: jest.fn(async (fn: any) => fn(tx)),
            transaksiMidtrans: { findUnique: jest.fn(), findMany: jest.fn().mockResolvedValue([]), create: jest.fn(), updateMany: jest.fn() },
            pesanan: { findUnique: jest.fn() },
        };
        client = {
            isConfigured: true, clientKey: 'CK-publik', isProduction: false, snapJsUrl: 'https://app.sandbox.midtrans.com/snap/snap.js',
            verifySignature: jest.fn((d: any) => d.signature_key === hitungSignature(d.order_id, d.status_code, String(d.gross_amount), SERVER_KEY)),
            createSnapTransaction: jest.fn().mockResolvedValue({ token: 'snap-token', redirect_url: 'https://redirect' }),
            getStatus: jest.fn(), cancel: jest.fn().mockResolvedValue({}),
        };
        realtime = { emitPembayaranDiperbarui: jest.fn(), emitPesananDiperbarui: jest.fn() };
        service = new MidtransService(prisma, client, config as any, realtime);
        tx.transaksiMidtrans.findUnique.mockResolvedValue(transaksi());
    });

    describe('konfigurasiPublik', () => {
        it('hanya client key & URL snap.js; tidak ada server key', () => {
            const k = service.konfigurasiPublik();
            expect(k).toEqual({ aktif: true, clientKey: 'CK-publik', snapJsUrl: client.snapJsUrl, isProduction: false });
            expect(JSON.stringify(k)).not.toContain(SERVER_KEY);
        });
        it('tidak aktif bila kredensial belum diisi (clientKey disembunyikan)', () => {
            client.isConfigured = false;
            expect(service.konfigurasiPublik()).toMatchObject({ aktif: false, clientKey: null });
        });
    });

    describe('tanganiNotifikasi', () => {
        it('belum dikonfigurasi -> 503', async () => {
            client.isConfigured = false;
            await expect(service.tanganiNotifikasi(notif('RZ-aaa-1111', 58000, 'settlement'))).rejects.toBeInstanceOf(ServiceUnavailableException);
        });
        it('payload tidak lengkap -> 400', async () => {
            await expect(service.tanganiNotifikasi({} as any)).rejects.toBeInstanceOf(BadRequestException);
            const { signature_key, ...tanpa } = notif('RZ-1', 1000, 'settlement');
            await expect(service.tanganiNotifikasi(tanpa)).rejects.toBeInstanceOf(BadRequestException);
        });
        it('signature tidak valid -> 403 tanpa membaca database', async () => {
            await expect(service.tanganiNotifikasi({ ...notif('RZ-aaa-1111', 58000, 'settlement'), signature_key: 'palsu' })).rejects.toBeInstanceOf(ForbiddenException);
            expect(prisma.transaksiMidtrans.findUnique).not.toHaveBeenCalled();
            expect(prisma.$transaction).not.toHaveBeenCalled();
        });
        it('order_id tidak dikenal diabaikan dengan 200 (ok)', async () => {
            prisma.transaksiMidtrans.findUnique.mockResolvedValue(null);
            await expect(service.tanganiNotifikasi(notif('RZ-x', 1000, 'settlement'))).resolves.toEqual({ ok: true, diabaikan: 'order_id tidak dikenal' });
            expect(prisma.$transaction).not.toHaveBeenCalled();
        });
        it('mode verifikasi API: status dari Midtrans dipakai; bila API gagal -> 503', async () => {
            config.get.mockImplementation((k: string) => ({ CUSTOMER_APP_URL: 'https://resto.test', MIDTRANS_VERIFY_WITH_STATUS_API: 'true' } as any)[k]);
            prisma.transaksiMidtrans.findUnique.mockResolvedValue({ midtransOrderId: 'RZ-aaa-1111', id: 't1' });
            client.getStatus.mockResolvedValueOnce(notif('RZ-aaa-1111', 58000, 'settlement'));
            const res: any = await service.tanganiNotifikasi(notif('RZ-aaa-1111', 58000, 'pending'));
            expect(res).toMatchObject({ ok: true, diterapkan: true, statusTransaksi: 'BERHASIL' });
            client.getStatus.mockRejectedValueOnce(new MidtransApiError('down', 0));
            await expect(service.tanganiNotifikasi(notif('RZ-aaa-1111', 58000, 'settlement'))).rejects.toBeInstanceOf(ServiceUnavailableException);
            config.get.mockImplementation((k: string) => ({ CUSTOMER_APP_URL: 'https://resto.test', MIDTRANS_VERIFY_WITH_STATUS_API: 'false' } as any)[k]);
        });
    });

    describe('terapkanStatus', () => {
        it('settlement: membuat Pembayaran (jumlah = tagihan), tidak mengubah status dapur bila belum SELESAI, mengunci baris, memancarkan event', async () => {
            const hasil = await service.terapkanStatus('t1', notif('RZ-aaa-1111', 58000, 'settlement') as any);
            expect(tx.$queryRaw).toHaveBeenCalledTimes(1); // SELECT ... FOR UPDATE
            expect(tx.pembayaran.create).toHaveBeenCalledWith({ data: { orderId: 'o1', metode: 'MIDTRANS_QRIS', jumlah: 58000, kembalian: 0 } });
            expect(tx.pesanan.update).not.toHaveBeenCalled();
            expect(tx.transaksiMidtrans.update.mock.calls[0][0].data).toMatchObject({ status: 'BERHASIL', paymentType: 'qris', statusMidtrans: 'settlement' });
            expect(hasil).toMatchObject({ diterapkan: true, statusTransaksi: 'BERHASIL', pesananBerubah: false });
            expect(realtime.emitPembayaranDiperbarui).toHaveBeenCalledWith({ pesananId: 'o1', statusTransaksi: 'BERHASIL', pelangganId: 'pel-1' });
            expect(realtime.emitPesananDiperbarui).not.toHaveBeenCalled();
        });

        it('settlement saat pesanan sudah SELESAI -> status pesanan menjadi DIBAYAR', async () => {
            tx.transaksiMidtrans.findUnique.mockResolvedValue(transaksi({ pesanan: { ...transaksi().pesanan, status: 'SELESAI' } }));
            await service.terapkanStatus('t1', notif('RZ-aaa-1111', 58000, 'settlement') as any);
            expect(tx.pesanan.update).toHaveBeenCalledWith({ where: { id: 'o1' }, data: { status: 'DIBAYAR' } });
            expect(realtime.emitPesananDiperbarui).toHaveBeenCalledWith(expect.objectContaining({ id: 'o1', status: 'DIBAYAR', pelangganId: 'pel-1' }));
        });

        it('notifikasi duplikat (status sama) tidak menulis apa pun', async () => {
            tx.transaksiMidtrans.findUnique.mockResolvedValue(transaksi({ status: 'BERHASIL', statusMidtrans: 'settlement' }));
            const hasil = await service.terapkanStatus('t1', notif('RZ-aaa-1111', 58000, 'settlement') as any);
            expect(hasil).toMatchObject({ diterapkan: false, alasan: 'duplikat' });
            expect(tx.pembayaran.create).not.toHaveBeenCalled();
            expect(tx.transaksiMidtrans.update).not.toHaveBeenCalled();
            expect(realtime.emitPembayaranDiperbarui).not.toHaveBeenCalled();
        });

        it('pending yang datang terlambat setelah BERHASIL diabaikan', async () => {
            tx.transaksiMidtrans.findUnique.mockResolvedValue(transaksi({ status: 'BERHASIL' }));
            const hasil = await service.terapkanStatus('t1', notif('RZ-aaa-1111', 58000, 'pending') as any);
            expect(hasil).toMatchObject({ diterapkan: false, alasan: 'transisi_diabaikan' });
            expect(tx.transaksiMidtrans.update).not.toHaveBeenCalled();
        });

        it('pending berikutnya menyimpan informasi baru (payment_type) tanpa mengubah status', async () => {
            const hasil = await service.terapkanStatus('t1', notif('RZ-aaa-1111', 58000, 'pending', { payment_type: 'gopay' }) as any);
            expect(hasil).toMatchObject({ diterapkan: false, alasan: 'duplikat' });
            expect(tx.transaksiMidtrans.update.mock.calls[0][0].data).toMatchObject({ paymentType: 'gopay', statusMidtrans: 'pending' });
            expect(tx.transaksiMidtrans.update.mock.calls[0][0].data).not.toHaveProperty('status');
        });

        it('nominal tidak sesuai tagihan -> 400 dan tidak ada pembayaran', async () => {
            await expect(service.terapkanStatus('t1', notif('RZ-aaa-1111', 1000, 'settlement') as any)).rejects.toThrow(/Nominal/);
            expect(tx.pembayaran.create).not.toHaveBeenCalled();
            expect(tx.transaksiMidtrans.update).not.toHaveBeenCalled();
        });

        it('order_id tidak cocok dengan transaksi -> 400', async () => {
            await expect(service.terapkanStatus('t1', notif('RZ-lain-9999', 58000, 'settlement') as any)).rejects.toThrow(/order_id/);
        });

        it('pesanan sudah punya pembayaran lain (kasir): tidak membuat pembayaran ganda, transaksi ditandai PEMBAYARAN GANDA', async () => {
            tx.transaksiMidtrans.findUnique.mockResolvedValue(transaksi({ pesanan: { ...transaksi().pesanan, Pembayaran: [{ id: 'b0', metode: 'CASH' }] } }));
            await service.terapkanStatus('t1', notif('RZ-aaa-1111', 58000, 'settlement') as any);
            expect(tx.pembayaran.create).not.toHaveBeenCalled();
            expect(tx.transaksiMidtrans.update.mock.calls[0][0].data.catatan).toMatch(/^PEMBAYARAN GANDA.*CASH/);
        });

        it('percobaan lain yang masih menunggu dibatalkan (lokal & di Midtrans) ketika satu berhasil', async () => {
            tx.transaksiMidtrans.findMany.mockResolvedValue([{ id: 't2', midtransOrderId: 'RZ-bbb-2222' }]);
            await service.terapkanStatus('t1', notif('RZ-aaa-1111', 58000, 'settlement') as any);
            expect(tx.transaksiMidtrans.updateMany).toHaveBeenCalledWith({ where: { id: { in: ['t2'] } }, data: expect.objectContaining({ status: 'DIBATALKAN' }) });
            expect(client.cancel).toHaveBeenCalledWith('RZ-bbb-2222');
        });

        it.each([
            ['deny', 'GAGAL'], ['failure', 'GAGAL'], ['expire', 'KEDALUWARSA'], ['cancel', 'DIBATALKAN'],
        ])('%s -> %s tanpa membuat pembayaran', async (statusMidtrans, harapan) => {
            const hasil = await service.terapkanStatus('t1', notif('RZ-aaa-1111', 58000, statusMidtrans) as any);
            expect(hasil.statusTransaksi).toBe(harapan);
            expect(tx.pembayaran.create).not.toHaveBeenCalled();
        });

        it('refund setelah berhasil -> DIKEMBALIKAN dengan catatan tindak lanjut manual; pembayaran tidak disentuh', async () => {
            tx.transaksiMidtrans.findUnique.mockResolvedValue(transaksi({ status: 'BERHASIL' }));
            const hasil = await service.terapkanStatus('t1', notif('RZ-aaa-1111', 58000, 'refund') as any);
            expect(hasil.statusTransaksi).toBe('DIKEMBALIKAN');
            expect(tx.transaksiMidtrans.update.mock.calls[0][0].data.catatan).toMatch(/manual/);
            expect(tx.pembayaran.create).not.toHaveBeenCalled();
        });

        it('status tidak dikenal diabaikan', async () => {
            const hasil = await service.terapkanStatus('t1', notif('RZ-aaa-1111', 58000, 'aneh') as any);
            expect(hasil).toMatchObject({ diterapkan: false, alasan: 'status_tidak_dikenal' });
        });
    });

    describe('buatAtauLanjutkanTransaksi', () => {
        const pesanan = (o: any = {}) => ({
            id: '0a1b2c3d-4e5f-6789-abcd-ef0123456789', pelangganId: 'pel-1', Pembayaran: [], TransaksiMidtrans: [],
            OrderItem: [
                { productId: 'p1', quantity: 2, hargaSatuan: 25000, product: { nama: 'Nasi Goreng' } },
                { productId: 'p2', quantity: 1, hargaSatuan: 8000, product: { nama: 'N'.repeat(80) } },
            ], ...o,
        });

        it('belum dikonfigurasi -> 503 sebelum menyentuh database', async () => {
            client.isConfigured = false;
            await expect(service.buatAtauLanjutkanTransaksi('o1')).rejects.toBeInstanceOf(ServiceUnavailableException);
            expect(prisma.pesanan.findUnique).not.toHaveBeenCalled();
        });

        it('sudah dibayar -> 409', async () => {
            prisma.pesanan.findUnique.mockResolvedValue(pesanan({ Pembayaran: [{ id: 'b' }] }));
            await expect(service.buatAtauLanjutkanTransaksi('o1')).rejects.toBeInstanceOf(ConflictException);
        });

        it('membuat transaksi: gross_amount = jumlah item_details dari database, order_id valid, nama item <= 50, callback finish', async () => {
            prisma.pesanan.findUnique.mockResolvedValue(pesanan());
            prisma.transaksiMidtrans.create.mockImplementation(async ({ data }: any) => ({ id: 't9', status: 'MENUNGGU', ...data }));
            const hasil = await service.buatAtauLanjutkanTransaksi('0a1b2c3d-4e5f-6789-abcd-ef0123456789', 'Budi');
            const body = client.createSnapTransaction.mock.calls[0][0];
            expect(body.transaction_details.gross_amount).toBe(58000);
            expect(body.item_details.reduce((s: number, i: any) => s + i.price * i.quantity, 0)).toBe(58000);
            expect(body.transaction_details.order_id).toMatch(/^RZ-[0-9a-f]{12}-[0-9a-f]{8}$/);
            expect(body.item_details[1].name.length).toBe(50);
            expect(body.customer_details).toEqual({ first_name: 'Budi' });
            expect(body.callbacks.finish).toBe('https://resto.test/pesanan/0a1b2c3d-4e5f-6789-abcd-ef0123456789');
            expect(prisma.transaksiMidtrans.create.mock.calls[0][0].data).toMatchObject({ pesananId: '0a1b2c3d-4e5f-6789-abcd-ef0123456789', grossAmount: 58000, snapToken: 'snap-token' });
            expect(hasil).toMatchObject({ snapToken: 'snap-token', grossAmount: 58000 });
            expect(realtime.emitPembayaranDiperbarui).toHaveBeenCalled();
        });

        it('melanjutkan transaksi menunggu yang masih segar (tidak membuat tagihan baru)', async () => {
            const segar = { id: 't1', status: 'MENUNGGU', snapToken: 'tok-lama', redirectUrl: 'r', midtransOrderId: 'RZ-lama', grossAmount: 58000, createdAt: new Date() };
            prisma.pesanan.findUnique.mockResolvedValue(pesanan({ TransaksiMidtrans: [segar] }));
            prisma.transaksiMidtrans.findMany.mockResolvedValue([]);
            client.getStatus.mockRejectedValue(new MidtransApiError('not found', 404)); // belum ada di Midtrans
            const hasil = await service.buatAtauLanjutkanTransaksi('o1');
            expect(hasil.snapToken).toBe('tok-lama');
            expect(client.createSnapTransaction).not.toHaveBeenCalled();
        });

        it('transaksi menunggu yang sudah lewat 20 jam tidak dipakai ulang', async () => {
            const basi = { id: 't1', status: 'MENUNGGU', snapToken: 'tok-basi', midtransOrderId: 'RZ-basi', grossAmount: 58000, createdAt: new Date(Date.now() - 21 * 3600 * 1000) };
            prisma.pesanan.findUnique.mockResolvedValue(pesanan({ TransaksiMidtrans: [basi] }));
            client.getStatus.mockRejectedValue(new MidtransApiError('not found', 404));
            prisma.transaksiMidtrans.create.mockImplementation(async ({ data }: any) => ({ id: 't9', status: 'MENUNGGU', ...data }));
            const hasil = await service.buatAtauLanjutkanTransaksi('o1');
            expect(hasil.snapToken).toBe('snap-token');
            expect(client.createSnapTransaction).toHaveBeenCalledTimes(1);
        });

        it('Midtrans menolak/gagal -> 502 dan tidak ada baris transaksi tersimpan', async () => {
            prisma.pesanan.findUnique.mockResolvedValue(pesanan());
            client.createSnapTransaction.mockRejectedValue(new MidtransApiError('ditolak', 401));
            await expect(service.buatAtauLanjutkanTransaksi('o1')).rejects.toBeInstanceOf(BadGatewayException);
            expect(prisma.transaksiMidtrans.create).not.toHaveBeenCalled();
        });

        it('pesanan tanpa item / total 0 ditolak', async () => {
            prisma.pesanan.findUnique.mockResolvedValue(pesanan({ OrderItem: [] }));
            await expect(service.buatAtauLanjutkanTransaksi('o1')).rejects.toBeInstanceOf(BadRequestException);
        });
    });

    describe('batalkanTransaksiMenunggu & sinkronkanPesanan', () => {
        it('transaksi menunggu dibatalkan lokal dan di Midtrans (best-effort)', async () => {
            prisma.transaksiMidtrans.findMany.mockResolvedValue([{ id: 't1', midtransOrderId: 'RZ-aaa-1111' }]);
            client.cancel.mockRejectedValueOnce(new Error('404'));
            await expect(service.batalkanTransaksiMenunggu('o1')).resolves.toBeUndefined();
            expect(prisma.transaksiMidtrans.updateMany).toHaveBeenCalledWith({ where: { id: 't1', status: 'MENUNGGU' }, data: expect.objectContaining({ status: 'DIBATALKAN' }) });
            expect(client.cancel).toHaveBeenCalledWith('RZ-aaa-1111');
        });

        it('sinkronkanPesanan mengembalikan false bila Midtrans tidak dapat dihubungi, tanpa melempar', async () => {
            prisma.transaksiMidtrans.findMany.mockResolvedValue([{ id: 't1', midtransOrderId: 'RZ-aaa-1111' }]);
            client.getStatus.mockRejectedValue(new MidtransApiError('down', 0));
            await expect(service.sinkronkanPesanan('o1')).resolves.toBe(false);
            client.isConfigured = false;
            await expect(service.sinkronkanPesanan('o1')).resolves.toBe(false);
        });
    });

    it('daftarTransaksi: tidak membocorkan snapToken, status filter divalidasi, limit dibatasi', async () => {
        prisma.transaksiMidtrans.findMany = jest.fn().mockResolvedValue([{ id: 't1', snapToken: 'rahasia', status: 'BERHASIL' }]);
        const hasil = await service.daftarTransaksi({ status: 'BERHASIL', limit: 100000 });
        expect(hasil).toEqual([{ id: 't1', status: 'BERHASIL' }]);
        const arg = prisma.transaksiMidtrans.findMany.mock.calls[0][0];
        expect(arg.take).toBe(500);
        expect(arg.where).toEqual({ status: 'BERHASIL' });
        await service.daftarTransaksi({ status: 'ASAL-ASALAN' });
        expect(prisma.transaksiMidtrans.findMany.mock.calls[1][0].where).toEqual({});
    });
});
