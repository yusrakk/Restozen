/**
 * Helper test e2e (integrasi) — memakai database PostgreSQL SUNGGUHAN.
 *
 * PENTING: gunakan database TERPISAH untuk pengujian (mis. branch NeonDB khusus test atau
 * database lokal). Tes memakai DATABASE_URL_TEST, dan HANYA menghapus baris yang dibuatnya sendiri
 * (ditandai tag acak unik per run) — tidak pernah mengosongkan tabel / reset database.
 *
 * Penyiapan: lihat bagian "Menjalankan test e2e" pada docs/PANDUAN_PENGEMBANGAN.md.
 */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import * as request from 'supertest';
import { Jabatan } from '@prisma/client';

// Wajib sebelum modul aplikasi dibuat: arahkan Prisma ke database TEST
if (process.env.DATABASE_URL_TEST) {
    process.env.DATABASE_URL = process.env.DATABASE_URL_TEST;
}
process.env.JWT_SECRET = process.env.JWT_SECRET || 'e2e-jwt-secret-bukan-rahasia-asli';
process.env.CUSTOMER_APP_URL = 'https://resto.example.test';
process.env.MIDTRANS_SERVER_KEY = 'SB-Mid-server-E2E-KEY-PALSU';
process.env.MIDTRANS_CLIENT_KEY = 'SB-Mid-client-E2E-KEY-PALSU';
process.env.MIDTRANS_IS_PRODUCTION = 'false';
process.env.MIDTRANS_VERIFY_WITH_STATUS_API = 'false';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { PrismaService } from '../../src/prisma/prisma.service';
import { MidtransApiError, MidtransClient } from '../../src/midtrans/midtrans.client';
import { hitungSignature, signatureValid } from '../../src/midtrans/midtrans.mapper';

export const SERVER_KEY = process.env.MIDTRANS_SERVER_KEY as string;
export const CLIENT_KEY = process.env.MIDTRANS_CLIENT_KEY as string;
export const PASSWORD_STAF = 'Passw0rd!e2e';

/** True bila database uji tersedia. Bila tidak, suite e2e dilewati dengan peringatan jelas. */
export const E2E_AKTIF = Boolean(process.env.DATABASE_URL_TEST);
// `describe` hanya ada saat dijalankan oleh Jest (helper ini juga dipakai test/serve-e2e.ts di luar Jest)
export const describeE2E: jest.Describe =
    typeof describe === 'undefined' ? (undefined as unknown as jest.Describe) : E2E_AKTIF ? describe : describe.skip;
if (!E2E_AKTIF && typeof describe !== 'undefined') {
    // eslint-disable-next-line no-console
    console.warn('[e2e] DATABASE_URL_TEST belum diatur — suite e2e DILEWATI. Lihat docs/PANDUAN_PENGEMBANGAN.md.');
}

/** Pengganti MidtransClient: tidak menghubungi internet, signature diverifikasi dengan kode ASLI. */
export class FakeMidtransClient {
    isConfigured = true;
    clientKey = CLIENT_KEY;
    isProduction = false;
    snapJsUrl = 'https://app.sandbox.midtrans.com/snap/snap.js';
    snapRequests: any[] = [];
    cancelled: string[] = [];
    statusMap = new Map<string, any>();

    verifySignature(data: any) {
        return signatureValid(data, SERVER_KEY);
    }
    async createSnapTransaction(body: any) {
        this.snapRequests.push(body);
        const id = body.transaction_details.order_id;
        return { token: `snap-token-${id}`, redirect_url: `https://app.sandbox.midtrans.com/snap/v4/redirection/${id}` };
    }
    async getStatus(orderId: string) {
        const s = this.statusMap.get(orderId);
        if (!s) throw new MidtransApiError('Transaction does not exist', 404);
        return s;
    }
    async cancel(orderId: string) {
        this.cancelled.push(orderId);
        return {};
    }
}

/** Membuat notifikasi Midtrans yang SAH (signature dihitung dengan server key uji). */
export function buatNotifikasi(
    orderId: string,
    gross: number,
    transactionStatus: string,
    extra: Record<string, unknown> = {},
    serverKey: string = SERVER_KEY,
) {
    const kode: Record<string, string> = { settlement: '200', capture: '200', pending: '201', expire: '407', cancel: '202', deny: '202' };
    const status_code = kode[transactionStatus] ?? '200';
    const gross_amount = gross.toFixed(2);
    return {
        order_id: orderId,
        status_code,
        gross_amount,
        transaction_status: transactionStatus,
        transaction_id: `trx-${randomBytes(6).toString('hex')}`,
        payment_type: 'qris',
        fraud_status: 'accept',
        transaction_time: '2026-10-13 10:00:00',
        settlement_time: transactionStatus === 'settlement' ? '2026-10-13 10:01:00' : undefined,
        signature_key: hitungSignature(orderId, status_code, gross_amount, serverKey),
        ...extra,
    };
}

type Peran = 'KEPALA_TOKO' | 'KASIR' | 'KOKI' | 'WAITER';

export interface Konteks {
    app: INestApplication;
    prisma: PrismaService;
    fake: FakeMidtransClient;
    tag: string;
    baseUrl: string;
    staf: Record<Peran, { id: number; token: string; email: string }>;
    http: () => ReturnType<typeof request>;
    buatMeja: (nomor: string, aktif?: boolean) => Promise<{ id: string; nomor: string; qrToken: string }>;
    buatMenu: (nama: string, harga: number, extra?: Record<string, unknown>) => Promise<{ id: string; nama: string; harga: number }>;
    sesi: (qrToken: string, nama?: string, bearer?: string) => Promise<{ token: string; pelangganId: string; res: request.Response }>;
    tutup: () => Promise<void>;
}

export async function mulaiKonteks(): Promise<Konteks> {
    const fake = new FakeMidtransClient();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(MidtransClient)
        .useValue(fake)
        .compile();

    const app = moduleRef.createNestApplication();
    configureApp(app);
    await app.listen(0);
    const prisma = app.get(PrismaService);
    const tag = randomBytes(3).toString('hex');
    const server = app.getHttpServer();
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const http = () => request(server);

    // Akun staf uji (4 role) + login lewat API sungguhan
    const hash = await bcrypt.hash(PASSWORD_STAF, 4);
    const staf = {} as Konteks['staf'];
    for (const jabatan of ['KEPALA_TOKO', 'KASIR', 'KOKI', 'WAITER'] as Peran[]) {
        const email = `${jabatan.toLowerCase()}.${tag}@e2e.test`;
        const k = await prisma.karyawan.create({
            data: { nama: `E2E ${jabatan} ${tag}`, jabatan: jabatan as Jabatan, email, password: hash },
        });
        const res = await http().post('/auth/login').send({ email, password: PASSWORD_STAF });
        staf[jabatan] = { id: k.id, token: res.body.access_token, email };
    }

    const buatMeja: Konteks['buatMeja'] = async (nomor, aktif = true) => {
        const m = await prisma.meja.create({
            data: { nomor: `E2E-${tag}-${nomor}`, aktif, qrToken: randomBytes(16).toString('base64url') },
        });
        return { id: m.id, nomor: m.nomor, qrToken: m.qrToken };
    };
    const buatMenu: Konteks['buatMenu'] = async (nama, harga, extra = {}) => {
        const p = await prisma.produk.create({ data: { nama: `E2E-${tag} ${nama}`, harga, ...extra } });
        return { id: p.id, nama: p.nama, harga: p.harga };
    };
    const sesi: Konteks['sesi'] = async (qrToken, nama, bearer) => {
        const req = http().post('/pelanggan/sesi');
        if (bearer) req.set('Authorization', `Bearer ${bearer}`);
        const res = await req.send({ tokenMeja: qrToken, ...(nama ? { nama: `Tamu-${tag} ${nama}` } : {}) });
        return { token: res.body?.access_token, pelangganId: res.body?.pelanggan?.id, res };
    };

    const tutup = async () => {
        try {
            const mejaIds = (await prisma.meja.findMany({ where: { nomor: { startsWith: `E2E-${tag}` } }, select: { id: true } })).map((m) => m.id);
            const pelangganIds = (await prisma.pelanggan.findMany({ where: { nama: { startsWith: `Tamu-${tag}` } }, select: { id: true } })).map((p) => p.id);
            const stafIds = Object.values(staf).map((s) => s.id);
            const pesananIds = (
                await prisma.pesanan.findMany({
                    where: { OR: [{ mejaId: { in: mejaIds } }, { pelangganId: { in: pelangganIds } }, { waiterId: { in: stafIds } }, { kokiId: { in: stafIds } }] },
                    select: { id: true },
                })
            ).map((p) => p.id);
            await prisma.transaksiMidtrans.deleteMany({ where: { pesananId: { in: pesananIds } } });
            await prisma.pembayaran.deleteMany({ where: { orderId: { in: pesananIds } } });
            await prisma.pesanan.deleteMany({ where: { id: { in: pesananIds } } }); // order_item ikut terhapus (cascade)
            await prisma.pelanggan.deleteMany({ where: { id: { in: pelangganIds } } });
            await prisma.meja.deleteMany({ where: { id: { in: mejaIds } } });
            await prisma.produk.deleteMany({ where: { nama: { startsWith: `E2E-${tag}` } } });
            await prisma.karyawan.deleteMany({ where: { email: { endsWith: `.${tag}@e2e.test` } } });
        } catch (error) {
            // eslint-disable-next-line no-console
            console.warn('[e2e] pembersihan data uji sebagian gagal:', (error as Error).message);
        }
        await app.close();
    };

    return { app, prisma, fake, tag, baseUrl, staf, http, buatMeja, buatMenu, sesi, tutup };
}

export const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
