import {
    OnGatewayConnection,
    OnGatewayInit,
    WebSocketGateway,
    WebSocketServer,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Server, Socket } from 'socket.io';
import { RealtimeService } from './realtime.service';
import { ROOM_STAF, roomPelanggan } from './realtime.events';
import { ROLE_PELANGGAN } from '../auth/auth.types';

/**
 * Gateway Socket.IO. Klien wajib membawa JWT (handshake.auth.token atau header Authorization).
 *  - Pelanggan otomatis masuk room miliknya sendiri -> hanya menerima event pesanannya.
 *  - Karyawan masuk room staf -> menerima event semua pesanan.
 * Klien tidak dapat memilih room sendiri.
 */
@WebSocketGateway({ cors: { origin: true, credentials: true } })
export class RealtimeGateway implements OnGatewayInit, OnGatewayConnection {
    private readonly logger = new Logger(RealtimeGateway.name);

    @WebSocketServer()
    server!: Server;

    constructor(
        private readonly jwtService: JwtService,
        private readonly realtime: RealtimeService,
    ) { }

    afterInit(server: Server) {
        this.realtime.setServer(server);
    }

    async handleConnection(client: Socket) {
        const token = this.ambilToken(client);
        if (!token) {
            return this.tolak(client, 'Token tidak ditemukan');
        }
        try {
            const payload = await this.jwtService.verifyAsync(token);
            if (payload?.role === ROLE_PELANGGAN) {
                await client.join(roomPelanggan(String(payload.sub)));
            } else if (payload?.role) {
                await client.join(ROOM_STAF);
                await client.join(`role:${payload.role}`);
            } else {
                return this.tolak(client, 'Token tidak valid');
            }
            client.data.role = payload.role;
        } catch {
            return this.tolak(client, 'Token tidak valid atau kedaluwarsa');
        }
    }

    private ambilToken(client: Socket): string | undefined {
        const auth = client.handshake.auth?.token;
        if (typeof auth === 'string' && auth.length > 0) return auth.replace(/^Bearer\s+/i, '');
        const header = client.handshake.headers?.authorization;
        if (typeof header === 'string' && /^Bearer\s+/i.test(header)) {
            return header.replace(/^Bearer\s+/i, '');
        }
        return undefined;
    }

    private tolak(client: Socket, pesan: string) {
        this.logger.debug(`Koneksi ditolak: ${pesan}`);
        client.emit('auth_error', { message: pesan });
        client.disconnect(true);
    }
}
