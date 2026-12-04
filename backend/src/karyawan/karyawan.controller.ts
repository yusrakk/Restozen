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
import { KaryawanService } from './karyawan.service';
import { CreateKaryawanDto } from './dto/create-karyawan.dto';
import { UpdateKaryawanDto } from './dto/update-karyawan.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { SelfOrKepalaTokoGuard } from '../auth/guards/self-or-roles.guard';
import { BootstrapOrKepalaTokoGuard } from '../auth/guards/bootstrap-or-kepala-toko.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { ROLE_INTERNAL } from '../auth/auth.types';
import { OmitPasswordInterceptor } from '../common/omit-password.interceptor';

@Controller('karyawan')
@UseInterceptors(OmitPasswordInterceptor)
export class KaryawanController {
  constructor(private readonly service: KaryawanService) {}

  // Instalasi baru (belum ada karyawan) boleh membuat akun pertama; selanjutnya hanya Kepala Toko.
  @Post()
  @UseGuards(BootstrapOrKepalaTokoGuard)
  async create(@Body() createKaryawanDto: CreateKaryawanDto) {
    return this.service.create(createKaryawanDto);
  }

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Jabatan.KEPALA_TOKO)
  async findAll() {
    return this.service.findAll();
  }

  @Get(':id')
  @Roles(...ROLE_INTERNAL)
  @UseGuards(JwtAuthGuard, RolesGuard, SelfOrKepalaTokoGuard)
  async findOne(@Param('id') id: string) {
    return this.service.findOne(Number(id));
  }

  @Patch(':id')
  @Roles(...ROLE_INTERNAL)
  @UseGuards(JwtAuthGuard, RolesGuard, SelfOrKepalaTokoGuard)
  async update(
    @Param('id') id: string,
    @Body() updateKaryawanDto: UpdateKaryawanDto,
  ) {
    return this.service.update(+id, updateKaryawanDto);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Jabatan.KEPALA_TOKO)
  async remove(@Param('id') id: string) {
    return this.service.remove(Number(id));
  }
}
