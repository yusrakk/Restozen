import { Module } from '@nestjs/common';
import { MidtransClient } from './midtrans.client';
import { MidtransController } from './midtrans.controller';
import { MidtransService } from './midtrans.service';

@Module({
    controllers: [MidtransController],
    providers: [MidtransClient, MidtransService],
    exports: [MidtransService, MidtransClient],
})
export class MidtransModule { }
