import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { Jabatan } from '@prisma/client';
import { MejaService } from './meja.service';
import { CreateMejaDto } from './dto/create-meja.dto';
import { UpdateMejaDto } from './dto/update-meja.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { ROLE_INTERNAL } from '../auth/auth.types';

/**
 * Manajemen meja & QR Code.
 *  - Baca (daftar/detail): semua karyawan.
 *  - Tulis (tambah/ubah/hapus/regenerasi QR): hanya Kepala Toko.
 */
@Controller('meja')
@UseGuards(JwtAuthGuard, RolesGuard)
export class MejaController {
    constructor(private readonly mejaService: MejaService) { }

    @Post()
    @Roles(Jabatan.KEPALA_TOKO)
    create(@Body() dto: CreateMejaDto) {
        return this.mejaService.create(dto);
    }

    @Get()
    @Roles(...ROLE_INTERNAL)
    findAll() {
        return this.mejaService.findAll();
    }

    @Get(':id')
    @Roles(...ROLE_INTERNAL)
    findOne(@Param('id') id: string) {
        return this.mejaService.findOne(id);
    }

    @Patch(':id')
    @Roles(Jabatan.KEPALA_TOKO)
    update(@Param('id') id: string, @Body() dto: UpdateMejaDto) {
        return this.mejaService.update(id, dto);
    }

    @Delete(':id')
    @Roles(Jabatan.KEPALA_TOKO)
    remove(@Param('id') id: string) {
        return this.mejaService.remove(id);
    }

    @Post(':id/regenerasi-qr')
    @Roles(Jabatan.KEPALA_TOKO)
    regenerasiQr(@Param('id') id: string) {
        return this.mejaService.regenerasiQr(id);
    }
}
