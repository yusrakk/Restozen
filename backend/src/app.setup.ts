import { INestApplication, ValidationPipe } from '@nestjs/common';
import { CorsIoAdapter } from './realtime/cors-io.adapter';

/**
 * Konfigurasi aplikasi yang dipakai bersama oleh main.ts dan test e2e,
 * sehingga perilaku test sama dengan aplikasi yang dijalankan.
 *  - CORS_ORIGINS (opsional, dipisah koma): batasi origin yang boleh memanggil API/Socket.IO.
 *    Bila kosong, perilaku lama dipertahankan (semua origin diizinkan).
 *  - TRUST_PROXY (opsional): mis. "1" bila di belakang Nginx/Ngrok agar req.ip benar.
 */
export function configureApp(app: INestApplication) {
    app.useGlobalPipes(new ValidationPipe({ transform: true }));

    const origins = (process.env.CORS_ORIGINS ?? '')
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean);

    if (origins.length > 0) {
        app.enableCors({ origin: origins, credentials: true });
        app.useWebSocketAdapter(new CorsIoAdapter(app, origins));
    } else {
        app.enableCors();
    }

    if (process.env.TRUST_PROXY) {
        const trust = process.env.TRUST_PROXY;
        (app.getHttpAdapter().getInstance() as any).set('trust proxy', /^\d+$/.test(trust) ? Number(trust) : trust);
    }
}
