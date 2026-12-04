import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query, UseGuards } from '@nestjs/common';
import { Jabatan } from '@prisma/client';
import { MidtransService } from './midtrans.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';

@Controller('midtrans')
export class MidtransController {
    constructor(private readonly midtransService: MidtransService) { }

    /**
     * HTTP Notification (webhook) Midtrans. PUBLIK secara jaringan, tetapi setiap permintaan
     * divalidasi dengan signature_key (SHA512) + verifikasi status ke Midtrans.
     * Daftarkan URL: https://<domain-backend>/midtrans/notification
     */
    @Post('notification')
    @HttpCode(HttpStatus.OK)
    notification(@Body() body: Record<string, any>) {
        return this.midtransService.tanganiNotifikasi(body);
    }

    /** Pemantauan transaksi online oleh Kasir / Kepala Toko. */
    @Get('transaksi')
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles(Jabatan.KASIR, Jabatan.KEPALA_TOKO)
    daftarTransaksi(@Query('status') status?: string, @Query('limit') limit?: string) {
        return this.midtransService.daftarTransaksi({ status, limit: limit ? Number(limit) : undefined });
    }
}
