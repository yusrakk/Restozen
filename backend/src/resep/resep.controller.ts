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
import { ResepService } from './resep.service';
import { CreateResepDto } from './dto/create-resep.dto';
import { UpdateResepDto } from './dto/update-resep.dto';
import { CreateResepArrayDto } from './dto/create.resep.array.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { ROLE_INTERNAL } from '../auth/auth.types';

@Controller('resep')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ResepController {
    constructor(private readonly resepService: ResepService) { }

    @Post('/bulk')
    @Roles(Jabatan.KEPALA_TOKO)
    async createBulk(@Body() createResepArrayDto: CreateResepArrayDto) {
        return this.resepService.createBulk(createResepArrayDto.resep);
    }

    @Post()
    @Roles(Jabatan.KEPALA_TOKO)
    async create(@Body() createResepDto: CreateResepDto) {
        return this.resepService.create(createResepDto);
    }

    @Get()
    @Roles(...ROLE_INTERNAL)
    async findAll() {
        return this.resepService.findAll();
    }

    @Get(':id')
    @Roles(...ROLE_INTERNAL)
    async findOne(@Param('id') id: string) {
        return this.resepService.findOne(id);
    }

    @Patch(':id')
    @Roles(Jabatan.KEPALA_TOKO)
    async update(
        @Param('id') id: string,
        @Body() updateResepDto: UpdateResepDto,
    ) {
        return this.resepService.update(id, updateResepDto);
    }

    @Delete(':id')
    @Roles(Jabatan.KEPALA_TOKO)
    async remove(@Param('id') id: string) {
        return this.resepService.remove(id);
    }

    @Get('/produk/:produkId')
    @Roles(...ROLE_INTERNAL)
    async findByProdukId(@Param('produkId') produkId: string) {
        return this.resepService.findByProdukId(produkId);
    }

    @Get('/bahan/:bahanId')
    @Roles(...ROLE_INTERNAL)
    async findByBahanId(@Param('bahanId') bahanId: string) {
        return this.resepService.findByBahanId(Number(bahanId));
    }
}