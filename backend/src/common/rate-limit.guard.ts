import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

export const RATE_LIMIT_KEY = 'rate_limit';

export interface RateLimitOptions {
    /** Jumlah maksimum permintaan dalam satu jendela waktu. */
    limit: number;
    /** Panjang jendela waktu (ms). */
    windowMs: number;
    /**
     * Kunci pembatasan. 'user' = id pelanggan/karyawan (disarankan: banyak tamu berbagi IP WiFi restoran),
     * 'meja' = token meja pada body, 'ip' = alamat IP klien.
     */
    by?: 'user' | 'meja' | 'ip';
}

export const RateLimit = (options: RateLimitOptions) => SetMetadata(RATE_LIMIT_KEY, options);

/** Pembatas laju sederhana (in-memory, sliding window) untuk endpoint publik/pelanggan. */
@Injectable()
export class RateLimitGuard implements CanActivate {
    private readonly hits = new Map<string, number[]>();

    constructor(private readonly reflector: Reflector) { }

    canActivate(context: ExecutionContext): boolean {
        const options = this.reflector.get<RateLimitOptions | undefined>(RATE_LIMIT_KEY, context.getHandler());
        if (!options) return true;

        const req = context.switchToHttp().getRequest();
        const by = options.by ?? 'ip';
        const bagian =
            by === 'user' ? req.user?.id : by === 'meja' ? req.body?.tokenMeja : undefined;
        const key = `${context.getClass().name}.${context.getHandler().name}:${bagian ?? req.ip ?? 'anon'}`;

        const now = Date.now();
        const recent = (this.hits.get(key) ?? []).filter((t) => now - t < options.windowMs);
        if (recent.length >= options.limit) {
            this.hits.set(key, recent);
            throw new HttpException(
                'Terlalu banyak permintaan. Silakan coba lagi sebentar lagi.',
                HttpStatus.TOO_MANY_REQUESTS,
            );
        }
        recent.push(now);
        this.hits.set(key, recent);

        if (this.hits.size > 5000) this.bersihkan(now, options.windowMs);
        return true;
    }

    private bersihkan(now: number, windowMs: number) {
        for (const [k, v] of this.hits) {
            if (v.every((t) => now - t >= windowMs)) this.hits.delete(k);
        }
    }
}
