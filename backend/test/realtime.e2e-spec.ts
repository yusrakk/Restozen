import { io, Socket } from 'socket.io-client';
import { describeE2E, mulaiKonteks, Konteks, auth, buatNotifikasi } from './helpers/e2e-app';

jest.setTimeout(60000);

const BATAS_SINKRONISASI_MS = 3000; // target: perubahan status tampil di pelanggan maksimal 3 detik

describeE2E('Sinkronisasi real-time status pesanan (Socket.IO) — e2e', () => {
    let ctx: Konteks;
    let meja: { id: string; nomor: string; qrToken: string };
    let nasi: { id: string };
    const sockets: Socket[] = [];

    beforeAll(async () => {
        ctx = await mulaiKonteks();
        meja = await ctx.buatMeja('R1');
        nasi = await ctx.buatMenu('Nasi Goreng', 25000);
    });
    afterAll(async () => {
        sockets.forEach((s) => s.close());
        await ctx.tutup();
    });

    const sambung = (token?: string) =>
        new Promise<Socket>((resolve, reject) => {
            const socket = io(ctx.baseUrl, { auth: token ? { token } : {}, transports: ['websocket'], reconnection: false });
            sockets.push(socket);
            const timer = setTimeout(() => reject(new Error('timeout koneksi socket')), 5000);
            socket.once('connect', () => {
                clearTimeout(timer);
                resolve(socket);
            });
            socket.once('connect_error', (e) => {
                clearTimeout(timer);
                reject(e);
            });
        });
    const tunggu = <T = any>(socket: Socket, event: string, ms = BATAS_SINKRONISASI_MS) =>
        new Promise<T>((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error(`event "${event}" tidak diterima dalam ${ms} ms`)), ms);
            socket.once(event, (data: T) => {
                clearTimeout(timer);
                resolve(data);
            });
        });
    const tidakTerima = (socket: Socket, event: string, ms = 800) =>
        new Promise<boolean>((resolve) => {
            let menerima = false;
            const handler = () => (menerima = true);
            socket.once(event, handler);
            setTimeout(() => {
                socket.off(event, handler);
                resolve(!menerima);
            }, ms);
        });
    const pesan = async (token: string) => {
        const res = await ctx.http().post('/pelanggan/pesanan').set(auth(token)).send({ tokenMeja: meja.qrToken, items: [{ productId: nasi.id, quantity: 1 }] });
        expect(res.status).toBe(201);
        return res.body.id as string;
    };

    it('koneksi tanpa token atau dengan token palsu ditolak dan diputus', async () => {
        for (const token of [undefined, 'token-palsu']) {
            const socket = io(ctx.baseUrl, { auth: token ? { token } : {}, transports: ['websocket'], reconnection: false });
            sockets.push(socket);
            const hasil = await new Promise<string>((resolve) => {
                socket.once('auth_error', () => resolve('auth_error'));
                setTimeout(() => resolve('timeout'), 3000);
            });
            expect(hasil).toBe('auth_error');
            await new Promise((r) => setTimeout(r, 200));
            expect(socket.connected).toBe(false);
        }
    });

    it('perubahan status dari Koki sampai ke pelanggan ≤ 3 detik (10 pengukuran)', async () => {
        const { token } = await ctx.sesi(meja.qrToken, 'RT-A');
        const socket = await sambung(token);
        const latensi: number[] = [];

        for (let i = 0; i < 10; i++) {
            const id = await pesan(token);
            const diterima = tunggu(socket, 'pesanan:diperbarui');
            const mulai = Date.now();
            const res = await ctx.http().patch(`/pesanan/${id}`).set(auth(ctx.staf.KOKI.token)).send({ status: 'SELESAI' });
            expect(res.status).toBe(200);
            const payload = await diterima;
            latensi.push(Date.now() - mulai);
            expect(payload).toMatchObject({ id, status: 'SELESAI', sumber: 'QR_PELANGGAN', mejaNomor: meja.nomor });
            // payload ringkas: tidak membawa data pribadi/staf
            expect(Object.keys(payload).sort()).toEqual(['id', 'mejaNomor', 'sumber', 'status', 'ts', 'updatedAt'].sort());
            // dan data di database/REST pelanggan konsisten dengan yang dipancarkan
            expect((await ctx.http().get(`/pelanggan/pesanan/${id}`).set(auth(token))).body.status).toBe('SELESAI');
        }
        const rata = Math.round(latensi.reduce((a, b) => a + b, 0) / latensi.length);
        const maks = Math.max(...latensi);
        // eslint-disable-next-line no-console
        console.log(`[sinkronisasi] n=${latensi.length} rata-rata=${rata} ms, maks=${maks} ms (target ≤ ${BATAS_SINKRONISASI_MS} ms) → ${JSON.stringify(latensi)}`);
        expect(maks).toBeLessThanOrEqual(BATAS_SINKRONISASI_MS);
    });

    it('pelanggan lain TIDAK menerima event pesanan milik pelanggan A', async () => {
        const a = await ctx.sesi(meja.qrToken, 'RT-priv-A');
        const b = await ctx.sesi(meja.qrToken, 'RT-priv-B');
        const sockA = await sambung(a.token);
        const sockB = await sambung(b.token);
        const id = await pesan(a.token);
        const aTerima = tunggu(sockA, 'pesanan:diperbarui');
        const bTidak = tidakTerima(sockB, 'pesanan:diperbarui');
        await ctx.http().patch(`/pesanan/${id}`).set(auth(ctx.staf.KOKI.token)).send({ status: 'SELESAI' });
        await aTerima;
        expect(await bTidak).toBe(true);
    });

    it('staf menerima pesanan baru dari pelanggan & perubahan status secara real-time; pelanggan tidak menerima "pesanan:baru" milik orang lain', async () => {
        const staf = await sambung(ctx.staf.KOKI.token);
        const lain = await ctx.sesi(meja.qrToken, 'RT-lain');
        const sockLain = await sambung(lain.token);
        const { token } = await ctx.sesi(meja.qrToken, 'RT-staf');

        const baru = tunggu(staf, 'pesanan:baru');
        const lainTidak = tidakTerima(sockLain, 'pesanan:baru');
        const id = await pesan(token);
        expect(await baru).toMatchObject({ id, status: 'DIBUAT', sumber: 'QR_PELANGGAN', mejaNomor: meja.nomor });
        expect(await lainTidak).toBe(true);

        const upd = tunggu(staf, 'pesanan:diperbarui');
        await ctx.http().patch(`/pesanan/${id}`).set(auth(ctx.staf.KOKI.token)).send({ status: 'SELESAI' });
        expect(await upd).toMatchObject({ id, status: 'SELESAI' });
    });

    it('status pembayaran dari webhook Midtrans juga sampai ke pelanggan & staf ≤ 3 detik', async () => {
        const { token } = await ctx.sesi(meja.qrToken, 'RT-bayar');
        const socket = await sambung(token);
        const stafSock = await sambung(ctx.staf.KASIR.token);
        const id = await pesan(token);
        await ctx.http().post(`/pelanggan/pesanan/${id}/bayar`).set(auth(token));
        const trx = (await ctx.prisma.transaksiMidtrans.findFirst({ where: { pesananId: id } }))!;

        const diPelanggan = tunggu(socket, 'pembayaran:diperbarui');
        const diStaf = tunggu(stafSock, 'pembayaran:diperbarui');
        const mulai = Date.now();
        const res = await ctx.http().post('/midtrans/notification').send(buatNotifikasi(trx.midtransOrderId, 25000, 'settlement'));
        expect(res.status).toBe(200);
        expect(await diPelanggan).toMatchObject({ pesananId: id, statusTransaksi: 'BERHASIL' });
        expect(await diStaf).toMatchObject({ pesananId: id, statusTransaksi: 'BERHASIL' });
        expect(Date.now() - mulai).toBeLessThanOrEqual(BATAS_SINKRONISASI_MS);
    });

    it('event dari webhook: pesanan yang sudah SELESAI lalu dibayar memancarkan pesanan:diperbarui (DIBAYAR) ke pelanggan', async () => {
        const { token } = await ctx.sesi(meja.qrToken, 'RT-lunas');
        const socket = await sambung(token);
        const id = await pesan(token);
        await ctx.http().post(`/pelanggan/pesanan/${id}/bayar`).set(auth(token));
        const trx = (await ctx.prisma.transaksiMidtrans.findFirst({ where: { pesananId: id } }))!;
        await ctx.http().patch(`/pesanan/${id}`).set(auth(ctx.staf.KOKI.token)).send({ status: 'SELESAI' });
        await new Promise((r) => setTimeout(r, 150));

        const diterima = tunggu(socket, 'pesanan:diperbarui');
        await ctx.http().post('/midtrans/notification').send(buatNotifikasi(trx.midtransOrderId, 25000, 'settlement'));
        expect(await diterima).toMatchObject({ id, status: 'DIBAYAR' });
    });
});
