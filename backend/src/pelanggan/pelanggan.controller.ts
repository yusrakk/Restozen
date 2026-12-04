import {
    Body,
    Controller,
    Get,
    Headers,
    HttpCode,
    HttpStatus,
    Param,
    Post,
    UseGuards,
    UsePipes,
    ValidationPipe,
} from '@nestjs/common';
import { PelangganService } from './pelanggan.service';
import { MulaiSesiDto } from './dto/mulai-sesi.dto';
import { BuatPesananPelangganDto } from './dto/buat-pesanan-pelanggan.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CustomerUser, ROLE_PELANGGAN } from '../auth/auth.types';
import { RateLimit, RateLimitGuard } from '../common/rate-limit.guard';

/**
 * Seluruh endpoint pelanggan. Kecuali POST /pelanggan/sesi (publik, divalidasi token QR meja),
 * semua endpoint wajib JWT dengan role PELANGGAN dan hanya menyentuh data milik pelanggan tersebut.
 * Pipe validasi di sini ketat: properti tak dikenal (mis. totalHarga, status) ditolak.
 */
@Controller('pelanggan')
@UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
export class PelangganController {
    constructor(private readonly pelangganService: PelangganService) { }

    @Post('sesi')
    @HttpCode(HttpStatus.OK)
    @UseGuards(RateLimitGuard)
    @RateLimit({ limit: 30, windowMs: 60_000, by: 'meja' })
    mulaiSesi(@Body() dto: MulaiSesiDto, @Headers('authorization') authorization?: string) {
        return this.pelangganService.mulaiSesi(dto, authorization);
    }

    @Get('menu')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles(ROLE_PELANGGAN)
    daftarMenu() {
        return this.pelangganService.daftarMenu();
    }

    @Get('menu/:id')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles(ROLE_PELANGGAN)
    detailMenu(@Param('id') id: string) {
        return this.pelangganService.detailMenu(id);
    }

    @Post('pesanan')
    @UseGuards(JwtAuthGuard, RolesGuard, RateLimitGuard)
    @Roles(ROLE_PELANGGAN)
    @RateLimit({ limit: 10, windowMs: 60_000, by: 'user' })
    buatPesanan(
        @CurrentUser() user: CustomerUser,
        @Body() dto: BuatPesananPelangganDto,
        @Headers('idempotency-key') kunci?: string,
    ) {
        return this.pelangganService.buatPesanan(user, dto, kunci);
    }

    @Get('pesanan')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles(ROLE_PELANGGAN)
    daftarPesanan(@CurrentUser() user: CustomerUser) {
        return this.pelangganService.daftarPesanan(user);
    }

    @Get('pesanan/:id')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles(ROLE_PELANGGAN)
    detailPesanan(@CurrentUser() user: CustomerUser, @Param('id') id: string) {
        return this.pelangganService.detailPesanan(user, id);
    }

    @Get('pembayaran/konfigurasi')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles(ROLE_PELANGGAN)
    konfigurasiPembayaran() {
        return this.pelangganService.konfigurasiPembayaran();
    }

    @Post('pesanan/:id/bayar')
    @HttpCode(HttpStatus.OK)
    @UseGuards(JwtAuthGuard, RolesGuard, RateLimitGuard)
    @Roles(ROLE_PELANGGAN)
    @RateLimit({ limit: 10, windowMs: 60_000, by: 'user' })
    bayar(@CurrentUser() user: CustomerUser, @Param('id') id: string) {
        return this.pelangganService.bayar(user, id);
    }

    @Post('pesanan/:id/sinkron-pembayaran')
    @HttpCode(HttpStatus.OK)
    @UseGuards(JwtAuthGuard, RolesGuard, RateLimitGuard)
    @Roles(ROLE_PELANGGAN)
    @RateLimit({ limit: 20, windowMs: 60_000, by: 'user' })
    sinkronPembayaran(@CurrentUser() user: CustomerUser, @Param('id') id: string) {
        return this.pelangganService.sinkronPembayaran(user, id);
    }
}
