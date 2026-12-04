import {
    ConflictException,
    Injectable,
    InternalServerErrorException,
    NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { CreateMejaDto } from './dto/create-meja.dto';
import { UpdateMejaDto } from './dto/update-meja.dto';

/** Token QR acak 128-bit (base64url, 22 karakter) — tidak berurutan dan tidak dapat ditebak. */
export function buatTokenQr(): string {
    return randomBytes(16).toString('base64url');
}

@Injectable()
export class MejaService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly config: ConfigService,
    ) { }

    /** URL yang dikodekan pada QR Code: <CUSTOMER_APP_URL>/menu/<token-meja> */
    urlMenu(qrToken: string): string {
        const base = (this.config.get<string>('CUSTOMER_APP_URL') ?? 'http://localhost:5173').replace(/\/+$/, '');
        return `${base}/menu/${qrToken}`;
    }

    private serialisasi(meja: any) {
        const { _count, ...data } = meja;
        const pesananAktif = _count?.pesanan ?? 0;
        return {
            ...data,
            urlMenu: this.urlMenu(meja.qrToken),
            pesananAktif,
            terisi: pesananAktif > 0,
        };
    }

    private get includeAktif() {
        // Pesanan "aktif" = belum DIBAYAR (masih diproses dapur / belum lunas+diantar)
        return { _count: { select: { pesanan: { where: { status: { not: 'DIBAYAR' as const } } } } } };
    }

    async create(dto: CreateMejaDto) {
        try {
            const meja = await this.prisma.meja.create({
                data: {
                    nomor: dto.nomor,
                    nama: dto.nama || null,
                    kapasitas: dto.kapasitas ?? 4,
                    aktif: dto.aktif ?? true,
                    qrToken: buatTokenQr(),
                },
                include: this.includeAktif,
            });
            return this.serialisasi(meja);
        } catch (error) {
            if (error?.code === 'P2002') {
                throw new ConflictException(`Nomor meja "${dto.nomor}" sudah digunakan`);
            }
            throw new InternalServerErrorException('Gagal membuat meja');
        }
    }

    async findAll() {
        try {
            const daftar = await this.prisma.meja.findMany({
                orderBy: { createdAt: 'asc' },
                include: this.includeAktif,
            });
            // Urutkan natural (1, 2, 10, A1, ...)
            return daftar
                .map((m) => this.serialisasi(m))
                .sort((a, b) => a.nomor.localeCompare(b.nomor, undefined, { numeric: true }));
        } catch (error) {
            throw new InternalServerErrorException('Gagal mengambil daftar meja');
        }
    }

    async findOne(id: string) {
        let meja;
        try {
            meja = await this.prisma.meja.findUnique({ where: { id }, include: this.includeAktif });
        } catch (error) {
            throw new InternalServerErrorException(`Gagal mengambil meja dengan ID ${id}`);
        }
        if (!meja) throw new NotFoundException(`Meja dengan ID ${id} tidak ditemukan`);
        return this.serialisasi(meja);
    }

    async update(id: string, dto: UpdateMejaDto) {
        const meja = await this.findOne(id);

        if (dto.aktif === false && meja.aktif && meja.pesananAktif > 0) {
            throw new ConflictException(
                `Meja ${meja.nomor} masih memiliki ${meja.pesananAktif} pesanan aktif dan tidak dapat dinonaktifkan`,
            );
        }

        const data: Record<string, unknown> = {};
        if (dto.nomor !== undefined) data.nomor = dto.nomor;
        if (dto.nama !== undefined) data.nama = dto.nama || null;
        if (dto.kapasitas !== undefined) data.kapasitas = dto.kapasitas;
        if (dto.aktif !== undefined) data.aktif = dto.aktif;

        try {
            const updated = await this.prisma.meja.update({
                where: { id },
                data,
                include: this.includeAktif,
            });
            return this.serialisasi(updated);
        } catch (error) {
            if (error?.code === 'P2002') {
                throw new ConflictException(`Nomor meja "${dto.nomor}" sudah digunakan`);
            }
            throw new InternalServerErrorException(`Gagal mengubah meja dengan ID ${id}`);
        }
    }

    /**
     * Menghapus meja hanya bila belum pernah dipakai pesanan. Meja yang punya riwayat pesanan
     * tidak dihapus (agar riwayat/laporan tetap utuh) — nonaktifkan saja.
     */
    async remove(id: string) {
        const meja = await this.findOne(id);
        const totalPesanan = await this.prisma.pesanan.count({ where: { mejaId: id } });
        if (totalPesanan > 0) {
            throw new ConflictException(
                `Meja ${meja.nomor} memiliki ${totalPesanan} riwayat pesanan sehingga tidak dapat dihapus. Nonaktifkan meja ini sebagai gantinya.`,
            );
        }
        try {
            await this.prisma.meja.delete({ where: { id } });
            return { id, dihapus: true };
        } catch (error) {
            throw new InternalServerErrorException(`Gagal menghapus meja dengan ID ${id}`);
        }
    }

    /**
     * Membuat token QR baru. QR lama langsung tidak berlaku. Pesanan lama tidak terpengaruh
     * karena terhubung ke meja lewat ID (bukan token) dan menyimpan salinan nomor mejanya.
     */
    async regenerasiQr(id: string) {
        await this.findOne(id);
        try {
            const meja = await this.prisma.meja.update({
                where: { id },
                data: { qrToken: buatTokenQr(), qrDiregenerasiPada: new Date() },
                include: this.includeAktif,
            });
            return this.serialisasi(meja);
        } catch (error) {
            throw new InternalServerErrorException('Gagal meregenerasi QR Code');
        }
    }
}
