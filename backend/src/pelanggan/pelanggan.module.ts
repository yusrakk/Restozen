import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MidtransModule } from '../midtrans/midtrans.module';
import { PelangganController } from './pelanggan.controller';
import { PelangganService } from './pelanggan.service';
import { RateLimitGuard } from '../common/rate-limit.guard';

@Module({
    imports: [AuthModule, MidtransModule],
    controllers: [PelangganController],
    providers: [PelangganService, RateLimitGuard],
})
export class PelangganModule { }
