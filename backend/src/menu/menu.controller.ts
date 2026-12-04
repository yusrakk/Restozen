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
import { MenuService } from './menu.service';
import { CreateMenuDto } from './dto/create-menu.dto';
import { UpdateMenuDto } from './dto/update-menu.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { ROLE_INTERNAL } from '../auth/auth.types';

@Controller('menu')
@UseGuards(JwtAuthGuard, RolesGuard)
export class MenuController {
    constructor(private readonly menuService: MenuService) { }

    @Post()
    @Roles(Jabatan.KEPALA_TOKO)
    async create(@Body() createMenuDto: CreateMenuDto) {
        return this.menuService.create(createMenuDto);
    }

    @Get()
    @Roles(...ROLE_INTERNAL)
    async findAll() {
        return this.menuService.findAll();
    }

    @Get(':id')
    @Roles(...ROLE_INTERNAL)
    async findOne(@Param('id') id: string) {
        return this.menuService.findOne(id);
    }

    @Patch(':id')
    @Roles(Jabatan.KEPALA_TOKO)
    async update(@Param('id') id: string, @Body() updateMenuDto: UpdateMenuDto) {
        return this.menuService.update(id, updateMenuDto);
    }

    @Delete(':id')
    @Roles(Jabatan.KEPALA_TOKO)
    async remove(@Param('id') id: string) {
        return this.menuService.remove(id);
    }
}