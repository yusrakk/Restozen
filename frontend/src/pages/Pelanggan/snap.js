// Pemuat Midtrans Snap (snap.js). Client key bersifat publik; server key TIDAK pernah ada di frontend.

const HOST_SNAP_AMAN = ['https://app.sandbox.midtrans.com/', 'https://app.midtrans.com/'];

/** Hanya memuat skrip dari domain resmi Midtrans (pertahanan tambahan bila konfigurasi backend keliru). */
export const urlSnapAman = (url) => typeof url === 'string' && HOST_SNAP_AMAN.some((h) => url.startsWith(h));

let skripSedangDimuat = null;

export function muatSnap(snapJsUrl, clientKey) {
  if (!urlSnapAman(snapJsUrl)) return Promise.reject(new Error('Alamat Snap tidak valid'));
  if (typeof window !== 'undefined' && window.snap) return Promise.resolve(window.snap);
  if (!skripSedangDimuat) {
    skripSedangDimuat = new Promise((resolve, reject) => {
      const skrip = document.createElement('script');
      skrip.src = snapJsUrl;
      skrip.setAttribute('data-client-key', clientKey);
      skrip.async = true;
      skrip.onload = () => (window.snap ? resolve(window.snap) : reject(new Error('Snap tidak tersedia')));
      skrip.onerror = () => {
        skripSedangDimuat = null;
        reject(new Error('Gagal memuat Midtrans Snap. Periksa koneksi internet Anda.'));
      };
      document.body.appendChild(skrip);
    });
  }
  return skripSedangDimuat;
}

/**
 * Menampilkan popup pembayaran Snap. Callback hanya untuk UX (menutup popup, menampilkan pesan):
 * status pembayaran yang sah SELALU berasal dari backend (webhook / pengecekan server-to-server).
 */
export async function tampilkanSnap({ snapToken, snapJsUrl, clientKey }, callbacks) {
  const snap = await muatSnap(snapJsUrl, clientKey);
  snap.pay(snapToken, callbacks);
}
