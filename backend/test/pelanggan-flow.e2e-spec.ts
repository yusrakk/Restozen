import { describeE2E, mulaiKonteks, Konteks, auth } from './helpers/e2e-app';

jest.setTimeout(60000);

describeE2E('Alur pelanggan: QR → menu → pesanan → tracking (e2e, database nyata)', () => {
    let ctx: Konteks;
    let meja1: { id: string; nomor: string; qrToken: string };
    let mejaNonaktif: { id: string; nomor: string; qrToken: string };
    let nasi: { id: string; harga: number };
    let esTeh: { id: string; harga: number };
    let habis: { id: string };
    let tokenA: string;
    let pelangganA: string;
    let tokenB: string;
    // Token terpisah untuk tes validasi agar tidak menghabiskan batas laju (10 pesanan/menit/pelanggan) milik tokenA
    let tokenV1: string;
    let tokenV2: string;
    let tokenV3: string;

    beforeAll(async () => {
        ctx = await mulaiKonteks();
        meja1 = await ctx.buatMeja('1');
        mejaNonaktif = await ctx.buatMeja('9', false);
        nasi = await ctx.buatMenu('Nasi Goreng', 25000, { kategori: 'MAKANAN', deskripsi: 'Nasi goreng spesial' });
        esTeh = await ctx.buatMenu('Es Teh', 8000, { kategori: 'MINUMAN' });
        habis = await ctx.buatMenu('Menu Habis', 30000, { tersedia: false });
        const a = await ctx.sesi(meja1.qrToken, 'A');
        tokenA = a.token;
        pelangganA = a.pelangganId;
        tokenB = (await ctx.sesi(meja1.qrToken, 'B')).token;
        tokenV1 = (await ctx.sesi(meja1.qrToken, 'V1')).token;
        tokenV2 = (await ctx.sesi(meja1.qrToken, 'V2')).token;
        tokenV3 = (await ctx.sesi(meja1.qrToken, 'V3')).token;
    });
    afterAll(async () => ctx.tutup());

    describe('QR Code & sesi pelanggan', () => {
        it('QR valid membuka meja yang benar dan menerbitkan token PELANGGAN', async () => {
            const { res } = await ctx.sesi(meja1.qrToken, 'Cek');
            expect(res.status).toBe(200);
            expect(res.body.meja.nomor).toBe(meja1.nomor);
            expect(typeof res.body.access_token).toBe('string');
            expect(res.body.pelanggan.id).toMatch(/^[0-9a-f-]{36}$/);
        });

        it('memakai ulang identitas pelanggan yang sama bila token lama dikirim (riwayat tetap terkumpul)', async () => {
            const meja2 = await ctx.buatMeja('2');
            const { res } = await ctx.sesi(meja2.qrToken, undefined, tokenA);
            expect(res.status).toBe(200);
            expect(res.body.pelanggan.id).toBe(pelangganA);
            expect(res.body.meja.nomor).toBe(meja2.nomor);
        });

        it('QR tidak dikenal ditolak (404)', async () => {
            const res = await ctx.http().post('/pelanggan/sesi').send({ tokenMeja: 'token-ngawur-123' });
            expect(res.status).toBe(404);
        });

        it('QR milik meja nonaktif ditolak (403)', async () => {
            const res = await ctx.http().post('/pelanggan/sesi').send({ tokenMeja: mejaNonaktif.qrToken });
            expect(res.status).toBe(403);
        });

        it('field tak dikenal pada body sesi ditolak (400)', async () => {
            const res = await ctx.http().post('/pelanggan/sesi').send({ tokenMeja: meja1.qrToken, role: 'KEPALA_TOKO' });
            expect(res.status).toBe(400);
        });
    });

    describe('Menu pelanggan (dari database)', () => {
        it('pelanggan mengambil menu beserta ketersediaan', async () => {
            const res = await ctx.http().get('/pelanggan/menu').set(auth(tokenA));
            expect(res.status).toBe(200);
            const milikTes = res.body.filter((m: any) => m.nama.startsWith(`E2E-${ctx.tag}`));
            expect(milikTes).toHaveLength(3);
            const goreng = milikTes.find((m: any) => m.id === nasi.id);
            expect(goreng).toMatchObject({ harga: 25000, kategori: 'MAKANAN', tersedia: true });
            expect(milikTes.find((m: any) => m.id === habis.id).tersedia).toBe(false);
        });

        it('detail menu tersedia, menu tak dikenal 404', async () => {
            const ok = await ctx.http().get(`/pelanggan/menu/${nasi.id}`).set(auth(tokenA));
            expect(ok.status).toBe(200);
            expect(ok.body.deskripsi).toBe('Nasi goreng spesial');
            const nf = await ctx.http().get('/pelanggan/menu/tidak-ada').set(auth(tokenA));
            expect(nf.status).toBe(404);
        });

        it('tanpa token 401; token staf (bukan PELANGGAN) 403', async () => {
            expect((await ctx.http().get('/pelanggan/menu')).status).toBe(401);
            expect((await ctx.http().get('/pelanggan/menu').set(auth(ctx.staf.WAITER.token))).status).toBe(403);
        });
    });

    describe('Pembuatan pesanan oleh pelanggan', () => {
        let pesananId: string;

        it('membuat pesanan: total dihitung backend, tersimpan dengan relasi meja/pelanggan/item', async () => {
            const res = await ctx
                .http()
                .post('/pelanggan/pesanan')
                .set(auth(tokenA))
                .send({
                    tokenMeja: meja1.qrToken,
                    catatan: 'Tidak pedas',
                    items: [
                        { productId: nasi.id, quantity: 2 },
                        { productId: esTeh.id, quantity: 1 },
                    ],
                });
            expect(res.status).toBe(201);
            expect(res.body).toMatchObject({
                status: 'DIBUAT',
                sumber: 'QR_PELANGGAN',
                mejaNomor: meja1.nomor,
                totalHarga: 2 * 25000 + 8000,
                catatan: 'Tidak pedas',
                duplikat: false,
            });
            expect(res.body.items).toHaveLength(2);
            expect(res.body.pembayaran.status).toBe('BELUM_BAYAR');
            pesananId = res.body.id;

            // Verifikasi langsung di database (kesesuaian data 100%)
            const row = await ctx.prisma.pesanan.findUnique({ where: { id: pesananId }, include: { OrderItem: true } });
            expect(row).toMatchObject({
                waiterId: null,
                kokiId: null,
                mejaId: meja1.id,
                mejaNomor: meja1.nomor,
                pelangganId: pelangganA,
                sumber: 'QR_PELANGGAN',
                status: 'DIBUAT',
                totalHarga: 58000,
            });
            const byProduct = Object.fromEntries(row!.OrderItem.map((i) => [i.productId, i]));
            expect(byProduct[nasi.id]).toMatchObject({ quantity: 2, hargaSatuan: 25000 });
            expect(byProduct[esTeh.id]).toMatchObject({ quantity: 1, hargaSatuan: 8000 });
        });

        it('item yang sama digabung dan harga selalu dari database', async () => {
            const res = await ctx.http().post('/pelanggan/pesanan').set(auth(tokenA)).send({
                tokenMeja: meja1.qrToken,
                items: [
                    { productId: esTeh.id, quantity: 1 },
                    { productId: esTeh.id, quantity: 2 },
                ],
            });
            expect(res.status).toBe(201);
            expect(res.body.items).toHaveLength(1);
            expect(res.body.items[0]).toMatchObject({ quantity: 3, hargaSatuan: 8000, subtotal: 24000 });
            expect(res.body.totalHarga).toBe(24000);
        });

        it.each([
            ['totalHarga dari klien', { totalHarga: 1 }],
            ['status dari klien', { status: 'DIBAYAR' }],
            ['mejaId dari klien', { mejaId: 'x' }],
            ['pelangganId dari klien', { pelangganId: 'x' }],
        ])('menolak manipulasi: %s (400)', async (_n, extra) => {
            const res = await ctx
                .http()
                .post('/pelanggan/pesanan')
                .set(auth(tokenV1))
                .send({ tokenMeja: meja1.qrToken, items: [{ productId: nasi.id, quantity: 1 }], ...extra });
            expect(res.status).toBe(400);
        });

        it('menolak harga yang diselipkan pada item (400)', async () => {
            const res = await ctx.http().post('/pelanggan/pesanan').set(auth(tokenV1)).send({
                tokenMeja: meja1.qrToken,
                items: [{ productId: nasi.id, quantity: 1, harga: 1, hargaSatuan: 1 }],
            });
            expect(res.status).toBe(400);
        });

        it.each([
            ['keranjang kosong', { items: [] }],
            ['jumlah 0', { items: [{ productId: 'x', quantity: 0 }] }],
            ['jumlah pecahan', { items: [{ productId: 'x', quantity: 1.5 }] }],
            ['jumlah > 50', { items: [{ productId: 'x', quantity: 51 }] }],
            ['jumlah negatif', { items: [{ productId: 'x', quantity: -2 }] }],
        ])('validasi input: %s (400)', async (_n, body) => {
            const res = await ctx.http().post('/pelanggan/pesanan').set(auth(tokenV2)).send({ tokenMeja: meja1.qrToken, ...body });
            expect(res.status).toBe(400);
        });

        it('menolak menu yang tidak tersedia dan menu yang tidak ada (400)', async () => {
            const a = await ctx.http().post('/pelanggan/pesanan').set(auth(tokenV3)).send({ tokenMeja: meja1.qrToken, items: [{ productId: habis.id, quantity: 1 }] });
            expect(a.status).toBe(400);
            expect(a.body.message).toMatch(/tidak tersedia/i);
            const b = await ctx.http().post('/pelanggan/pesanan').set(auth(tokenV3)).send({ tokenMeja: meja1.qrToken, items: [{ productId: 'tidak-ada', quantity: 1 }] });
            expect(b.status).toBe(400);
        });

        it('menolak token meja tidak valid (404) / meja nonaktif (403) saat memesan', async () => {
            const items = [{ productId: nasi.id, quantity: 1 }];
            expect((await ctx.http().post('/pelanggan/pesanan').set(auth(tokenV3)).send({ tokenMeja: 'ngawur', items })).status).toBe(404);
            expect((await ctx.http().post('/pelanggan/pesanan').set(auth(tokenV3)).send({ tokenMeja: mejaNonaktif.qrToken, items })).status).toBe(403);
        });

        it('mencegah pesanan ganda: kunci idempotensi sama => pesanan yang sama', async () => {
            const kunci = `kunci-${ctx.tag}-satu`;
            const body = { tokenMeja: meja1.qrToken, items: [{ productId: nasi.id, quantity: 1 }] };
            const r1 = await ctx.http().post('/pelanggan/pesanan').set(auth(tokenA)).set('Idempotency-Key', kunci).send(body);
            const r2 = await ctx.http().post('/pelanggan/pesanan').set(auth(tokenA)).set('Idempotency-Key', kunci).send(body);
            expect(r1.status).toBe(201);
            expect(r2.status).toBe(201);
            expect(r2.body.id).toBe(r1.body.id);
            expect(r1.body.duplikat).toBe(false);
            expect(r2.body.duplikat).toBe(true);
            expect(await ctx.prisma.pesanan.count({ where: { pelangganId: pelangganA, kunciIdempotensi: kunci } })).toBe(1);
        });

        it('mencegah pesanan ganda pada request BERSAMAAN dengan kunci yang sama', async () => {
            const kunci = `kunci-${ctx.tag}-paralel`;
            const body = { tokenMeja: meja1.qrToken, items: [{ productId: esTeh.id, quantity: 1 }] };
            const hasil = await Promise.all(
                Array.from({ length: 5 }, () => ctx.http().post('/pelanggan/pesanan').set(auth(tokenB)).set('Idempotency-Key', kunci).send(body)),
            );
            hasil.forEach((r) => expect(r.status).toBe(201));
            expect(new Set(hasil.map((r) => r.body.id)).size).toBe(1);
            const pelangganB = (await ctx.prisma.pesanan.findUnique({ where: { id: hasil[0].body.id } }))!.pelangganId!;
            expect(await ctx.prisma.pesanan.count({ where: { pelangganId: pelangganB, kunciIdempotensi: kunci } })).toBe(1);
        });

        it('Idempotency-Key terlalu pendek ditolak (400)', async () => {
            const res = await ctx.http().post('/pelanggan/pesanan').set(auth(tokenV3)).set('Idempotency-Key', 'abc').send({ tokenMeja: meja1.qrToken, items: [{ productId: nasi.id, quantity: 1 }] });
            expect(res.status).toBe(400);
        });

        describe('integrasi dengan sistem internal & tracking', () => {
            it('pesanan pelanggan muncul pada sistem internal (Waiter, Koki, Kasir) tanpa membocorkan hash password', async () => {
                for (const peran of ['WAITER', 'KOKI', 'KASIR', 'KEPALA_TOKO'] as const) {
                    const res = await ctx.http().get('/pesanan').set(auth(ctx.staf[peran].token));
                    expect(res.status).toBe(200);
                    const ada = res.body.find((p: any) => p.id === pesananId);
                    expect(ada).toMatchObject({ sumber: 'QR_PELANGGAN', mejaNomor: meja1.nomor, status: 'DIBUAT', waiter: null });
                    expect(ada.OrderItem.length).toBe(2);
                    expect(JSON.stringify(res.body)).not.toContain('"password"');
                }
            });

            it('Koki memperbarui status; kokiId diambil dari akun login (bukan dari body) dan pelanggan melihat statusnya', async () => {
                const res = await ctx.http().patch(`/pesanan/${pesananId}`).set(auth(ctx.staf.KOKI.token)).send({ kokiId: 999999, status: 'SELESAI' });
                expect(res.status).toBe(200);
                expect(res.body.status).toBe('SELESAI');
                const row = await ctx.prisma.pesanan.findUnique({ where: { id: pesananId } });
                expect(row!.kokiId).toBe(ctx.staf.KOKI.id);

                const lihat = await ctx.http().get(`/pelanggan/pesanan/${pesananId}`).set(auth(tokenA));
                expect(lihat.status).toBe(200);
                expect(lihat.body.status).toBe('SELESAI');
                expect(JSON.stringify(lihat.body)).not.toMatch(/waiter|koki|password/i);
            });

            it('riwayat pesanan hanya berisi pesanan milik pelanggan tersebut', async () => {
                const a = await ctx.http().get('/pelanggan/pesanan').set(auth(tokenA));
                const b = await ctx.http().get('/pelanggan/pesanan').set(auth(tokenB));
                expect(a.status).toBe(200);
                expect(a.body.map((p: any) => p.id)).toContain(pesananId);
                expect(b.body.map((p: any) => p.id)).not.toContain(pesananId);
                expect(b.body.length).toBeGreaterThanOrEqual(1);
            });

            it('pelanggan lain TIDAK dapat melihat atau membayar pesanan milik pelanggan A (404)', async () => {
                expect((await ctx.http().get(`/pelanggan/pesanan/${pesananId}`).set(auth(tokenB))).status).toBe(404);
                expect((await ctx.http().post(`/pelanggan/pesanan/${pesananId}/bayar`).set(auth(tokenB))).status).toBe(404);
                expect((await ctx.http().post(`/pelanggan/pesanan/${pesananId}/sinkron-pembayaran`).set(auth(tokenB))).status).toBe(404);
            });
        });
    });

    describe('Waiter tetap dapat membuat pesanan manual (alur lama tidak rusak)', () => {
        it('Waiter membuat pesanan → Koki SELESAI → Kasir bayar tunai → DIBAYAR', async () => {
            const buat = await ctx.http().post('/pesanan').set(auth(ctx.staf.WAITER.token)).send({
                waiterId: ctx.staf.WAITER.id,
                kokiId: ctx.staf.KOKI.id,
                items: [{ productId: nasi.id, quantity: 1 }],
            });
            expect(buat.status).toBe(201);
            expect(buat.body).toMatchObject({ sumber: 'WAITER', status: 'DIBUAT', totalHarga: 25000, waiterId: ctx.staf.WAITER.id });
            const id = buat.body.id;

            expect((await ctx.http().patch(`/pesanan/${id}`).set(auth(ctx.staf.KOKI.token)).send({ kokiId: ctx.staf.KOKI.id, status: 'SELESAI' })).status).toBe(200);

            const bayar = await ctx.http().post('/pembayaran').set(auth(ctx.staf.KASIR.token)).send({ idPesanan: id, metode: 'CASH', jumlah: 30000 });
            expect(bayar.status).toBe(201);
            expect(bayar.body).toMatchObject({ metode: 'CASH', jumlah: 30000, kembalian: 5000 });
            // Frontend lama mengirim PATCH DIBAYAR sekali lagi setelah POST /pembayaran: harus tetap sukses (idempoten)
            const ulang = await ctx.http().patch(`/pesanan/${id}`).set(auth(ctx.staf.KASIR.token)).send({ status: 'DIBAYAR' });
            expect(ulang.status).toBe(200);
            expect((await ctx.prisma.pesanan.findUnique({ where: { id } }))!.status).toBe('DIBAYAR');

            const riwayat = await ctx.http().get('/pembayaran').set(auth(ctx.staf.KASIR.token));
            expect(riwayat.body.some((p: any) => p.orderId === id)).toBe(true);
        });

        it('pesanan Waiter dapat dihubungkan dengan meja aktif (opsional) dan menyimpan salinan nomor meja', async () => {
            const res = await ctx.http().post('/pesanan').set(auth(ctx.staf.WAITER.token)).send({
                waiterId: ctx.staf.WAITER.id,
                mejaId: meja1.id,
                items: [{ productId: esTeh.id, quantity: 1 }],
            });
            expect(res.status).toBe(201);
            expect(res.body).toMatchObject({ mejaId: meja1.id, mejaNomor: meja1.nomor, sumber: 'WAITER' });
            const nonaktif = await ctx.http().post('/pesanan').set(auth(ctx.staf.WAITER.token)).send({
                waiterId: ctx.staf.WAITER.id,
                mejaId: mejaNonaktif.id,
                items: [{ productId: esTeh.id, quantity: 1 }],
            });
            expect(nonaktif.status).toBe(400);
        });
    });

    describe('Batas laju (rate limit) pembuatan pesanan', () => {
        it('permintaan berlebihan dari satu pelanggan dibatasi (429)', async () => {
            const { token } = await ctx.sesi(meja1.qrToken, 'Spammer');
            const body = { tokenMeja: meja1.qrToken, items: [{ productId: esTeh.id, quantity: 1 }] };
            const statuses: number[] = [];
            for (let i = 0; i < 12; i++) {
                statuses.push((await ctx.http().post('/pelanggan/pesanan').set(auth(token)).send(body)).status);
            }
            expect(statuses.slice(0, 10).every((s) => s === 201)).toBe(true);
            expect(statuses.slice(10)).toEqual([429, 429]);
        });
    });
});
