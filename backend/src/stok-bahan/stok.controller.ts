import {
    Controller,
    Get,
    Post,
    Body,
    Param,
    Patch,
    Delete,
    UseGuards,
} from '@nestjs/common';
import { Jabatan } from '@prisma/client';
import { StokService } from './stok.service';
import { CreateStokDto } from './dto/create-stok.dto';
import { UpdateStokDto } from './dto/update-stok.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { ROLE_INTERNAL } from '../auth/auth.types';

@Controller('stok-bahan')
@UseGuards(JwtAuthGuard, RolesGuard)
export class StokController {
    constructor(private readonly stokService: StokService) { }

    @Post()
    @Roles(Jabatan.KEPALA_TOKO)
    async create(@Body() createStokDto: CreateStokDto) {
        return this.stokService.create(createStokDto);
    }

    @Get()
    @Roles(...ROLE_INTERNAL)
    async findAll() {
        return this.stokService.findAll();
    }

    @Get(':id')
    @Roles(...ROLE_INTERNAL)
    async findOne(@Param('id') id: string) {
        return this.stokService.findOne(Number(id));
    }

    @Patch(':id')
    @Roles(Jabatan.KEPALA_TOKO)
    async update(
        @Param('id') id: string,
        @Body() updateStokDto: UpdateStokDto,
    ) {
        return this.stokService.update(Number(id), updateStokDto);
    }

    @Delete(':id')
    @Roles(Jabatan.KEPALA_TOKO)
    async remove(@Param('id') id: string) {
        return this.stokService.remove(Number(id));
    }
}