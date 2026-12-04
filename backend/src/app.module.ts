import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from './prisma/prisma.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { KaryawanModule } from './karyawan/karyawan.module';
import { PesananModule } from './pesanan/pesanan.module';
import { StokModule } from './stok-bahan/stok.module';
import { PembayaranModule } from './pembayaran/pembayaran.module';
import { LaporanModule } from './laporan/laporan.module';
import { ResepModule } from './resep/resep.module';
import { MenuModule } from './menu/menu.module';
import { AuthModule } from './auth/auth.module';
import { MejaModule } from './meja/meja.module';
import { PelangganModule } from './pelanggan/pelanggan.module';
import { MidtransModule } from './midtrans/midtrans.module';
import { RealtimeModule } from './realtime/realtime.module';

@Module({
  imports: [ConfigModule.forRoot({
    isGlobal: true,
    envFilePath: '.env',
  }), KaryawanModule, PrismaModule, PesananModule, StokModule, PembayaranModule, LaporanModule, ResepModule, MenuModule, AuthModule, MejaModule, PelangganModule, MidtransModule, RealtimeModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule { }