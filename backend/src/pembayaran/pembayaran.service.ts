import { Injectable, InternalServerErrorException, BadRequestException, ConflictException, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreatePembayaranDto } from './dto/create-pembayaran.dto';
import { RealtimeService } from '../realtime/realtime.service';
import { MidtransService } from '../midtrans/midtrans.service';

@Injectable()
export class PembayaranService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly midtrans?: MidtransService,
    @Optional() private readonly realtime?: RealtimeService,
  ) { }

  async create(createPembayaranDto: CreatePembayaranDto) {
    try {
      const { idPesanan, metode, jumlah } = createPembayaranDto;

      // Ambil pesanan berdasarkan idPesanan
      const pesanan = await this.prisma.pesanan.findUnique({
        where: { id: idPesanan },
      });

      if (!pesanan) {
        throw new BadRequestException('Pesanan tidak ditemukan');
      }

      // Validasi jumlah pembayaran
      if (jumlah < pesanan.totalHarga) {
        throw new BadRequestException(
          'Jumlah pembayaran tidak mencukupi total harga pesanan'
        );
      }

      // Hitung kembalian jika ada
      const kembalian = jumlah > pesanan.totalHarga ? jumlah - pesanan.totalHarga : 0;

      // Buat pembayaran
      const pembayaran = await this.prisma.pembayaran.create({
        data: {
          metode,
          jumlah,
          kembalian,
          pesanan: {
            connect: { id: idPesanan },
          },
        },
      });

      // Ubah status pesanan menjadi DIBAYAR
      const pesananDiperbarui = await this.prisma.pesanan.update({
        where: { id: idPesanan },
        data: { status: 'DIBAYAR' },
      });

      // Pesanan QR yang dibayar manual di kasir: batalkan percobaan Midtrans yang masih menunggu
      // (mencegah pelanggan membayar dua kali) dan kabari tampilan pelanggan/staf.
      await this.midtrans?.batalkanTransaksiMenunggu(idPesanan);
      this.realtime?.emitPesananDiperbarui({ ...(pesananDiperbarui ?? {}), id: idPesanan });
      this.realtime?.emitPembayaranDiperbarui({
        pesananId: idPesanan,
        statusTransaksi: 'BERHASIL',
        pelangganId: pesananDiperbarui?.pelangganId ?? null,
      });

      console.log('Pembayaran berhasil dibuat:', pembayaran);
      return pembayaran;
    } catch (error) {
      console.error('Error creating pembayaran:', error);
      if (error?.code === 'P2002') {
        throw new ConflictException('Pesanan ini sudah memiliki pembayaran');
      }
      throw error;
    }
  }

  async findAll() {
    try {
      return await this.prisma.pembayaran.findMany();
    } catch (error) {
      throw new InternalServerErrorException('Failed to retrieve daftar pembayaran');
    }
  }

  async findOne(id: string) {
    try {
      return await this.prisma.pembayaran.findUnique({ where: { id } });
    } catch (error) {
      throw new InternalServerErrorException(`Failed to retrieve pembayaran dengan ID ${id}`);
    }
  }

  async findByPesananId(pesananId: string) {
    try {
      return await this.prisma.pembayaran.findUnique({ where: { orderId: pesananId } });
    } catch (error) {
      throw new InternalServerErrorException(`Failed to retrieve pembayaran untuk pesanan ID ${pesananId}`);
    }
  }

  async remove(id: string) {
    try {
      return await this.prisma.pembayaran.delete({ where: { id } });
    } catch (error) {
      throw new InternalServerErrorException(`Failed to delete pembayaran dengan ID ${id}`);
    }
  }
}