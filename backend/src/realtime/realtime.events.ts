/** Nama event Socket.IO (server -> klien). */
export const EVENT_PESANAN_BARU = 'pesanan:baru';
export const EVENT_PESANAN_DIPERBARUI = 'pesanan:diperbarui';
export const EVENT_PEMBAYARAN_DIPERBARUI = 'pembayaran:diperbarui';

/** Nama room. */
export const ROOM_STAF = 'staf';
export const roomPelanggan = (pelangganId: string) => `pelanggan:${pelangganId}`;
