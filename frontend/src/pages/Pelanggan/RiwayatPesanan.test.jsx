// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import PelangganProvider from './PelangganProvider';
import { siapkanSesi } from '../../test/util';

const realtime = vi.hoisted(() => ({ opsi: null }));
vi.mock('../../lib/useRealtime', () => ({
  SEMUA_EVENT: [],
  useRealtime: (opsi) => {
    realtime.opsi = opsi;
    return { tersambung: true };
  },
}));
vi.mock('./api', () => ({ pelangganApi: { get: vi.fn(), post: vi.fn() } }));
import { pelangganApi } from './api';
import RiwayatPesanan from './RiwayatPesanan';

const pesanan = (o) => ({
  id: 'id-' + o.kode,
  status: 'DIBUAT',
  mejaNomor: '5',
  totalHarga: 33000,
  createdAt: new Date().toISOString(),
  items: [{ nama: 'Nasi Goreng', quantity: 1 }, { nama: 'Es Teh', quantity: 1 }],
  pembayaran: { status: 'BELUM_BAYAR' },
  ...o,
});

const tampilkan = () =>
  render(
    <MemoryRouter>
      <PelangganProvider>
        <RiwayatPesanan />
      </PelangganProvider>
    </MemoryRouter>,
  );

describe('RiwayatPesanan', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
  });
  afterEach(() => cleanup());

  it('menampilkan daftar pesanan pelanggan beserta status pesanan & pembayaran', async () => {
    siapkanSesi();
    pelangganApi.get.mockResolvedValue({
      data: [
        pesanan({ kode: 'AAAA1111', status: 'DIBAYAR', pembayaran: { status: 'LUNAS' } }),
        pesanan({ kode: 'BBBB2222', status: 'SELESAI', pembayaran: { status: 'MENUNGGU' } }),
      ],
    });
    tampilkan();
    expect(await screen.findByText('#AAAA1111')).toBeTruthy();
    expect(screen.getByText('#BBBB2222')).toBeTruthy();
    expect(pelangganApi.get).toHaveBeenCalledWith('/pelanggan/pesanan');
    expect(screen.getAllByText('Nasi Goreng ×1, +1 lainnya').length).toBe(2);
    expect(screen.getByText('Lunas')).toBeTruthy();
    expect(screen.getByText('Menunggu pembayaran')).toBeTruthy();
    expect(screen.getByText('Selesai')).toBeTruthy();
    expect(screen.getByText('Siap disajikan')).toBeTruthy();
    expect(screen.getByText('#AAAA1111').closest('a').getAttribute('href')).toBe('/pesanan/id-AAAA1111');
  });

  it('event real-time memuat ulang daftar', async () => {
    siapkanSesi();
    pelangganApi.get.mockResolvedValueOnce({ data: [pesanan({ kode: 'AAAA1111' })] });
    tampilkan();
    await screen.findByText('#AAAA1111');
    pelangganApi.get.mockResolvedValueOnce({ data: [pesanan({ kode: 'AAAA1111', status: 'SELESAI' })] });
    await act(async () => {
      await realtime.opsi.onEvent('pesanan:diperbarui', { id: 'id-AAAA1111', status: 'SELESAI' });
    });
    expect(await screen.findByText('Siap disajikan')).toBeTruthy();
  });

  it('belum ada pesanan -> empty state', async () => {
    siapkanSesi();
    pelangganApi.get.mockResolvedValue({ data: [] });
    tampilkan();
    expect(await screen.findByText('Belum ada pesanan')).toBeTruthy();
  });

  it('gagal memuat -> pesan galat dan tombol coba lagi', async () => {
    siapkanSesi();
    pelangganApi.get.mockRejectedValue({});
    tampilkan();
    expect(await screen.findByText('Gagal memuat riwayat')).toBeTruthy();
  });

  it('tanpa sesi -> tidak memanggil API dan menjelaskan cara memulai', async () => {
    tampilkan();
    expect(await screen.findByText('Belum ada riwayat')).toBeTruthy();
    expect(pelangganApi.get).not.toHaveBeenCalled();
  });
});
