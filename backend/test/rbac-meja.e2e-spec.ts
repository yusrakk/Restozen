import { describeE2E, mulaiKonteks, Konteks, auth, PASSWORD_STAF } from './helpers/e2e-app';

jest.setTimeout(60000);

describeE2E('Manajemen meja & QR, serta otorisasi (RBAC) endpoint lama dan baru — e2e', () => {
    let ctx: Konteks;
    let nasi: { id: string };
    let tokenPelanggan: string;
    let mejaPelanggan: { id: string; nomor: string; qrToken: string };

    beforeAll(async () => {
        ctx = await mulaiKonteks();
        nasi = await ctx.buatMenu('Nasi Goreng', 25000);
        mejaPelanggan = await ctx.buatMeja('RB0');
        tokenPelanggan = (await ctx.sesi(mejaPelanggan.qrToken, 'RBAC')).token;
    });
    afterAll(async () => ctx.tutup());

    const staf = (peran: 'KEPALA_TOKO' | 'KASIR' | 'KOKI' | 'WAITER') => auth(ctx.staf[peran].token);
    const nomor = (s: string) => `E2E-${ctx.tag}-${s}`;

    describe('CRUD meja', () => {
        it('Kepala Toko membuat meja: token QR acak 128-bit, URL menu benar, status awal kosong & aktif', async () => {
            const res = await ctx.http().post('/meja').set(staf('KEPALA_TOKO')).send({ nomor: nomor('M1'), nama: 'Teras', kapasitas: 6 });
            expect(res.status).toBe(201);
            expect(res.body).toMatchObject({ nomor: nomor('M1'), nama: 'Teras', kapasitas: 6, aktif: true, terisi: false, pesananAktif: 0 });
            expect(res.body.qrToken).toMatch(/^[A-Za-z0-9_-]{22}$/);
            expect(res.body.urlMenu).toBe(`https://resto.example.test/menu/${res.body.qrToken}`);
        });

        it('setiap meja mendapat QR UNIK (token acak, tidak berurutan)', async () => {
            const token: string[] = [];
            for (let i = 0; i < 8; i++) {
                const r = await ctx.http().post('/meja').set(staf('KEPALA_TOKO')).send({ nomor: nomor(`U${i}`) });
                expect(r.status).toBe(201);
                token.push(r.body.qrToken);
            }
            expect(new Set(token).size).toBe(8);
        });

        it('nomor meja ganda ditolak (409); input tidak valid ditolak (400)', async () => {
            await ctx.http().post('/meja').set(staf('KEPALA_TOKO')).send({ nomor: nomor('D1') });
            expect((await ctx.http().post('/meja').set(staf('KEPALA_TOKO')).send({ nomor: nomor('D1') })).status).toBe(409);
            expect((await ctx.http().post('/meja').set(staf('KEPALA_TOKO')).send({ nomor: '' })).status).toBe(400);
            expect((await ctx.http().post('/meja').set(staf('KEPALA_TOKO')).send({ nomor: nomor('X'), kapasitas: 0 })).status).toBe(400);
            expect((await ctx.http().post('/meja').set(staf('KEPALA_TOKO')).send({ nomor: nomor('X'), aktif: 'ya' })).status).toBe(400);
        });

        it('hanya Kepala Toko yang boleh menulis; semua staf boleh membaca; pelanggan/anonim ditolak', async () => {
            for (const peran of ['KASIR', 'KOKI', 'WAITER'] as const) {
                expect((await ctx.http().post('/meja').set(staf(peran)).send({ nomor: nomor('Z') })).status).toBe(403);
                expect((await ctx.http().get('/meja').set(staf(peran))).status).toBe(200);
            }
            expect((await ctx.http().post('/meja').set(auth(tokenPelanggan)).send({ nomor: nomor('Z') })).status).toBe(403);
            expect((await ctx.http().get('/meja').set(auth(tokenPelanggan))).status).toBe(403);
            expect((await ctx.http().get('/meja')).status).toBe(401);
            expect((await ctx.http().post('/meja').send({ nomor: nomor('Z') })).status).toBe(401);
        });

        it('detail & ubah data meja; nomor ganda 409; meja tidak ada 404', async () => {
            const a = (await ctx.http().post('/meja').set(staf('KEPALA_TOKO')).send({ nomor: nomor('E1') })).body;
            const b = (await ctx.http().post('/meja').set(staf('KEPALA_TOKO')).send({ nomor: nomor('E2') })).body;
            expect((await ctx.http().get(`/meja/${a.id}`).set(staf('WAITER'))).body.nomor).toBe(nomor('E1'));
            const upd = await ctx.http().patch(`/meja/${a.id}`).set(staf('KEPALA_TOKO')).send({ nama: 'VIP', kapasitas: 10 });
            expect(upd.body).toMatchObject({ nama: 'VIP', kapasitas: 10, qrToken: a.qrToken });
            expect((await ctx.http().patch(`/meja/${a.id}`).set(staf('KEPALA_TOKO')).send({ nomor: b.nomor })).status).toBe(409);
            expect((await ctx.http().get('/meja/tidak-ada').set(staf('KEPALA_TOKO'))).status).toBe(404);
            expect((await ctx.http().patch('/meja/tidak-ada').set(staf('KEPALA_TOKO')).send({ nama: 'x' })).status).toBe(404);
        });

        it('meja dengan pesanan aktif: status "terisi", tidak dapat dinonaktifkan; setelah DIBAYAR dapat dinonaktifkan', async () => {
            const m = (await ctx.http().post('/meja').set(staf('KEPALA_TOKO')).send({ nomor: nomor('A1') })).body;
            const { token } = await ctx.sesi(m.qrToken, 'Aktif');
            const pesan = await ctx.http().post('/pelanggan/pesanan').set(auth(token)).send({ tokenMeja: m.qrToken, items: [{ productId: nasi.id, quantity: 1 }] });
            expect(pesan.status).toBe(201);

            const detail = (await ctx.http().get(`/meja/${m.id}`).set(staf('KASIR'))).body;
            expect(detail).toMatchObject({ terisi: true, pesananAktif: 1 });
            const tolak = await ctx.http().patch(`/meja/${m.id}`).set(staf('KEPALA_TOKO')).send({ aktif: false });
            expect(tolak.status).toBe(409);
            expect(tolak.body.message).toMatch(/pesanan aktif/i);

            await ctx.http().patch(`/pesanan/${pesan.body.id}`).set(staf('KOKI')).send({ status: 'SELESAI' });
            await ctx.http().post('/pembayaran').set(staf('KASIR')).send({ idPesanan: pesan.body.id, metode: 'CASH', jumlah: 25000 });
            expect((await ctx.http().get(`/meja/${m.id}`).set(staf('KASIR'))).body).toMatchObject({ terisi: false, pesananAktif: 0 });
            const ok = await ctx.http().patch(`/meja/${m.id}`).set(staf('KEPALA_TOKO')).send({ aktif: false });
            expect(ok.status).toBe(200);
            expect(ok.body.aktif).toBe(false);
            // meja nonaktif: QR tidak dapat dipakai; diaktifkan kembali -> dapat dipakai lagi
            expect((await ctx.http().post('/pelanggan/sesi').send({ tokenMeja: m.qrToken })).status).toBe(403);
            await ctx.http().patch(`/meja/${m.id}`).set(staf('KEPALA_TOKO')).send({ aktif: true });
            expect((await ctx.http().post('/pelanggan/sesi').send({ tokenMeja: m.qrToken })).status).toBe(200);
        });

        it('hapus meja: ditolak bila punya riwayat pesanan (409), berhasil bila belum pernah dipakai', async () => {
            const dipakai = (await ctx.http().post('/meja').set(staf('KEPALA_TOKO')).send({ nomor: nomor('H1') })).body;
            const { token } = await ctx.sesi(dipakai.qrToken, 'Hapus');
            await ctx.http().post('/pelanggan/pesanan').set(auth(token)).send({ tokenMeja: dipakai.qrToken, items: [{ productId: nasi.id, quantity: 1 }] });
            const tolak = await ctx.http().delete(`/meja/${dipakai.id}`).set(staf('KEPALA_TOKO'));
            expect(tolak.status).toBe(409);
            expect(tolak.body.message).toMatch(/riwayat pesanan/i);
            expect(await ctx.prisma.meja.findUnique({ where: { id: dipakai.id } })).not.toBeNull();

            const kosong = (await ctx.http().post('/meja').set(staf('KEPALA_TOKO')).send({ nomor: nomor('H2') })).body;
            expect((await ctx.http().delete(`/meja/${kosong.id}`).set(staf('WAITER'))).status).toBe(403);
            expect((await ctx.http().delete(`/meja/${kosong.id}`).set(staf('KEPALA_TOKO'))).status).toBe(200);
            expect((await ctx.http().get(`/meja/${kosong.id}`).set(staf('KEPALA_TOKO'))).status).toBe(404);
        });

        it('regenerasi QR: token lama tidak berlaku, token baru berlaku, pesanan historis & nomor meja tetap utuh (juga setelah meja diganti nomor)', async () => {
            const m = (await ctx.http().post('/meja').set(staf('KEPALA_TOKO')).send({ nomor: nomor('G1') })).body;
            const { token } = await ctx.sesi(m.qrToken, 'Regen');
            const pesan = await ctx.http().post('/pelanggan/pesanan').set(auth(token)).send({ tokenMeja: m.qrToken, items: [{ productId: nasi.id, quantity: 2 }] });
            expect(pesan.status).toBe(201);

            expect((await ctx.http().post('/meja/' + m.id + '/regenerasi-qr').set(staf('WAITER'))).status).toBe(403);
            const regen = await ctx.http().post(`/meja/${m.id}/regenerasi-qr`).set(staf('KEPALA_TOKO'));
            expect(regen.status).toBe(201);
            expect(regen.body.qrToken).not.toBe(m.qrToken);
            expect(regen.body.urlMenu).toContain(regen.body.qrToken);

            expect((await ctx.http().post('/pelanggan/sesi').send({ tokenMeja: m.qrToken })).status).toBe(404); // QR lama mati
            expect((await ctx.http().post('/pelanggan/sesi').send({ tokenMeja: regen.body.qrToken })).status).toBe(200);
            // QR lama juga tidak bisa dipakai untuk memesan walau pelanggan sudah punya sesi
            const lama = await ctx.http().post('/pelanggan/pesanan').set(auth(token)).send({ tokenMeja: m.qrToken, items: [{ productId: nasi.id, quantity: 1 }] });
            expect(lama.status).toBe(404);

            // pesanan historis tidak berubah
            const row = await ctx.prisma.pesanan.findUnique({ where: { id: pesan.body.id } });
            expect(row).toMatchObject({ mejaId: m.id, mejaNomor: nomor('G1'), totalHarga: 50000 });
            // mengganti nomor meja tidak mengubah salinan nomor pada pesanan lama
            await ctx.http().patch(`/meja/${m.id}`).set(staf('KEPALA_TOKO')).send({ nomor: nomor('G1-baru') });
            expect((await ctx.prisma.pesanan.findUnique({ where: { id: pesan.body.id } }))!.mejaNomor).toBe(nomor('G1'));
            expect((await ctx.http().get(`/pelanggan/pesanan/${pesan.body.id}`).set(auth(token))).body.mejaNomor).toBe(nomor('G1'));
        });
    });

    describe('Otorisasi endpoint internal (alur lama tetap berjalan sesuai role)', () => {
        const internal = [
            ['GET', '/pesanan'], ['GET', '/menu'], ['GET', '/karyawan'], ['GET', '/pembayaran'],
            ['GET', '/stok-bahan'], ['GET', '/resep'], ['GET', '/laporan?jenis=harian&tanggal=2026-01-01'],
            ['POST', '/pesanan'], ['PATCH', '/pesanan/x'], ['DELETE', '/pesanan/x'], ['POST', '/pembayaran'],
            ['POST', '/menu'], ['POST', '/karyawan'], ['POST', '/stok-bahan'], ['GET', '/midtrans/transaksi'],
        ] as const;

        it.each(internal)('tanpa token: %s %s → 401', async (metode, path) => {
            const res = await (ctx.http() as any)[metode.toLowerCase()](path).send({});
            expect(res.status).toBe(401);
        });

        it.each(internal)('token PELANGGAN: %s %s → 403 (pelanggan tidak punya akses internal)', async (metode, path) => {
            const res = await (ctx.http() as any)[metode.toLowerCase()](path).set(auth(tokenPelanggan)).send({});
            expect(res.status).toBe(403);
        });

        it.each([
            // [metode, path, peran, status yang diharapkan]
            ['GET', '/menu', 'WAITER', 200], ['GET', '/menu', 'KOKI', 200], ['GET', '/menu', 'KASIR', 200], ['GET', '/menu', 'KEPALA_TOKO', 200],
            ['GET', '/pesanan', 'WAITER', 200], ['GET', '/pesanan', 'KOKI', 200], ['GET', '/pesanan', 'KASIR', 200], ['GET', '/pesanan', 'KEPALA_TOKO', 200],
            ['GET', '/karyawan', 'KEPALA_TOKO', 200], ['GET', '/karyawan', 'KASIR', 403], ['GET', '/karyawan', 'WAITER', 403], ['GET', '/karyawan', 'KOKI', 403],
            ['GET', '/pembayaran', 'KASIR', 200], ['GET', '/pembayaran', 'KEPALA_TOKO', 200], ['GET', '/pembayaran', 'WAITER', 403], ['GET', '/pembayaran', 'KOKI', 403],
            ['GET', '/laporan?jenis=harian&tanggal=2026-01-01', 'KEPALA_TOKO', 200], ['GET', '/laporan?jenis=harian&tanggal=2026-01-01', 'KASIR', 403],
            ['GET', '/stok-bahan', 'KOKI', 200], ['GET', '/stok-bahan', 'KEPALA_TOKO', 200], ['GET', '/resep', 'KOKI', 200], ['GET', '/resep', 'KEPALA_TOKO', 200],
            ['POST', '/menu', 'WAITER', 403], ['POST', '/menu', 'KASIR', 403], ['POST', '/menu', 'KOKI', 403],
            ['POST', '/stok-bahan', 'KOKI', 403], ['POST', '/resep', 'KASIR', 403],
            ['POST', '/pesanan', 'KASIR', 403], ['POST', '/pesanan', 'KOKI', 403],
            ['DELETE', '/pesanan/x', 'WAITER', 403], ['DELETE', '/pesanan/x', 'KASIR', 403],
            ['POST', '/pembayaran', 'WAITER', 403], ['POST', '/pembayaran', 'KOKI', 403],
            ['GET', '/midtrans/transaksi', 'WAITER', 403], ['GET', '/midtrans/transaksi', 'KOKI', 403], ['GET', '/midtrans/transaksi', 'KASIR', 200],
        ] as const)('matriks role: %s %s oleh %s → %i', async (metode, path, peran, harapan) => {
            const res = await (ctx.http() as any)[metode.toLowerCase()](path).set(staf(peran)).send({});
            expect(res.status).toBe(harapan);
        });

        it('GET /karyawan tidak pernah membocorkan hash password', async () => {
            const res = await ctx.http().get('/karyawan').set(staf('KEPALA_TOKO'));
            expect(res.status).toBe(200);
            expect(res.body.length).toBeGreaterThanOrEqual(4);
            expect(JSON.stringify(res.body)).not.toContain('"password"');
            expect(JSON.stringify(res.body)).not.toContain('$2b$');
        });

        it('akses profil: staf hanya dapat melihat/mengubah profil sendiri; tidak dapat menaikkan jabatan sendiri', async () => {
            const waiter = ctx.staf.WAITER;
            const sendiri = await ctx.http().get(`/karyawan/${waiter.id}`).set(staf('WAITER'));
            expect(sendiri.status).toBe(200);
            expect(sendiri.body.email).toBe(waiter.email);
            expect(JSON.stringify(sendiri.body)).not.toContain('"password"');
            expect((await ctx.http().get(`/karyawan/${ctx.staf.KASIR.id}`).set(staf('WAITER'))).status).toBe(403);
            expect((await ctx.http().get(`/karyawan/${waiter.id}`).set(staf('KEPALA_TOKO'))).status).toBe(200);

            expect((await ctx.http().patch(`/karyawan/${waiter.id}`).set(staf('WAITER')).send({ nama: `E2E WAITER ${ctx.tag} ubah` })).status).toBe(200);
            const naik = await ctx.http().patch(`/karyawan/${waiter.id}`).set(staf('WAITER')).send({ jabatan: 'KEPALA_TOKO' });
            expect(naik.status).toBe(403);
            expect((await ctx.prisma.karyawan.findUnique({ where: { id: waiter.id } }))!.jabatan).toBe('WAITER');
            expect((await ctx.http().patch(`/karyawan/${ctx.staf.KASIR.id}`).set(staf('WAITER')).send({ nama: 'peretas' })).status).toBe(403);
        });

        it('pendaftaran karyawan baru hanya oleh Kepala Toko (POST /karyawan & POST /auth/register)', async () => {
            const email = `baru.${ctx.tag}@e2e.test`;
            const dto = { nama: 'Karyawan Baru', jabatan: 'KASIR', email, password: PASSWORD_STAF };
            expect((await ctx.http().post('/karyawan').send(dto)).status).toBe(401);
            expect((await ctx.http().post('/karyawan').set(staf('WAITER')).send(dto)).status).toBe(403);
            expect((await ctx.http().post('/auth/register').send({ ...dto, email: `x.${ctx.tag}@e2e.test` })).status).toBe(401);
            expect((await ctx.http().post('/auth/register').set(auth(tokenPelanggan)).send({ ...dto, email: `y.${ctx.tag}@e2e.test` })).status).toBe(403);
            expect((await ctx.http().post('/auth/register').set(staf('WAITER')).send({ ...dto, email: `z.${ctx.tag}@e2e.test` })).status).toBe(403);

            const ok = await ctx.http().post('/karyawan').set(staf('KEPALA_TOKO')).send(dto);
            expect(ok.status).toBe(201);
            expect(JSON.stringify(ok.body)).not.toContain('"password"');
            // akun yang dibuat Kepala Toko dapat login
            const login = await ctx.http().post('/auth/login').send({ email, password: PASSWORD_STAF });
            expect(login.status).toBe(200);
            expect(login.body.user.jabatan).toBe('KASIR');
        });

        it('endpoint publik tetap publik: GET / , login (salah sandi 401), webhook (body kosong 400), sesi pelanggan', async () => {
            expect((await ctx.http().get('/')).status).toBe(200);
            expect((await ctx.http().post('/auth/login').send({ email: ctx.staf.WAITER.email, password: 'salah' })).status).toBe(401);
            expect((await ctx.http().post('/midtrans/notification').send({})).status).toBe(400);
            expect((await ctx.http().post('/pelanggan/sesi').send({ tokenMeja: mejaPelanggan.qrToken })).status).toBe(200);
        });
    });

    describe('Aturan perubahan status pesanan (otorisasi per-status & transisi)', () => {
        let id: string;
        beforeAll(async () => {
            const res = await ctx.http().post('/pesanan').set(staf('WAITER')).send({ waiterId: ctx.staf.WAITER.id, items: [{ productId: nasi.id, quantity: 1 }] });
            id = res.body.id;
        });
        const ubah = (peran: 'KEPALA_TOKO' | 'KASIR' | 'KOKI' | 'WAITER', status: string) => ctx.http().patch(`/pesanan/${id}`).set(staf(peran)).send({ status });

        it('role yang tidak berhak ditolak; transisi tidak valid ditolak; pesanan tidak ada → 404; status tak dikenal → 400', async () => {
            expect((await ubah('KASIR', 'SELESAI')).status).toBe(403);
            expect((await ubah('WAITER', 'SELESAI')).status).toBe(403);
            expect((await ubah('KOKI', 'DIBAYAR')).status).toBe(403);
            expect((await ubah('KASIR', 'DIBAYAR')).status).toBe(400); // belum SELESAI & belum bayar
            expect((await ubah('KOKI', 'SELESAI')).status).toBe(200);
            expect((await ubah('KOKI', 'SELESAI')).status).toBe(200); // idempoten
            expect((await ubah('KEPALA_TOKO', 'DIBUAT')).status).toBe(400); // tidak boleh mundur
            expect((await ubah('KASIR', 'DIBAYAR')).status).toBe(400); // belum ada pembayaran
            expect((await ubah('KASIR', 'LUNAS')).status).toBe(400);
            expect((await ctx.http().patch('/pesanan/tidak-ada').set(staf('KOKI')).send({ status: 'SELESAI' })).status).toBe(404);

            await ctx.http().post('/pembayaran').set(staf('KASIR')).send({ idPesanan: id, metode: 'CARD', jumlah: 25000 });
            expect((await ubah('KOKI', 'SELESAI')).status).toBe(400); // DIBAYAR tidak boleh mundur ke SELESAI
            expect((await ctx.prisma.pesanan.findUnique({ where: { id } }))!.status).toBe('DIBAYAR');
        });
    });

    describe('Menu: atribut baru untuk menu digital pelanggan', () => {
        it('Kepala Toko mengelola gambar, kategori, dan ketersediaan; pelanggan melihat perubahannya', async () => {
            const buat = await ctx.http().post('/menu').set(staf('KEPALA_TOKO')).send({
                nama: `E2E-${ctx.tag} Es Jeruk`, harga: 9000, deskripsi: 'Segar', gambarUrl: 'https://img.example.test/jeruk.jpg', kategori: 'MINUMAN', tersedia: false,
            });
            expect(buat.status).toBe(201);
            expect(buat.body).toMatchObject({ gambarUrl: 'https://img.example.test/jeruk.jpg', kategori: 'MINUMAN', tersedia: false });
            expect((await ctx.http().post('/menu').set(staf('KEPALA_TOKO')).send({ nama: `E2E-${ctx.tag} X`, harga: 1, gambarUrl: 'bukan-url' })).status).toBe(400);

            let menu = (await ctx.http().get('/pelanggan/menu').set(auth(tokenPelanggan))).body.find((m: any) => m.id === buat.body.id);
            expect(menu).toMatchObject({ tersedia: false, kategori: 'MINUMAN' });
            const toggle = await ctx.http().patch(`/menu/${buat.body.id}`).set(staf('KEPALA_TOKO')).send({ tersedia: true });
            expect(toggle.status).toBe(200);
            menu = (await ctx.http().get('/pelanggan/menu').set(auth(tokenPelanggan))).body.find((m: any) => m.id === buat.body.id);
            expect(menu.tersedia).toBe(true);
        });
    });
});
