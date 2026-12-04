import {
    Controller,
    Get,
    Post,
    Body,
    Param,
    Patch,
    Delete,
    UseGuards,
    UseInterceptors,
} from '@nestjs/common';
import { Jabatan } from '@prisma/client';
import { PesananService } from './pesanan.service';
import { CreatePesananDto } from './dto/create-pesanan.dto';
import { UpdatePesananDto } from './dto/update-pesanan.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { ROLE_INTERNAL } from '../auth/auth.types';
import { OmitPasswordInterceptor } from '../common/omit-password.interceptor';
import { PesananStatusGuard } from './pesanan-status.guard';
import { BindKokiInterceptor } from './bind-koki.interceptor';

@Controller('pesanan')
@UseGuards(JwtAuthGuard, RolesGuard)
@UseInterceptors(OmitPasswordInterceptor)
export class PesananController {
    constructor(private readonly pesananService: PesananService) { }

    @Post()
    @Roles(Jabatan.WAITER, Jabatan.KEPALA_TOKO)
    async create(@Body() createPesananDto: CreatePesananDto) {
        return this.pesananService.create(createPesananDto);
    }

    @Get()
    @Roles(...ROLE_INTERNAL)
    async findAll() {
        return this.pesananService.findAll();
    }

    @Get(':id')
    @Roles(...ROLE_INTERNAL)
    async findOne(@Param('id') id: string) {
        return this.pesananService.findOne(id);
    }

    @Patch(':id')
    @Roles(Jabatan.KOKI, Jabatan.KASIR, Jabatan.WAITER, Jabatan.KEPALA_TOKO)
    @UseGuards(PesananStatusGuard)
    @UseInterceptors(BindKokiInterceptor)
    async update(
        @Param('id') id: string,
        @Body() updatePesananDto: UpdatePesananDto,
    ) {
        return this.pesananService.update(id, updatePesananDto);
    }

    @Delete(':id')
    @Roles(Jabatan.KEPALA_TOKO)
    async remove(@Param('id') id: string) {
        return this.pesananService.remove(id);
    }
}