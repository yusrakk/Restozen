import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppRole } from '../auth.types';
import { ROLES_KEY } from '../decorators/roles.decorator';

/**
 * Membatasi akses berdasarkan @Roles(). Harus dipasang SETELAH JwtAuthGuard.
 * Perbaikan dari versi awal: membaca `user.role` (diisi JwtStrategy) dengan fallback ke
 * `user.jabatan`, serta mendukung metadata di level handler maupun class.
 */
@Injectable()
export class RolesGuard implements CanActivate {
    constructor(private readonly reflector: Reflector) { }

    canActivate(context: ExecutionContext): boolean {
        const requiredRoles = this.reflector.getAllAndOverride<AppRole[] | undefined>(ROLES_KEY, [
            context.getHandler(),
            context.getClass(),
        ]);
        if (!requiredRoles || requiredRoles.length === 0) {
            return true;
        }

        const { user } = context.switchToHttp().getRequest();
        const role: AppRole | undefined = user?.role ?? user?.jabatan;
        if (!user || !role || !requiredRoles.includes(role)) {
            throw new ForbiddenException('You do not have permission to access this resource');
        }

        return true;
    }
}
