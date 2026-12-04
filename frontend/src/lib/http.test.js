// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import { API_BASE_URL } from '../config/api';
import { pasangHttpStaf, staffAuthHeader } from './http';

const adapterOk = (tangkap) => async (config) => {
  tangkap(config);
  return { data: { ok: true }, status: 200, statusText: 'OK', headers: {}, config };
};
const adapter401 = async (config) => {
  const err = new axios.AxiosError('Unauthorized', 'ERR_BAD_REQUEST', config, null, { status: 401, data: {}, headers: {}, config });
  throw err;
};

describe('interceptor HTTP karyawan', () => {
  beforeAll(() => pasangHttpStaf());
  beforeEach(() => {
    localStorage.clear();
    delete window.location;
    window.location = { assign: vi.fn() };
  });
  afterEach(() => vi.restoreAllMocks());

  it('menambahkan Bearer token ke request menuju API backend', async () => {
    localStorage.setItem('token', 'jwt-staf');
    let config;
    await axios.get(`${API_BASE_URL}/pesanan`, { adapter: adapterOk((c) => (config = c)) });
    expect(config.headers.Authorization).toBe('Bearer jwt-staf');
  });

  it('TIDAK mengirim token ke domain lain', async () => {
    localStorage.setItem('token', 'jwt-staf');
    let config;
    await axios.get('https://pihak-ketiga.example/data', { adapter: adapterOk((c) => (config = c)) });
    expect(config.headers.Authorization).toBeUndefined();
  });

  it('tidak menimpa header Authorization yang sudah ada (mis. halaman Karyawan)', async () => {
    localStorage.setItem('token', 'jwt-staf');
    let config;
    await axios.get(`${API_BASE_URL}/karyawan`, { headers: { Authorization: 'Bearer lain' }, adapter: adapterOk((c) => (config = c)) });
    expect(config.headers.Authorization).toBe('Bearer lain');
  });

  it('tanpa token tidak menambah header', async () => {
    let config;
    await axios.get(`${API_BASE_URL}/menu`, { adapter: adapterOk((c) => (config = c)) });
    expect(config.headers.Authorization).toBeUndefined();
    expect(staffAuthHeader()).toEqual({});
  });

  it('401 dari backend (token kedaluwarsa) -> sesi dibersihkan dan diarahkan ke /login', async () => {
    localStorage.setItem('token', 'jwt-basi');
    localStorage.setItem('role', 'KASIR');
    localStorage.setItem('karyawanId', '3');
    await expect(axios.get(`${API_BASE_URL}/pesanan`, { adapter: adapter401 })).rejects.toBeTruthy();
    expect(localStorage.getItem('token')).toBeNull();
    expect(localStorage.getItem('role')).toBeNull();
    expect(localStorage.getItem('karyawanId')).toBeNull();
    expect(window.location.assign).toHaveBeenCalledWith('/login');
  });

  it('401 pada endpoint login (salah sandi) tidak memicu pengalihan', async () => {
    localStorage.setItem('token', 'jwt-lama');
    await expect(axios.post(`${API_BASE_URL}/auth/login`, {}, { adapter: adapter401 })).rejects.toBeTruthy();
    expect(window.location.assign).not.toHaveBeenCalled();
    expect(localStorage.getItem('token')).toBe('jwt-lama');
  });

  it('instance pelanggan (axios.create) tidak terpengaruh interceptor karyawan', async () => {
    localStorage.setItem('token', 'jwt-staf');
    const klien = axios.create({ baseURL: API_BASE_URL });
    let config;
    await klien.get('/pelanggan/menu', { adapter: adapterOk((c) => (config = c)) });
    expect(config.headers.Authorization).toBeUndefined();
  });
});
