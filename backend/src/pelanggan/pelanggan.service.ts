import {
    BadRequestException,
    ForbiddenException,
    Injectable,
    InternalServerErrorException,
    NotFoundException,
    Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeService } from '../realtime/realtime.service';
import { MidtransService } from '../midtrans/midtrans.service';
import { CustomerUser, ROLE_PELANGGAN } from '../auth/auth.types';
import { MulaiSesiDto } from './dto/mulai-sesi.dto';
import { BuatPesananPelangganDto } from './dto/buat-pesanan-pelanggan.dto';
import { serialisasiMenu, serialisasiPesananPelanggan } from './pelanggan.serializer';

const MAKS_QTY_PER_MENU = 50;

@Injectable()
export class PelangganService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly jwtService: JwtService,
        private readonly config: ConfigService,
        private readonly midtrans: MidtransService,
        @Optional() private readonly realtime?: RealtimeService,
    ) { }

    private get includeDetail() {
        return {
            OrderItem: { include: { product: true } },
            Pembayaran: true,
            TransaksiMidtrans: { orderBy: { createdAt: 'desc' as const }, take: 1 },
        };
    }

    // ---------------------------------------------------------------- meja & sesi

    /** Memvalidasi token QR: harus ada dan mejanya aktif. */
    async validasiMeja(tokenMeja: string) {
        const meja = await this.prisma.meja.findUnique({ where: { qrToken: tokenMeja } });
        if (!meja) throw new NotFoundException('QR Code tidak valid atau sudah tidak berlaku');
        if (!meja.aktif) throw new ForbiddenException(`Meja ${meja.nomor} sedang tidak aktif`);
        return meja;
    }

    private async pelangganDariAuthorization(authorization?: string) {
        if (!authorization || !/^Bearer\s+/i.test(authorization)) return null;
        try {
            const payload = await this.jwtService.verifyAsync(authorization.replace(/^Bearer\s+/i, ''));
            if (payload?.role !== ROLE_PELANGGAN) return null;
            return await this.prisma.pelanggan.findUnique({ where: { id: String(payload.sub) } });
        } catch {
            return null;
        }
    }

    /**
     * Dipanggil saat QR dipindai. Memvalidasi meja, lalu membuat identitas tamu (atau memakai ulang
     * identitas yang sudah ada di perangkat yang sama agar riwayat pesanan tetap terkumpul)
     * dan menerbitkan JWT dengan role PELANGGAN.
     */
    async mulaiSesi(dto: MulaiSesiDto, authorization?: string) {
        const meja = await this.validasiMeja(dto.tokenMeja);

        let pelanggan = await this.pelangganDariAuthorization(authorization);
        if (pelanggan) {
            if (dto.nama && dto.nama !== pelanggan.nama) {
                pelanggan = await this.prisma.pelanggan.update({
                    where: { id: pelanggan.id },
                    data: { nama: dto.nama },
                });
            }
        } else {
            pelanggan = await this.prisma.pelanggan.create({ data: { nama: dto.nama || null } });
        }

        const accessToken = await this.jwtService.signAsync(
            { sub: pelanggan.id, role: ROLE_PELANGGAN },
            { expiresIn: (this.config.get<string>('CUSTOMER_JWT_EXPIRES_IN') ?? '12h') as any },
        );

        return {
            access_token: accessToken,
            pelanggan: { id: pelanggan.id, nama: pelanggan.nama },
            meja: { id: meja.id, nomor: meja.nomor, nama: meja.nama },
        };
    }

    // ---------------------------------------------------------------- menu

    async daftarMenu() {
        const produk = await this.prisma.produk.findMany({ orderBy: [{ kategori: 'asc' }, { nama: 'asc' }] });
        return produk.map(serialisasiMenu);
    }

    async detailMenu(id: string) {
        const produk = await this.prisma.produk.findUnique({ where: { id } });
        if (!produk) throw new NotFoundException('Menu tidak ditemukan');
        return serialisasiMenu(produk);
    }

    // ---------------------------------------------------------------- pesanan

    private async cariDenganKunci(pelangganId: string, kunci: string) {
        return this.prisma.pesanan.findFirst({
            where: { pelangganId, kunciIdempotensi: kunci },
            include: this.includeDetail,
        });
    }

    /**
     * Membuat pesanan mandiri. Harga, total, ketersediaan, dan meja SEMUA ditentukan/diverifikasi
     * di backend. Pesanan langsung masuk antrean dapur (status DIBUAT) — lihat docs/ALUR_PESANAN_PEMBAYARAN.md.
     */
    async buatPesanan(user: CustomerUser, dto: BuatPesananPelangganDto, kunciHeader?: string) {
        const kunci = (kunciHeader ?? dto.kunciIdempotensi)?.trim() || undefined;
        if (kunci && (kunci.length < 8 || kunci.length > 100)) {
            throw new BadRequestException('Idempotency-Key harus 8-100 karakter');
        }

        // Kiriman ulang dengan kunci yang sama => kembalikan pesanan yang sudah ada (tidak membuat ganda)
        if (kunci) {
            const sudahAda = await this.cariDenganKunci(user.id, kunci);
            if (sudahAda) return { ...serialisasiPesananPelanggan(sudahAda), duplikat: true };
        }

        const meja = await this.validasiMeja(dto.tokenMeja);

        // Gabungkan item yang sama
        const jumlahPerMenu = new Map<string, number>();
        for (const item of dto.items) {
            jumlahPerMenu.set(item.productId, (jumlahPerMenu.get(item.productId) ?? 0) + item.quantity);
        }
        for (const qty of jumlahPerMenu.values()) {
            if (qty > MAKS_QTY_PER_MENU) {
                throw new BadRequestException(`Jumlah per menu maksimal ${MAKS_QTY_PER_MENU}`);
            }
        }

        const ids = [...jumlahPerMenu.keys()];
        const produk = await this.prisma.produk.findMany({ where: { id: { in: ids } } });
        const petaProduk = new Map(produk.map((p) => [p.id, p]));
        if (ids.some((id) => !petaProduk.has(id))) {
            throw new BadRequestException('Sebagian menu yang dipilih tidak ditemukan');
        }
        const tidakTersedia = produk.filter((p) => p.tersedia === false);
        if (tidakTersedia.length > 0) {
            throw new BadRequestException(
                `Menu tidak tersedia saat ini: ${tidakTersedia.map((p) => p.nama).join(', ')}`,
            );
        }

        const itemsData = ids.map((id) => ({
            productId: id,
            quantity: jumlahPerMenu.get(id) as number,
            hargaSatuan: (petaProduk.get(id) as { harga: number }).harga,
        }));
        const totalHarga = itemsData.reduce((sum, i) => sum + i.quantity * i.hargaSatuan, 0);

        try {
            const pesanan = await this.prisma.$transaction(async (tx) => {
                if (dto.namaPelanggan) {
                    await tx.pelanggan.update({ where: { id: user.id }, data: { nama: dto.namaPelanggan } });
                }
                return tx.pesanan.create({
                    data: {
                        sumber: 'QR_PELANGGAN',
                        mejaId: meja.id,
                        mejaNomor: meja.nomor,
                        pelangganId: user.id,
                        catatan: dto.catatan || null,
                        kunciIdempotensi: kunci ?? null,
                        totalHarga,
                        OrderItem: { create: itemsData },
                    },
                    include: this.includeDetail,
                });
            }, { maxWait: 10_000, timeout: 20_000 });

            this.realtime?.emitPesananBaru(pesanan);
            return { ...serialisasiPesananPelanggan(pesanan), duplikat: false };
        } catch (error) {
            // Dua request dengan kunci sama bersamaan: yang kedua kalah di unique constraint
            if (error?.code === 'P2002' && kunci) {
                const sudahAda = await this.cariDenganKunci(user.id, kunci);
                if (sudahAda) return { ...serialisasiPesananPelanggan(sudahAda), duplikat: true };
            }
            console.error('Gagal membuat pesanan pelanggan:', error);
            throw new InternalServerErrorException('Gagal membuat pesanan');
        }
    }

    async daftarPesanan(user: CustomerUser) {
        const daftar = await this.prisma.pesanan.findMany({
            where: { pelangganId: user.id },
            orderBy: { createdAt: 'desc' },
            take: 50,
            include: this.includeDetail,
        });
        return daftar.map(serialisasiPesananPelanggan);
    }

    /** Hanya pesanan milik pelanggan ini; pesanan orang lain dijawab 404 (tidak membocorkan keberadaannya). */
    async detailPesanan(user: CustomerUser, id: string) {
        const pesanan = await this.prisma.pesanan.findFirst({
            where: { id, pelangganId: user.id },
            include: this.includeDetail,
        });
        if (!pesanan) throw new NotFoundException('Pesanan tidak ditemukan');
        return serialisasiPesananPelanggan(pesanan);
    }

    // ---------------------------------------------------------------- pembayaran

    konfigurasiPembayaran() {
        return this.midtrans.konfigurasiPublik();
    }

    async bayar(user: CustomerUser, pesananId: string) {
        await this.detailPesanan(user, pesananId); // cek kepemilikan
        const snap = await this.midtrans.buatAtauLanjutkanTransaksi(pesananId, user.nama as string | null);
        const konfigurasi = this.midtrans.konfigurasiPublik();
        return {
            snapToken: snap.snapToken,
            redirectUrl: snap.redirectUrl,
            midtransOrderId: snap.midtransOrderId,
            grossAmount: snap.grossAmount,
            clientKey: konfigurasi.clientKey,
            snapJsUrl: konfigurasi.snapJsUrl,
        };
    }

    /** Pelanggan meminta backend memeriksa status ke Midtrans (server-to-server). */
    async sinkronPembayaran(user: CustomerUser, pesananId: string) {
        await this.detailPesanan(user, pesananId); // cek kepemilikan
        const berhasil = await this.midtrans.sinkronkanPesanan(pesananId);
        const pesanan = await this.detailPesanan(user, pesananId);
        return { ...pesanan, sinkron: berhasil };
    }
}
