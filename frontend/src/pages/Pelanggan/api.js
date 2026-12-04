import axios from 'axios';
import { API_BASE_URL, HEADER_NGROK, PAKAI_HEADER_NGROK } from '../../config/api';
import { ambilToken, bacaSesi, hapusSesi, simpanSesi } from './session';

/**
 * Klien HTTP khusus pelanggan. Dibuat dengan axios.create() sehingga TIDAK terkena interceptor token
 * karyawan (src/lib/http.js) dan sebaliknya.
 */
export const pelangganApi = axios.create({
  baseURL: API_BASE_URL,
  timeout: 20000,
  headers: PAKAI_HEADER_NGROK ? HEADER_NGROK : {},
});

pelangganApi.interceptors.request.use((config) => {
  const token = ambilToken();
  if (token && !config.headers.Authorization) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

let sedangPulih = null;

/** Sesi tamu kedaluwarsa (401): buat sesi baru memakai token meja yang tersimpan, lalu ulangi request SEKALI. */
pelangganApi.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error.config;
    const status = error.response?.status;
    if (status !== 401 || !config || config.__sudahDiulang || String(config.url).includes('/pelanggan/sesi')) {
      return Promise.reject(error);
    }
    const sesi = bacaSesi();
    const tokenMeja = sesi?.meja?.token;
    if (!tokenMeja) {
      hapusSesi();
      return Promise.reject(error);
    }
    try {
      if (!sedangPulih) {
        sedangPulih = pelangganApi
          .post('/pelanggan/sesi', { tokenMeja }, { headers: { Authorization: '' } })
          .then((res) => {
            simpanSesi({ token: res.data.access_token, pelanggan: res.data.pelanggan, meja: res.data.meja, tokenMeja });
            return res.data.access_token;
          })
          .finally(() => {
            sedangPulih = null;
          });
      }
      const tokenBaru = await sedangPulih;
      config.__sudahDiulang = true;
      config.headers.Authorization = `Bearer ${tokenBaru}`;
      return pelangganApi(config);
    } catch {
      hapusSesi();
      return Promise.reject(error);
    }
  },
);
