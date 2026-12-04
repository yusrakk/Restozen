import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Jabatan } from '@prisma/client';
import { Observable } from 'rxjs';

/**
 * Saat Koki memperbarui pesanan, `kokiId` selalu diisi dari akun yang login (bukan dari body),
 * sehingga riwayat "siapa yang memasak" benar walau klien lama mengirim ID tetap.
 */
@Injectable()
export class BindKokiInterceptor implements NestInterceptor {
    intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
        const req = context.switchToHttp().getRequest();
        if (req.user?.role === Jabatan.KOKI && req.body && typeof req.body === 'object') {
            if ('status' in req.body || 'kokiId' in req.body) {
                req.body.kokiId = req.user.id;
            }
        }
        return next.handle();
    }
}
