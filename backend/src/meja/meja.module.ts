import { Module } from '@nestjs/common';
import { MejaController } from './meja.controller';
import { MejaService } from './meja.service';

@Module({
    controllers: [MejaController],
    providers: [MejaService],
    exports: [MejaService],
})
export class MejaModule { }
