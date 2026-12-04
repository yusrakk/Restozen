import { Injectable, Logger } from '@nestjs/common';
import type { Server } from 'socket.io';
import {
    EVENT_PEMBAYARAN_DIPERBARUI,
    EVENT_PESANAN_BARU,
    EVENT_PESANAN_DIPERBARUI,
    ROOM_STAF,
    roomPelanggan,
} from './realtime.events';

export interface PesananRingkas {
    id: string;
    status?: string;
    sumber?: string;
    mejaNomor?: string | null;
    pelangganId?: string | null;
    updatedAt?: Date | string;
}

/**
 * Memancarkan perubahan pesanan/pembayaran ke Socket.IO.
 * Selalu aman dipanggil: bila server WebSocket belum siap, pemanggilan diabaikan
 * (klien tetap mendapat status terbaru lewat polling cadangan).
 */
@Injectable()
export class RealtimeService {
    private readonly logger = new Logger(RealtimeService.name);
    private server?: Server;

    setServer(server: Server) {
        this.server = server;
    }

    emitPesananBaru(pesanan: PesananRingkas) {
        this.kirim(EVENT_PESANAN_BARU, this.ringkas(pesanan), pesanan.pelangganId);
    }

    emitPesananDiperbarui(pesanan: PesananRingkas) {
        this.kirim(EVENT_PESANAN_DIPERBARUI, this.ringkas(pesanan), pesanan.pelangganId);
    }

    emitPembayaranDiperbarui(data: {
        pesananId: string;
        statusTransaksi: string;
        pelangganId?: string | null;
    }) {
        this.kirim(
            EVENT_PEMBAYARAN_DIPERBARUI,
            { pesananId: data.pesananId, statusTransaksi: data.statusTransaksi, ts: Date.now() },
            data.pelangganId,
        );
    }

    private ringkas(p: PesananRingkas) {
        return {
            id: p.id,
            status: p.status,
            sumber: p.sumber,
            mejaNomor: p.mejaNomor ?? null,
            updatedAt: p.updatedAt ?? null,
            ts: Date.now(),
        };
    }

    private kirim(event: string, payload: unknown, pelangganId?: string | null) {
        if (!this.server) return;
        try {
            this.server.to(ROOM_STAF).emit(event, payload);
            if (pelangganId) {
                this.server.to(roomPelanggan(pelangganId)).emit(event, payload);
            }
        } catch (error) {
            this.logger.warn(`Gagal memancarkan event ${event}: ${(error as Error).message}`);
        }
    }
}
