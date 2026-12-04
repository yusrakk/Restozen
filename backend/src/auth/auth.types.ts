import { Jabatan } from '@prisma/client';

/** Role pelanggan (tamu yang memindai QR Code). Bukan jabatan karyawan, jadi tidak masuk enum Jabatan. */
export const ROLE_PELANGGAN = 'PELANGGAN' as const;

/** Semua role yang dikenal sistem: jabatan karyawan + pelanggan. */
export type AppRole = Jabatan | typeof ROLE_PELANGGAN;

/** Role internal (karyawan) — dipakai untuk membatasi endpoint operasional. */
export const ROLE_INTERNAL: Jabatan[] = [
  Jabatan.KEPALA_TOKO,
  Jabatan.KASIR,
  Jabatan.KOKI,
  Jabatan.WAITER,
];

/** Bentuk `req.user` setelah JwtStrategy.validate */
export interface AuthUser {
  id: number | string;
  role: AppRole;
  jabatan?: Jabatan | typeof ROLE_PELANGGAN;
  nama?: string | null;
  [key: string]: unknown;
}

export interface CustomerUser extends AuthUser {
  id: string;
  role: typeof ROLE_PELANGGAN;
}
