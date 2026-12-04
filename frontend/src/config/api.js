// Alamat backend. Atur lewat VITE_API_URL (lihat .env.example); bila kosong dipakai http://localhost:3000
// sehingga perilaku lama tidak berubah pada lingkungan pengembangan.
const bersihkan = (url) => String(url ?? '').trim().replace(/\/+$/, '');

export const API_BASE_URL = bersihkan(import.meta.env.VITE_API_URL) || 'http://localhost:3000';

// Socket.IO berjalan di server yang sama dengan REST API, kecuali diubah lewat VITE_SOCKET_URL.
export const SOCKET_URL = bersihkan(import.meta.env.VITE_SOCKET_URL) || API_BASE_URL;

// Ngrok (paket gratis) menyisipkan halaman peringatan untuk request dari browser kecuali header ini dikirim.
export const PAKAI_HEADER_NGROK = /ngrok/i.test(API_BASE_URL);
export const HEADER_NGROK = { 'ngrok-skip-browser-warning': 'true' };
