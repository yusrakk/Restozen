import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

/** Menghapus properti `password` (hash) dari response secara rekursif. */
export function hapusPassword<T>(value: T): T {
    if (Array.isArray(value)) {
        return value.map((v) => hapusPassword(v)) as unknown as T;
    }
    if (value && typeof value === 'object' && !(value instanceof Date)) {
        const out: Record<string, unknown> = {};
        for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
            if (key === 'password') continue;
            out[key] = hapusPassword(val);
        }
        return out as T;
    }
    return value;
}

/**
 * Endpoint lama (mis. GET /karyawan, GET /pesanan) mengembalikan record Karyawan lengkap
 * termasuk hash password. Interceptor ini memastikan hash tidak pernah keluar dari API.
 */
@Injectable()
export class OmitPasswordInterceptor implements NestInterceptor {
    intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
        return next.handle().pipe(map((data) => hapusPassword(data)));
    }
}
