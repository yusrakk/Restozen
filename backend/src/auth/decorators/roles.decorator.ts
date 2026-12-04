import { SetMetadata } from '@nestjs/common';
import { AppRole } from '../auth.types';

export const ROLES_KEY = 'roles';

/** Membatasi endpoint ke role tertentu (jabatan karyawan atau PELANGGAN). */
export const Roles = (...roles: AppRole[]) => SetMetadata(ROLES_KEY, roles);
