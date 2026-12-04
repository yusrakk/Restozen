import { Module } from '@nestjs/common';
import { PembayaranController } from './pembayaran.controller';
import { PembayaranService } from './pembayaran.service';
import { MidtransModule } from '../midtrans/midtrans.module';

@Module({
  imports: [MidtransModule],
  controllers: [PembayaranController],
  providers: [PembayaranService]
})
export class PembayaranModule {}
