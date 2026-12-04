/**
 * Menjalankan backend UJI (database = DATABASE_URL_TEST) lengkap dengan data contoh, agar frontend dapat
 * diuji penuh (React asli <-> backend asli <-> PostgreSQL <-> Socket.IO) tanpa internet:
 *   - Midtrans digantikan klien palsu (tidak memanggil internet; signature tetap diverifikasi kode asli);
 *   - data uji (staf 4 role, meja, menu) dibuat otomatis dan dihapus saat server dihentikan (Ctrl+C).
 * Fixture ditulis ke E2E_FIXTURE_PATH (default /tmp/restozen-e2e-fixture.json).
 *
 * Pemakaian:  DATABASE_URL_TEST=postgresql://... npm run e2e:serve
 * Lalu (terminal lain, di folder frontend):  INTEGRATION_FIXTURE=/tmp/restozen-e2e-fixture.json npm run test:integration
 */
import { writeFileSync } from 'fs';
import { PASSWORD_STAF, SERVER_KEY, mulaiKonteks } from './helpers/e2e-app';

async function main() {
    if (!process.env.DATABASE_URL_TEST) {
        throw new Error('Set DATABASE_URL_TEST (database terpisah untuk pengujian).');
    }
    const ctx = await mulaiKonteks();
    const meja = await ctx.buatMeja('FE1');
    const nasi = await ctx.buatMenu('Nasi Goreng', 25000, { kategori: 'MAKANAN', deskripsi: 'Nasi goreng spesial' });
    const esTeh = await ctx.buatMenu('Es Teh', 8000, { kategori: 'MINUMAN' });
    const habis = await ctx.buatMenu('Menu Habis', 30000, { tersedia: false });

    const fixture = {
        baseUrl: ctx.baseUrl,
        tag: ctx.tag,
        serverKey: SERVER_KEY, // kunci PALSU khusus uji, dipakai untuk menandatangani notifikasi Midtrans uji
        passwordStaf: PASSWORD_STAF,
        staf: ctx.staf,
        meja,
        menu: { nasi, esTeh, habis },
    };
    const path = process.env.E2E_FIXTURE_PATH || '/tmp/restozen-e2e-fixture.json';
    writeFileSync(path, JSON.stringify(fixture, null, 2));
    // eslint-disable-next-line no-console
    console.log(`[e2e:serve] backend uji berjalan di ${ctx.baseUrl}\n[e2e:serve] fixture: ${path}\n[e2e:serve] tekan Ctrl+C untuk berhenti dan membersihkan data uji`);

    const berhenti = async () => {
        await ctx.tutup();
        process.exit(0);
    };
    process.on('SIGINT', berhenti);
    process.on('SIGTERM', berhenti);
}

main().catch((e) => {
    // eslint-disable-next-line no-console
    console.error(e);
    process.exit(1);
});
