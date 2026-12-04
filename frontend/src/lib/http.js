import axios from 'axios';
import { API_BASE_URL, HEADER_NGROK, PAKAI_HEADER_NGROK } from '../config/api';

/** Header Authorization untuk karyawan (token disimpan Login.jsx di localStorage). */
export function staffAuthHeader() {
  const token = localStorage.getItem('token');
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(PAKAI_HEADER_NGROK ? HEADER_NGROK : {}),
  };
}

export function hapusSesiStaf() {
  localStorage.removeItem('token');
  localStorage.removeItem('role');
  localStorage.removeItem('karyawanId');
}

let terpasang = false;

/**
 * Memasang interceptor pada instance axios global (dipakai semua halaman karyawan):
 *  - menambahkan "Authorization: Bearer <token>" ke setiap request menuju API backend, karena endpoint
 *    internal kini dilindungi JWT + role;
 *  - bila backend menjawab 401 (token kedaluwarsa), sesi dibersihkan dan pengguna diarahkan ke /login.
 * Modul pelanggan memakai instance axios terpisah (axios.create) sehingga tidak terpengaruh.
 */
export function pasangHttpStaf() {
  if (terpasang) return;
  terpasang = true;

  axios.interceptors.request.use((config) => {
    const url = String(config.url ?? '');
    if (url.startsWith(API_BASE_URL)) {
      const header = staffAuthHeader();
      Object.entries(header).forEach(([k, v]) => {
        if (!config.headers[k]) config.headers[k] = v;
      });
    }
    return config;
  });

  axios.interceptors.response.use(
    (response) => response,
    (error) => {
      const status = error?.response?.status;
      const url = String(error?.config?.url ?? '');
      if (
        status === 401 &&
        url.startsWith(API_BASE_URL) &&
        !url.includes('/auth/login') &&
        localStorage.getItem('token')
      ) {
        hapusSesiStaf();
        window.location.assign('/login');
      }
      return Promise.reject(error);
    },
  );
}
