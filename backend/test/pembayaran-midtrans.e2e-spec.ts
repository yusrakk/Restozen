import { MidtransApiError } from '../src/midtrans/midtrans.client';
import { describeE2E, mulaiKonteks, Konteks, auth, buatNotifikasi, SERVER_KEY, CLIENT_KEY } from './helpers/e2e-app';

jest.setTimeout(60000);

describeE2E('Pembayaran digital Midtrans (Snap + webhook) — e2e, database nyata', () => {
    let ctx: Konteks;
    let meja: { id: string; nomor: string; qrToken: string };
    let nasi: { id: string };
    let esTeh: { id: string };
    let urut = 0;

    beforeAll(async () => {
        ctx = await mulaiKonteks();
        meja = await ctx.buatMeja('P1');
        nasi = await ctx.buatMenu('Nasi Goreng', 25000);
        esTeh = await ctx.buatMenu('Es Teh', 8000);
    });
    afterAll(async () => ctx.tutup());

    /** Pelanggan baru + pesanan baru (2 nasi + 1 es teh = Rp58.000). */
    async function pesanBaru() {
        const { token, pelangganId } = await ctx.sesi(meja.qrToken, `P${++urut}`);
        const res = await ctx.http().post('/pelanggan/pesanan').set(auth(token)).send({
            tokenMeja: meja.qrToken,
            items: [{ productId: nasi.id, quantity: 2 }, { productId: esTeh.id, quantity: 1 }],
        });
        expect(res.status).toBe(201);
        return { token, pelangganId, id: res.body.id as string, total: 58000 };
    }
    const bayar = (p: { token: string; id: string }) => ctx.http().post(`/pelanggan/pesanan/${p.id}/bayar`).set(auth(p.token));
    const lihat = (p: { token: string; id: string }) => ctx.http().get(`/pelanggan/pesanan/${p.id}`).set(auth(p.token));
    const webhook = (body: unknown) => ctx.http().post('/midtrans/notification').send(body as object);
    const transaksiTerakhir = (pesananId: string) => ctx.prisma.transaksiMidtrans.findFirst({ where: { pesananId }, orderBy: { createdAt: 'desc' } });
    const jumlahPembayaran = (pesananId: string) => ctx.prisma.pembayaran.count({ where: { orderId: pesananId } });
    const patchStatus = (id: string, peran: 'KOKI' | 'WAITER' | 'KASIR', status: string) =>
        ctx.http().patch(`/pesanan/${id}`).set(auth(ctx.staf[peran].token)).send({ status });

    describe('konfigurasi & pembuatan transaksi Snap', () => {
        it('konfigurasi publik hanya memuat client key; server key TIDAK pernah dikirim ke browser', async () => {
            const { token } = await ctx.sesi(meja.qrToken, 'Konf');
            const res = await ctx.http().get('/pelanggan/pembayaran/konfigurasi').set(auth(token));
            expect(res.status).toBe(200);
            expect(res.body).toMatchObject({ aktif: true, clientKey: CLIENT_KEY, isProduction: false });
            expect(res.body.snapJsUrl).toContain('snap.js');
            expect(JSON.stringify(res.body)).not.toContain(SERVER_KEY);
        });

        it('membuat transaksi: nominal & item dihitung dari database, order_id unik valid, callback ke halaman pesanan', async () => {
            const p = await pesanBaru();
            const res = await bayar(p);
            expect(res.status).toBe(200);
            expect(res.body.snapToken).toMatch(/^snap-token-RZ-/);
            expect(res.body.grossAmount).toBe(58000);
            expect(JSON.stringify(res.body)).not.toContain(SERVER_KEY);

            const dikirim = ctx.fake.snapRequests[ctx.fake.snapRequests.length - 1];
            expect(dikirim.transaction_details.gross_amount).toBe(58000);
            expect(dikirim.item_details.reduce((s: number, i: any) => s + i.price * i.quantity, 0)).toBe(58000);
            expect(dikirim.transaction_details.order_id).toMatch(/^RZ-[0-9a-f]{12}-[0-9a-f]{8}$/);
            expect(dikirim.transaction_details.order_id.length).toBeLessThanOrEqual(50);
            expect(dikirim.callbacks.finish).toBe(`https://resto.example.test/pesanan/${p.id}`);

            const row = await transaksiTerakhir(p.id);
            expect(row).toMatchObject({ status: 'MENUNGGU', grossAmount: 58000, pesananId: p.id });
            expect(await jumlahPembayaran(p.id)).toBe(0); // belum ada pembayaran sampai backend memverifikasi
            expect((await lihat(p)).body.pembayaran.status).toBe('MENUNGGU');
        });

        it('klik "bayar" lagi melanjutkan transaksi yang sama (tidak membuat tagihan ganda)', async () => {
            const p = await pesanBaru();
            const r1 = await bayar(p);
            const jumlahRequest = ctx.fake.snapRequests.length;
            const r2 = await bayar(p);
            expect(r2.body.snapToken).toBe(r1.body.snapToken);
            expect(ctx.fake.snapRequests.length).toBe(jumlahRequest);
            expect(await ctx.prisma.transaksiMidtrans.count({ where: { pesananId: p.id } })).toBe(1);
        });

        it('pelanggan tidak dapat memanipulasi nominal lewat request (body diabaikan)', async () => {
            const p = await pesanBaru();
            const res = await ctx.http().post(`/pelanggan/pesanan/${p.id}/bayar`).set(auth(p.token)).send({ gross_amount: 1, grossAmount: 1, status: 'BERHASIL' });
            expect(res.status).toBe(200);
            expect(res.body.grossAmount).toBe(58000);
            expect(ctx.fake.snapRequests[ctx.fake.snapRequests.length - 1].transaction_details.gross_amount).toBe(58000);
            expect(await jumlahPembayaran(p.id)).toBe(0);
        });

        it('token staf tidak dapat memakai endpoint bayar pelanggan (403) dan tanpa token 401', async () => {
            const p = await pesanBaru();
            expect((await ctx.http().post(`/pelanggan/pesanan/${p.id}/bayar`).set(auth(ctx.staf.KASIR.token))).status).toBe(403);
            expect((await ctx.http().post(`/pelanggan/pesanan/${p.id}/bayar`)).status).toBe(401);
        });
    });

    describe('webhook: berhasil, pending, idempoten', () => {
        it('pending → tetap MENUNGGU; settlement → Pembayaran dibuat, dapur tidak terganggu (status tetap DIBUAT)', async () => {
            const p = await pesanBaru();
            await bayar(p);
            const t = (await transaksiTerakhir(p.id))!;

            const pending = await webhook(buatNotifikasi(t.midtransOrderId, 58000, 'pending'));
            expect(pending.status).toBe(200);
            expect((await transaksiTerakhir(p.id))!.status).toBe('MENUNGGU');
            expect(await jumlahPembayaran(p.id)).toBe(0);

            const ok = await webhook(buatNotifikasi(t.midtransOrderId, 58000, 'settlement'));
            expect(ok.status).toBe(200);
            expect(ok.body).toMatchObject({ ok: true, diterapkan: true, statusTransaksi: 'BERHASIL' });

            const trx = (await transaksiTerakhir(p.id))!;
            expect(trx).toMatchObject({ status: 'BERHASIL', paymentType: 'qris', statusMidtrans: 'settlement' });
            expect(trx.waktuSettlement).not.toBeNull();
            const bayarRow = await ctx.prisma.pembayaran.findUnique({ where: { orderId: p.id } });
            expect(bayarRow).toMatchObject({ metode: 'MIDTRANS_QRIS', jumlah: 58000, kembalian: 0 });
            // pesanan masih di antrean dapur
            expect((await ctx.prisma.pesanan.findUnique({ where: { id: p.id } }))!.status).toBe('DIBUAT');

            const view = (await lihat(p)).body;
            expect(view.pembayaran).toMatchObject({ status: 'LUNAS', metode: 'MIDTRANS_QRIS' });
            expect(view.bisaBayarOnline).toBe(false);
            // Kasir melihat pesanan sudah memiliki pembayaran (tidak perlu konfirmasi manual)
            const kasir = (await ctx.http().get('/pesanan').set(auth(ctx.staf.KASIR.token))).body.find((x: any) => x.id === p.id);
            expect(kasir.Pembayaran).toHaveLength(1);
            expect(kasir.status).toBe('DIBUAT');
            // dan tidak bisa dibayar dua kali
            expect((await bayar(p)).status).toBe(409);
        });

        it('notifikasi settlement yang sama dikirim berulang → idempoten (Pembayaran tetap satu)', async () => {
            const p = await pesanBaru();
            await bayar(p);
            const t = (await transaksiTerakhir(p.id))!;
            const n = buatNotifikasi(t.midtransOrderId, 58000, 'settlement');
            const r1 = await webhook(n);
            const r2 = await webhook(n);
            const r3 = await webhook(n);
            expect(r1.body.diterapkan).toBe(true);
            expect(r2.status).toBe(200);
            expect(r2.body).toMatchObject({ diterapkan: false, alasan: 'duplikat' });
            expect(r3.body).toMatchObject({ diterapkan: false, alasan: 'duplikat' });
            expect(await jumlahPembayaran(p.id)).toBe(1);
        });

        it('notifikasi BERSAMAAN (5x) tetap menghasilkan tepat satu Pembayaran', async () => {
            const p = await pesanBaru();
            await bayar(p);
            const t = (await transaksiTerakhir(p.id))!;
            const n = buatNotifikasi(t.midtransOrderId, 58000, 'settlement');
            const hasil = await Promise.all(Array.from({ length: 5 }, () => webhook(n)));
            hasil.forEach((r) => expect(r.status).toBe(200));
            expect(hasil.filter((r) => r.body.diterapkan === true)).toHaveLength(1);
            expect(await jumlahPembayaran(p.id)).toBe(1);
        });

        it('notifikasi tidak berurutan: pending yang datang setelah settlement diabaikan', async () => {
            const p = await pesanBaru();
            await bayar(p);
            const t = (await transaksiTerakhir(p.id))!;
            await webhook(buatNotifikasi(t.midtransOrderId, 58000, 'settlement'));
            const telat = await webhook(buatNotifikasi(t.midtransOrderId, 58000, 'pending'));
            expect(telat.status).toBe(200);
            expect(telat.body).toMatchObject({ diterapkan: false, alasan: 'transisi_diabaikan' });
            expect((await transaksiTerakhir(p.id))!.status).toBe('BERHASIL');
            const kadaluarsaTelat = await webhook(buatNotifikasi(t.midtransOrderId, 58000, 'expire'));
            expect(kadaluarsaTelat.body.diterapkan).toBe(false);
            expect((await transaksiTerakhir(p.id))!.status).toBe('BERHASIL');
        });

        it('kartu kredit: capture+challenge tetap MENUNGGU, capture+accept = BERHASIL', async () => {
            const p = await pesanBaru();
            await bayar(p);
            const t = (await transaksiTerakhir(p.id))!;
            await webhook(buatNotifikasi(t.midtransOrderId, 58000, 'capture', { fraud_status: 'challenge', payment_type: 'credit_card' }));
            expect(await transaksiTerakhir(p.id)).toMatchObject({ status: 'MENUNGGU', fraudStatus: 'challenge' });
            expect(await jumlahPembayaran(p.id)).toBe(0);
            await webhook(buatNotifikasi(t.midtransOrderId, 58000, 'capture', { fraud_status: 'accept', payment_type: 'credit_card' }));
            expect((await transaksiTerakhir(p.id))!.status).toBe('BERHASIL');
            expect((await ctx.prisma.pembayaran.findUnique({ where: { orderId: p.id } }))!.metode).toBe('MIDTRANS_CREDIT_CARD');
        });
    });

    describe('hubungan pembayaran dengan status dapur', () => {
        it('dibayar saat dapur sudah SELESAI → otomatis DIBAYAR (Kasir tidak perlu konfirmasi manual)', async () => {
            const p = await pesanBaru();
            await bayar(p);
            expect((await patchStatus(p.id, 'KOKI', 'SELESAI')).status).toBe(200);
            const t = (await transaksiTerakhir(p.id))!;
            await webhook(buatNotifikasi(t.midtransOrderId, 58000, 'settlement'));
            expect((await ctx.prisma.pesanan.findUnique({ where: { id: p.id } }))!.status).toBe('DIBAYAR');
            expect((await lihat(p)).body.status).toBe('DIBAYAR');
        });

        it('dibayar lebih dulu, lalu dapur SELESAI → tetap SELESAI sampai Waiter menandai sudah diantar (DIBAYAR)', async () => {
            const p = await pesanBaru();
            await bayar(p);
            const t = (await transaksiTerakhir(p.id))!;
            await webhook(buatNotifikasi(t.midtransOrderId, 58000, 'settlement'));

            expect((await patchStatus(p.id, 'KOKI', 'SELESAI')).status).toBe(200);
            expect((await ctx.prisma.pesanan.findUnique({ where: { id: p.id } }))!.status).toBe('SELESAI'); // antrean Waiter

            // role yang tidak berhak ditolak
            expect((await patchStatus(p.id, 'KOKI', 'DIBAYAR')).status).toBe(403);
            expect((await patchStatus(p.id, 'WAITER', 'DIBAYAR')).status).toBe(200);
            expect((await lihat(p)).body.status).toBe('DIBAYAR');
        });

        it('pesanan yang belum lunas tidak dapat ditandai DIBAYAR lewat PATCH (400)', async () => {
            const p = await pesanBaru();
            expect((await patchStatus(p.id, 'KOKI', 'SELESAI')).status).toBe(200);
            const res = await patchStatus(p.id, 'WAITER', 'DIBAYAR');
            expect(res.status).toBe(400);
            expect(res.body.message).toMatch(/pembayaran/i);
        });
    });

    describe('keamanan webhook', () => {
        it('signature tidak valid ditolak (403) dan tidak mengubah apa pun', async () => {
            const p = await pesanBaru();
            await bayar(p);
            const t = (await transaksiTerakhir(p.id))!;
            const palsu = { ...buatNotifikasi(t.midtransOrderId, 58000, 'settlement'), signature_key: 'a'.repeat(128) };
            expect((await webhook(palsu)).status).toBe(403);
            // signature dihitung dengan server key yang salah
            const kunciSalah = buatNotifikasi(t.midtransOrderId, 58000, 'settlement', {}, 'server-key-penyerang');
            expect((await webhook(kunciSalah)).status).toBe(403);
            expect(await jumlahPembayaran(p.id)).toBe(0);
            expect((await transaksiTerakhir(p.id))!.status).toBe('MENUNGGU');
        });

        it('payload tidak lengkap ditolak (400)', async () => {
            expect((await webhook({})).status).toBe(400);
            const { signature_key, ...tanpaSignature } = buatNotifikasi('RZ-x', 1000, 'settlement');
            expect((await webhook(tanpaSignature)).status).toBe(400);
        });

        it('nominal diubah tanpa menghitung ulang signature ditolak (403)', async () => {
            const p = await pesanBaru();
            await bayar(p);
            const t = (await transaksiTerakhir(p.id))!;
            const dirusak = { ...buatNotifikasi(t.midtransOrderId, 58000, 'settlement'), gross_amount: '1000.00' };
            expect((await webhook(dirusak)).status).toBe(403);
            expect(await jumlahPembayaran(p.id)).toBe(0);
        });

        it('nominal TIDAK cocok dengan tagihan (walau signature sah) → ditolak (400), pesanan tidak menjadi lunas', async () => {
            const p = await pesanBaru();
            await bayar(p);
            const t = (await transaksiTerakhir(p.id))!;
            const res = await webhook(buatNotifikasi(t.midtransOrderId, 1000, 'settlement'));
            expect(res.status).toBe(400);
            expect(res.body.message).toMatch(/nominal/i);
            expect(await jumlahPembayaran(p.id)).toBe(0);
            expect((await transaksiTerakhir(p.id))!.status).toBe('MENUNGGU');
            expect((await lihat(p)).body.pembayaran.status).toBe('MENUNGGU');
        });

        it('order_id yang tidak dikenal (signature sah) dibalas 200 tetapi diabaikan', async () => {
            const n = buatNotifikasi('RZ-tidak-dikenal-0000', 58000, 'settlement');
            const res = await webhook(n);
            expect(res.status).toBe(200);
            expect(res.body.diabaikan).toBeDefined();
        });

        it('verifikasi ke Get Status API: status resmi dari Midtrans mengalahkan notifikasi usang', async () => {
            const p = await pesanBaru();
            await bayar(p);
            const t = (await transaksiTerakhir(p.id))!;
            process.env.MIDTRANS_VERIFY_WITH_STATUS_API = 'true';
            try {
                ctx.fake.statusMap.set(t.midtransOrderId, buatNotifikasi(t.midtransOrderId, 58000, 'settlement'));
                const res = await webhook(buatNotifikasi(t.midtransOrderId, 58000, 'pending')); // notifikasi usang
                expect(res.body).toMatchObject({ diterapkan: true, statusTransaksi: 'BERHASIL' });
                expect(await jumlahPembayaran(p.id)).toBe(1);
            } finally {
                process.env.MIDTRANS_VERIFY_WITH_STATUS_API = 'false';
            }
        });

        it('bila Get Status API tidak dapat dihubungi → 503 (Midtrans akan mengirim ulang) dan tidak ada perubahan', async () => {
            const p = await pesanBaru();
            await bayar(p);
            const t = (await transaksiTerakhir(p.id))!;
            process.env.MIDTRANS_VERIFY_WITH_STATUS_API = 'true';
            const asli = ctx.fake.getStatus.bind(ctx.fake);
            ctx.fake.getStatus = async () => { throw new MidtransApiError('down', 0); };
            try {
                const res = await webhook(buatNotifikasi(t.midtransOrderId, 58000, 'settlement'));
                expect(res.status).toBe(503);
                expect(await jumlahPembayaran(p.id)).toBe(0);
            } finally {
                ctx.fake.getStatus = asli;
                process.env.MIDTRANS_VERIFY_WITH_STATUS_API = 'false';
            }
        });
    });

    describe('transaksi gagal, kedaluwarsa, dibatalkan, dan coba lagi', () => {
        it('deny → GAGAL; pelanggan dapat mencoba lagi dengan order_id baru sampai berhasil', async () => {
            const p = await pesanBaru();
            await bayar(p);
            const t1 = (await transaksiTerakhir(p.id))!;
            await webhook(buatNotifikasi(t1.midtransOrderId, 58000, 'deny'));
            expect((await transaksiTerakhir(p.id))!.status).toBe('GAGAL');
            const gagal = (await lihat(p)).body;
            expect(gagal.pembayaran.status).toBe('GAGAL');
            expect(gagal.bisaBayarOnline).toBe(true);
            expect(gagal.status).toBe('DIBUAT'); // pesanan tetap diproses dapur

            const r2 = await bayar(p);
            expect(r2.status).toBe(200);
            const t2 = (await transaksiTerakhir(p.id))!;
            expect(t2.midtransOrderId).not.toBe(t1.midtransOrderId);

            await webhook(buatNotifikasi(t2.midtransOrderId, 58000, 'expire'));
            expect((await transaksiTerakhir(p.id))!.status).toBe('KEDALUWARSA');
            expect((await lihat(p)).body.pembayaran.status).toBe('KEDALUWARSA');

            await bayar(p);
            const t3 = (await transaksiTerakhir(p.id))!;
            await webhook(buatNotifikasi(t3.midtransOrderId, 58000, 'cancel'));
            expect((await transaksiTerakhir(p.id))!.status).toBe('DIBATALKAN');
            expect((await lihat(p)).body.pembayaran.status).toBe('DIBATALKAN');

            await bayar(p);
            const t4 = (await transaksiTerakhir(p.id))!;
            await webhook(buatNotifikasi(t4.midtransOrderId, 58000, 'settlement'));
            expect((await lihat(p)).body.pembayaran.status).toBe('LUNAS');
            expect(await jumlahPembayaran(p.id)).toBe(1);
            expect(await ctx.prisma.transaksiMidtrans.count({ where: { pesananId: p.id } })).toBe(4);
        });

        it('refund setelah lunas → transaksi ditandai DIKEMBALIKAN untuk tindak lanjut manual (pembayaran tidak dihapus otomatis)', async () => {
            const p = await pesanBaru();
            await bayar(p);
            const t = (await transaksiTerakhir(p.id))!;
            await webhook(buatNotifikasi(t.midtransOrderId, 58000, 'settlement'));
            await webhook(buatNotifikasi(t.midtransOrderId, 58000, 'refund'));
            const trx = (await transaksiTerakhir(p.id))!;
            expect(trx.status).toBe('DIKEMBALIKAN');
            expect(trx.catatan).toMatch(/manual/i);
            expect(await jumlahPembayaran(p.id)).toBe(1);
        });
    });

    describe('sinkronisasi server-to-server (saat webhook belum/tidak dapat sampai, mis. localhost)', () => {
        it('pelanggan memicu cek status: backend bertanya ke Midtrans lalu memperbarui; tanpa data di Midtrans tidak ada perubahan', async () => {
            const p = await pesanBaru();
            await bayar(p);
            const t = (await transaksiTerakhir(p.id))!;

            const belum = await ctx.http().post(`/pelanggan/pesanan/${p.id}/sinkron-pembayaran`).set(auth(p.token));
            expect(belum.status).toBe(200);
            expect(belum.body).toMatchObject({ sinkron: true });
            expect(belum.body.pembayaran.status).toBe('MENUNGGU');

            ctx.fake.statusMap.set(t.midtransOrderId, buatNotifikasi(t.midtransOrderId, 58000, 'settlement'));
            const sudah = await ctx.http().post(`/pelanggan/pesanan/${p.id}/sinkron-pembayaran`).set(auth(p.token));
            expect(sudah.body.pembayaran.status).toBe('LUNAS');
            expect(await jumlahPembayaran(p.id)).toBe(1);
        });

        it('klaim dari browser (redirect sukses) bukan bukti bayar: tanpa verifikasi Midtrans status tetap belum lunas', async () => {
            const p = await pesanBaru();
            await bayar(p);
            // meniru browser kembali dari halaman "sukses": tidak ada endpoint yang menerima klaim tersebut
            const klaim = await ctx.http().post(`/pelanggan/pesanan/${p.id}/sinkron-pembayaran`).set(auth(p.token)).send({ transaction_status: 'settlement' });
            expect(klaim.body.pembayaran.status).toBe('MENUNGGU');
            expect(await jumlahPembayaran(p.id)).toBe(0);
        });

        it('Midtrans tidak dapat dihubungi → sinkron:false tanpa mengubah data', async () => {
            const p = await pesanBaru();
            await bayar(p);
            const asli = ctx.fake.getStatus.bind(ctx.fake);
            ctx.fake.getStatus = async () => { throw new MidtransApiError('down', 0); };
            try {
                const res = await ctx.http().post(`/pelanggan/pesanan/${p.id}/sinkron-pembayaran`).set(auth(p.token));
                expect(res.status).toBe(200);
                expect(res.body.sinkron).toBe(false);
                expect(res.body.pembayaran.status).toBe('MENUNGGU');
            } finally {
                ctx.fake.getStatus = asli;
            }
        });
    });

    describe('Kasir: pembayaran manual & pemantauan transaksi online', () => {
        it('Kasir menerima pembayaran manual: percobaan online yang menunggu dibatalkan; pembayaran ganda Midtrans ditandai, bukan digandakan', async () => {
            const p = await pesanBaru();
            await bayar(p);
            const t = (await transaksiTerakhir(p.id))!;
            expect((await patchStatus(p.id, 'KOKI', 'SELESAI')).status).toBe(200);

            const manual = await ctx.http().post('/pembayaran').set(auth(ctx.staf.KASIR.token)).send({ idPesanan: p.id, metode: 'CASH', jumlah: 60000 });
            expect(manual.status).toBe(201);
            expect((await ctx.prisma.pesanan.findUnique({ where: { id: p.id } }))!.status).toBe('DIBAYAR');
            expect((await transaksiTerakhir(p.id))!.status).toBe('DIBATALKAN');
            expect(ctx.fake.cancelled).toContain(t.midtransOrderId);

            // pelanggan kebetulan sempat membayar online di saat yang sama
            const telat = await webhook(buatNotifikasi(t.midtransOrderId, 58000, 'settlement'));
            expect(telat.status).toBe(200);
            const trx = (await transaksiTerakhir(p.id))!;
            expect(trx.status).toBe('BERHASIL');
            expect(trx.catatan).toMatch(/^PEMBAYARAN GANDA/);
            expect(await jumlahPembayaran(p.id)).toBe(1);
            expect((await ctx.prisma.pembayaran.findUnique({ where: { orderId: p.id } }))!.metode).toBe('CASH');
        });

        it('Kasir tidak dapat mencatat pembayaran manual untuk pesanan yang sudah dibayar lewat Midtrans (409)', async () => {
            const p = await pesanBaru();
            await bayar(p);
            const t = (await transaksiTerakhir(p.id))!;
            await webhook(buatNotifikasi(t.midtransOrderId, 58000, 'settlement'));
            const res = await ctx.http().post('/pembayaran').set(auth(ctx.staf.KASIR.token)).send({ idPesanan: p.id, metode: 'CASH', jumlah: 58000 });
            expect(res.status).toBe(409);
            expect(await jumlahPembayaran(p.id)).toBe(1);
        });

        it('GET /midtrans/transaksi: Kasir & Kepala Toko dapat memantau; role lain/pelanggan/tanpa token ditolak', async () => {
            const p = await pesanBaru();
            await bayar(p);
            const t = (await transaksiTerakhir(p.id))!;
            await webhook(buatNotifikasi(t.midtransOrderId, 58000, 'settlement'));

            const kasir = await ctx.http().get('/midtrans/transaksi').set(auth(ctx.staf.KASIR.token));
            expect(kasir.status).toBe(200);
            const baris = kasir.body.find((x: any) => x.midtransOrderId === t.midtransOrderId);
            expect(baris).toMatchObject({ status: 'BERHASIL', grossAmount: 58000, paymentType: 'qris' });
            expect(baris.pesanan).toMatchObject({ id: p.id, mejaNomor: meja.nomor, sumber: 'QR_PELANGGAN' });
            expect('snapToken' in baris).toBe(false);

            const hanyaBerhasil = await ctx.http().get('/midtrans/transaksi?status=BERHASIL&limit=500').set(auth(ctx.staf.KEPALA_TOKO.token));
            expect(hanyaBerhasil.status).toBe(200);
            expect(hanyaBerhasil.body.every((x: any) => x.status === 'BERHASIL')).toBe(true);

            expect((await ctx.http().get('/midtrans/transaksi').set(auth(ctx.staf.WAITER.token))).status).toBe(403);
            expect((await ctx.http().get('/midtrans/transaksi').set(auth(p.token))).status).toBe(403);
            expect((await ctx.http().get('/midtrans/transaksi')).status).toBe(401);
        });

        it('pembayaran Midtrans tidak merusak laporan keuangan & alur manual (Pembayaran online ikut tercatat)', async () => {
            const p = await pesanBaru();
            await bayar(p);
            const t = (await transaksiTerakhir(p.id))!;
            await webhook(buatNotifikasi(t.midtransOrderId, 58000, 'settlement'));
            const hariIni = new Date().toISOString().slice(0, 10);
            const lap = await ctx.http().get(`/laporan?jenis=harian&tanggal=${hariIni}`).set(auth(ctx.staf.KEPALA_TOKO.token));
            expect(lap.status).toBe(200);
            expect(JSON.stringify(lap.body)).toBeTruthy();
            const riwayat = await ctx.http().get('/pembayaran').set(auth(ctx.staf.KASIR.token));
            expect(riwayat.body.some((x: any) => x.orderId === p.id && x.metode === 'MIDTRANS_QRIS')).toBe(true);
        });
    });
});
