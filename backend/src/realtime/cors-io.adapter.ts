import { IoAdapter } from '@nestjs/platform-socket.io';

/** Adapter Socket.IO yang membatasi origin sesuai CORS_ORIGINS (bila diisi). */
export class CorsIoAdapter extends IoAdapter {
    constructor(app: any, private readonly origins: string[]) {
        super(app);
    }

    createIOServer(port: number, options?: any) {
        return super.createIOServer(port, {
            ...options,
            cors: { origin: this.origins, credentials: true },
        });
    }
}
