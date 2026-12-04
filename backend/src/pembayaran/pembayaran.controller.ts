import {
    Controller,
    Get,
    Post,
    Body,
    Param,
    Delete,
    UseGuards,
} from '@nestjs/common';
import { Jabatan } from '@prisma/client';
import { PembayaranService } from './pembayaran.service';
import { CreatePembayaranDto } from './dto/create-pembayaran.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { ROLE_INTERNAL } from '../auth/auth.types';

@Controller('pembayaran')
@UseGuards(JwtAuthGuard, RolesGuard)
export class PembayaranController {
    constructor(private readonly pembayaranService: PembayaranService) { }

    @Post()
    @Roles(Jabatan.KASIR, Jabatan.KEPALA_TOKO)
    async create(@Body() createPembayaranDto: CreatePembayaranDto) {
        return this.pembayaranService.create(createPembayaranDto);
    }

    @Get()
    @Roles(Jabatan.KASIR, Jabatan.KEPALA_TOKO)
    async findAll() {
        return this.pembayaranService.findAll();
    }

    @Get(':id')
    @Roles(Jabatan.KASIR, Jabatan.KEPALA_TOKO)
    async findOne(@Param('id') id: string) {
        return this.pembayaranService.findOne(id);
    }

    @Get('/pesanan/:pesananId')
    @Roles(Jabatan.KASIR, Jabatan.KEPALA_TOKO, Jabatan.WAITER)
    async findByPesananId(@Param('pesananId') pesananId: string) {
        return this.pembayaranService.findByPesananId(pesananId);
    }

    @Delete(':id')
    @Roles(Jabatan.KEPALA_TOKO)
    async remove(@Param('id') id: string) {
        return this.pembayaranService.remove(id);
    }
}