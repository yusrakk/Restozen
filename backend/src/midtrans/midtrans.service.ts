import {
    BadGatewayException,
    BadRequestException,
    ConflictException,
    ForbiddenException,
    Injectable,
    Logger,
    NotFoundException,
    Optional,
    ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, StatusTransaksi } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeService } from '../realtime/realtime.service';
import { MidtransApiError, MidtransClient, SnapTransactionRequest } from './midtrans.client';
import {
    MidtransStatusData,
    parseGrossAmount,
    parseWaktuMidtrans,
    petaStatusMidtrans,
    transisiDiizinkan,
} from './midtrans.mapper';

export interface HasilPenerapan {
    diterapkan: boolean;
    alasan?: 'duplikat' | 'transisi_diabaikan' | 'status_tidak_dikenal';
    statusTransaksi: StatusTransaksi;
    pesananId: string;
    pelangganId?: string | null;
    pesananBerubah?: boolean;
    batalRemote?: string[];
    sumber?: string;
    mejaNomor?: string | null;
}

const UMUR_MAKS_TOKEN_MS = 20 * 60 * 60 * 1000; // token Snap berlaku 24 jam; pakai ulang maks 20 jam

// Transaksi interaktif ke database jarak jauh (mis. NeonDB serverless) diberi batas waktu yang longgar
const OPSI_TRANSAKSI = { maxWait: 10_000, timeout: 20_000 };

@Injectable()
export class MidtransService {
    private readonly logger = new Logger(MidtransService.name);

    constructor(
        private readonly prisma: PrismaService,
        private readonly client: MidtransClient,
        private readonly config: ConfigService,
        @Optional() private readonly realtime?: RealtimeService,
    ) { }

    get aktif(): boolean {
        return this.client.isConfigured;
    }

    /** Konfigurasi yang AMAN dikirim ke browser (client key bersifat publik; server key tidak pernah). */
    konfigurasiPublik() {
        return {
            aktif: this.client.isConfigured,
            clientKey: this.client.isConfigured ? this.client.clientKey : null,
            snapJsUrl: this.client.snapJsUrl,
            isProduction: this.client.isProduction,
        };
    }

    private pastikanTerkonfigurasi() {
        if (!this.client.isConfigured) {
            throw new ServiceUnavailableException(
                'Pembayaran digital belum dikonfigurasi. Silakan bayar di kasir.',
            );
        }
    }

    private get appUrl(): string {
        return (this.config.get<string>('CUSTOMER_APP_URL') ?? 'http://localhost:5173').replace(/\/+$/, '');
    }

    private get verifikasiViaApi(): boolean {
        return String(this.config.get<string>('MIDTRANS_VERIFY_WITH_STATUS_API') ?? 'true').toLowerCase() !== 'false';
    }

    private buatOrderId(pesananId: string): string {
        // Aturan Midtrans: maks 50 karakter, hanya huruf/angka/-/_/~/. ; harus unik per transaksi
        return `RZ-${pesananId.replace(/-/g, '').slice(0, 12)}-${randomBytes(4).toString('hex')}`;
    }

    private muatPesanan(pesananId: string) {
        return this.prisma.pesanan.findUnique({
            where: { id: pesananId },
            include: {
                OrderItem: { include: { product: true } },
                Pembayaran: true,
                TransaksiMidtrans: { orderBy: { createdAt: 'desc' } },
            },
        });
    }

    private hasilSnap(t: {
        id: string;
        midtransOrderId: string;
        snapToken: string | null;
        redirectUrl: string | null;
        grossAmount: number;
        status: StatusTransaksi;
    }) {
        return {
            transaksiId: t.id,
            midtransOrderId: t.midtransOrderId,
            snapToken: t.snapToken,
            redirectUrl: t.redirectUrl,
            grossAmount: t.grossAmount,
            status: t.status,
        };
    }

    /**
     * Membuat transaksi Snap baru untuk pesanan, atau melanjutkan percobaan yang masih menunggu.
     * Nominal SELALU dihitung ulang dari item pesanan di database (bukan dari request frontend).
     */
    async buatAtauLanjutkanTransaksi(pesananId: string, namaPelanggan?: string | null) {
        this.pastikanTerkonfigurasi();

        let pesanan = await this.muatPesanan(pesananId);
        if (!pesanan) throw new NotFoundException('Pesanan tidak ditemukan');
        if (pesanan.Pembayaran.length > 0) throw new ConflictException('Pesanan ini sudah dibayar');

        // 1) Percobaan yang masih MENUNGGU disinkronkan dulu (webhook bisa tertunda / tidak terjangkau saat dev lokal)
        for (const t of pesanan.TransaksiMidtrans.filter((x) => x.status === 'MENUNGGU')) {
            await this.sinkronSatu(t.id, t.midtransOrderId).catch((e) =>
                this.logger.warn(`Sinkron ${t.midtransOrderId} dilewati: ${(e as Error).message}`),
            );
        }
        pesanan = await this.muatPesanan(pesananId);
        if (!pesanan) throw new NotFoundException('Pesanan tidak ditemukan');
        if (pesanan.Pembayaran.length > 0) throw new ConflictException('Pesanan ini sudah dibayar');

        // 2) Lanjutkan percobaan MENUNGGU yang token Snap-nya masih segar
        const lanjut = pesanan.TransaksiMidtrans.find(
            (x) =>
                x.status === 'MENUNGGU' &&
                x.snapToken &&
                Date.now() - new Date(x.createdAt).getTime() < UMUR_MAKS_TOKEN_MS,
        );
        if (lanjut) return this.hasilSnap(lanjut);

        // 3) Buat transaksi baru; gross_amount harus sama dengan jumlah item_details
        const items = pesanan.OrderItem.map((i) => ({
            id: String(i.productId).slice(0, 50),
            price: Math.round(i.hargaSatuan),
            quantity: i.quantity,
            name: String(i.product?.nama ?? 'Menu').slice(0, 50),
        }));
        const gross = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
        if (items.length === 0 || gross <= 0) {
            throw new BadRequestException('Total pesanan tidak valid untuk pembayaran digital');
        }

        const midtransOrderId = this.buatOrderId(pesanan.id);
        const body: SnapTransactionRequest = {
            transaction_details: { order_id: midtransOrderId, gross_amount: gross },
            item_details: items,
            customer_details: { first_name: (namaPelanggan || 'Pelanggan').slice(0, 100) },
            callbacks: { finish: `${this.appUrl}/pesanan/${pesanan.id}` },
        };

        let snap;
        try {
            snap = await this.client.createSnapTransaction(body);
        } catch (error) {
            const detail = error instanceof MidtransApiError ? ` (HTTP ${error.httpStatus})` : '';
            throw new BadGatewayException(
                `Gagal membuat transaksi pembayaran${detail}. Silakan coba lagi atau bayar di kasir.`,
            );
        }

        const transaksi = await this.prisma.transaksiMidtrans.create({
            data: {
                pesananId: pesanan.id,
                midtransOrderId,
                snapToken: snap.token,
                redirectUrl: snap.redirect_url,
                grossAmount: gross,
            },
        });
        this.realtime?.emitPembayaranDiperbarui({
            pesananId: pesanan.id,
            statusTransaksi: transaksi.status,
            pelangganId: pesanan.pelangganId,
        });
        return this.hasilSnap(transaksi);
    }

    /** Mengambil status dari Midtrans; null bila transaksi belum ada di Midtrans (pelanggan belum memilih metode bayar). */
    private async ambilStatusRemote(orderId: string): Promise<MidtransStatusData | null> {
        try {
            const data = await this.client.getStatus(orderId);
            if (!data || String((data as any).status_code) === '404' || !data.transaction_status) return null;
            return data as MidtransStatusData;
        } catch (error) {
            if (error instanceof MidtransApiError && error.httpStatus === 404) return null;
            throw error;
        }
    }

    private async sinkronSatu(transaksiId: string, midtransOrderId: string) {
        const data = await this.ambilStatusRemote(midtransOrderId);
        if (!data) return null;
        return this.terapkanStatus(transaksiId, data);
    }

    /**
     * Sinkronisasi manual (server-to-server) status pembayaran sebuah pesanan. Dipakai saat webhook
     * belum/tidak dapat sampai (mis. pengembangan di localhost). Mengembalikan false bila Midtrans
     * tidak dapat dihubungi — tidak pernah mengubah status berdasarkan klaim dari browser.
     */
    async sinkronkanPesanan(pesananId: string): Promise<boolean> {
        if (!this.client.isConfigured) return false;
        const daftar = await this.prisma.transaksiMidtrans.findMany({
            where: { pesananId, status: StatusTransaksi.MENUNGGU },
        });
        try {
            for (const t of daftar) {
                await this.sinkronSatu(t.id, t.midtransOrderId);
            }
            return true;
        } catch (error) {
            this.logger.warn(`Sinkron status pembayaran gagal: ${(error as Error).message}`);
            return false;
        }
    }

    /** Menangani HTTP notification (webhook) Midtrans. Aman diulang (idempoten). */
    async tanganiNotifikasi(body: Partial<MidtransStatusData>) {
        if (!this.client.isConfigured) {
            throw new ServiceUnavailableException('Midtrans belum dikonfigurasi');
        }
        if (
            !body ||
            !body.order_id ||
            !body.status_code ||
            body.gross_amount === undefined ||
            !body.signature_key
        ) {
            throw new BadRequestException('Payload notifikasi tidak lengkap');
        }
        if (!this.client.verifySignature(body)) {
            this.logger.warn(`Notifikasi Midtrans ditolak: signature tidak valid (order_id=${body.order_id})`);
            throw new ForbiddenException('Signature tidak valid');
        }

        const transaksi = await this.prisma.transaksiMidtrans.findUnique({
            where: { midtransOrderId: String(body.order_id) },
        });
        if (!transaksi) {
            // Termasuk tombol "Test notification" di dashboard Midtrans: dibalas 200 agar tidak di-retry terus-menerus
            this.logger.warn(`Notifikasi untuk order_id tidak dikenal diabaikan: ${body.order_id}`);
            return { ok: true, diabaikan: 'order_id tidak dikenal' };
        }

        // Praktik terbaik Midtrans: pastikan status lewat Get Status API (server-to-server)
        let data = body as MidtransStatusData;
        if (this.verifikasiViaApi) {
            try {
                const remote = await this.ambilStatusRemote(transaksi.midtransOrderId);
                if (remote) data = remote;
            } catch {
                throw new ServiceUnavailableException(
                    'Verifikasi status ke Midtrans gagal; notifikasi akan dikirim ulang oleh Midtrans',
                );
            }
        }

        const hasil = await this.terapkanStatus(transaksi.id, data);
        return {
            ok: true,
            diterapkan: hasil.diterapkan,
            alasan: hasil.alasan ?? null,
            statusTransaksi: hasil.statusTransaksi,
        };
    }

    /**
     * Inti pembaruan status pembayaran. Idempoten dan aman terhadap notifikasi ganda/tidak berurutan:
     * baris transaksi dikunci (FOR UPDATE), nominal & order_id divalidasi terhadap data server,
     * transisi status dibatasi, dan Pembayaran dibuat paling banyak satu kali per pesanan.
     */
    async terapkanStatus(transaksiId: string, data: MidtransStatusData): Promise<HasilPenerapan> {
        const { status: statusBaru, catatan } = petaStatusMidtrans(data.transaction_status, data.fraud_status);
        const gross = parseGrossAmount(data.gross_amount);

        const hasil = await this.prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM transaksi_midtrans WHERE id = ${transaksiId} FOR UPDATE`;
            const t = await tx.transaksiMidtrans.findUnique({
                where: { id: transaksiId },
                include: { pesanan: { include: { Pembayaran: true } } },
            });
            if (!t) throw new NotFoundException('Transaksi tidak ditemukan');

            if (String(data.order_id) !== t.midtransOrderId) {
                throw new BadRequestException('order_id tidak sesuai dengan transaksi');
            }
            if (gross === null || gross !== t.grossAmount) {
                this.logger.error(
                    `Nominal tidak sesuai untuk ${t.midtransOrderId}: diterima=${data.gross_amount}, tagihan=${t.grossAmount}`,
                );
                throw new BadRequestException('Nominal pembayaran tidak sesuai dengan tagihan');
            }

            const dasar: HasilPenerapan = {
                diterapkan: false,
                statusTransaksi: t.status,
                pesananId: t.pesananId,
                pelangganId: t.pesanan.pelangganId,
                sumber: t.pesanan.sumber,
                mejaNomor: t.pesanan.mejaNomor,
            };
            if (!statusBaru) return { ...dasar, alasan: 'status_tidak_dikenal' as const };

            const paymentType = data.payment_type ?? t.paymentType;
            const metadata = {
                statusMidtrans: data.transaction_status,
                fraudStatus: data.fraud_status ?? t.fraudStatus,
                paymentType,
                midtransTransactionId: data.transaction_id ?? t.midtransTransactionId,
                waktuTransaksi: parseWaktuMidtrans(data.transaction_time) ?? t.waktuTransaksi,
                waktuSettlement: parseWaktuMidtrans(data.settlement_time) ?? t.waktuSettlement,
            };

            if (statusBaru === t.status) {
                // Notifikasi duplikat. Khusus transaksi yang masih MENUNGGU, simpan informasi baru
                // (mis. payment_type / fraud_status pada notifikasi "pending") tanpa mengubah status.
                const infoBaru =
                    t.status === StatusTransaksi.MENUNGGU &&
                    (metadata.statusMidtrans !== t.statusMidtrans ||
                        metadata.fraudStatus !== t.fraudStatus ||
                        metadata.paymentType !== t.paymentType ||
                        metadata.midtransTransactionId !== t.midtransTransactionId);
                if (infoBaru) {
                    await tx.transaksiMidtrans.update({
                        where: { id: t.id },
                        data: { ...metadata, ...(catatan ? { catatan } : {}) },
                    });
                }
                return { ...dasar, alasan: 'duplikat' as const };
            }
            if (!transisiDiizinkan(t.status, statusBaru)) {
                return { ...dasar, alasan: 'transisi_diabaikan' as const };
            }

            const dataUpdate: Prisma.TransaksiMidtransUpdateInput = { status: statusBaru, ...metadata };
            if (catatan) dataUpdate.catatan = catatan;

            let pesananBerubah = false;
            let batalRemote: string[] = [];

            if (statusBaru === StatusTransaksi.BERHASIL) {
                if (t.pesanan.Pembayaran.length > 0) {
                    dataUpdate.catatan = `PEMBAYARAN GANDA: pesanan sudah dibayar (${t.pesanan.Pembayaran[0].metode}). Perlu refund manual melalui dashboard Midtrans.`;
                } else {
                    await tx.pembayaran.create({
                        data: {
                            orderId: t.pesananId,
                            metode: `MIDTRANS_${String(paymentType ?? 'UNKNOWN').toUpperCase()}`,
                            jumlah: t.grossAmount,
                            kembalian: 0,
                        },
                    });
                    // DIBAYAR = sudah selesai dimasak DAN lunas. Bila dapur belum selesai, status dapur tidak diganggu.
                    if (t.pesanan.status === 'SELESAI') {
                        await tx.pesanan.update({ where: { id: t.pesananId }, data: { status: 'DIBAYAR' } });
                        pesananBerubah = true;
                    }
                }
                const lain = await tx.transaksiMidtrans.findMany({
                    where: { pesananId: t.pesananId, status: StatusTransaksi.MENUNGGU, id: { not: t.id } },
                });
                if (lain.length > 0) {
                    await tx.transaksiMidtrans.updateMany({
                        where: { id: { in: lain.map((x) => x.id) } },
                        data: { status: StatusTransaksi.DIBATALKAN, catatan: 'Dibatalkan otomatis: pesanan sudah dibayar' },
                    });
                    batalRemote = lain.map((x) => x.midtransOrderId);
                }
            } else if (statusBaru === StatusTransaksi.DIKEMBALIKAN) {
                dataUpdate.catatan =
                    'Dana dikembalikan / chargeback. Periksa pembayaran terkait dan tindak lanjuti secara manual.';
            }

            await tx.transaksiMidtrans.update({ where: { id: t.id }, data: dataUpdate });
            return { ...dasar, diterapkan: true, statusTransaksi: statusBaru, pesananBerubah, batalRemote };
        }, OPSI_TRANSAKSI);

        if (hasil.diterapkan) {
            this.realtime?.emitPembayaranDiperbarui({
                pesananId: hasil.pesananId,
                statusTransaksi: hasil.statusTransaksi,
                pelangganId: hasil.pelangganId,
            });
            if (hasil.pesananBerubah) {
                this.realtime?.emitPesananDiperbarui({
                    id: hasil.pesananId,
                    status: 'DIBAYAR',
                    sumber: hasil.sumber,
                    mejaNomor: hasil.mejaNomor,
                    pelangganId: hasil.pelangganId,
                    updatedAt: new Date(),
                });
            }
            for (const orderId of hasil.batalRemote ?? []) {
                void this.client.cancel(orderId).catch(() => undefined);
            }
        }
        return hasil;
    }

    /** Dipakai saat Kasir menerima pembayaran manual: percobaan online yang masih menunggu dibatalkan. */
    async batalkanTransaksiMenunggu(pesananId: string): Promise<void> {
        const daftar = await this.prisma.transaksiMidtrans.findMany({
            where: { pesananId, status: StatusTransaksi.MENUNGGU },
        });
        for (const t of daftar) {
            await this.prisma.transaksiMidtrans.updateMany({
                where: { id: t.id, status: StatusTransaksi.MENUNGGU },
                data: { status: StatusTransaksi.DIBATALKAN, catatan: 'Dibatalkan: pesanan dibayar manual di kasir' },
            });
            if (this.client.isConfigured) {
                await this.client.cancel(t.midtransOrderId).catch(() => undefined);
            }
        }
    }

    /** Daftar transaksi online untuk pemantauan Kasir/Kepala Toko. */
    async daftarTransaksi(query: { status?: string; limit?: number } = {}) {
        const limit = Math.min(Math.max(Number(query.limit) || 100, 1), 500);
        const where: Prisma.TransaksiMidtransWhereInput = {};
        if (query.status && (Object.values(StatusTransaksi) as string[]).includes(query.status)) {
            where.status = query.status as StatusTransaksi;
        }
        const daftar = await this.prisma.transaksiMidtrans.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            take: limit,
            include: {
                pesanan: { select: { id: true, mejaNomor: true, sumber: true, status: true, totalHarga: true } },
            },
        });
        // snapToken tidak perlu ditampilkan ke staf
        return daftar.map(({ snapToken, ...sisa }) => sisa);
    }
}
