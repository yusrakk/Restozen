// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { halamanPelanggan, siapkanSesi } from '../../test/util';

const realtime = vi.hoisted(() => ({ opsi: null, tersambung: true }));
vi.mock('../../lib/useRealtime', () => ({
  SEMUA_EVENT: [],
  useRealtime: (opsi) => {
    realtime.opsi = opsi;
    return { tersambung: realtime.tersambung };
  },
}));
vi.mock('./api', () => ({ pelangganApi: { get: vi.fn(), post: vi.fn() } }));
vi.mock('./snap', () => ({ tampilkanSnap: vi.fn(), muatSnap: vi.fn(), urlSnapAman: () => true }));
import { pelangganApi } from './api';
import { tampilkanSnap } from './snap';
import DetailPesanan from './DetailPesanan';

const orderDasar = (o = {}) => ({
  id: 'order-1',
  kode: 'ABCD1234',
  status: 'DIBUAT',
  sumber: 'QR_PELANGGAN',
  mejaNomor: '5',
  totalHarga: 58000,
  catatan: 'tanpa cabai',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  items: [
    { productId: 'p1', nama: 'Nasi Goreng', gambarUrl: null, quantity: 2, hargaSatuan: 25000, subtotal: 50000 },
    { productId: 'p2', nama: 'Es Teh', gambarUrl: null, quantity: 1, hargaSatuan: 8000, subtotal: 8000 },
  ],
  pembayaran: { status: 'BELUM_BAYAR', metode: null, dibayarPada: null, transaksiTerakhir: null },
  bisaBayarOnline: true,
  ...o,
});

// "database" palsu di sisi backend: tes mengubahnya untuk meniru perubahan dari sistem internal / Midtrans
let basisData;
function pasangApi({ online = true } = {}) {
  pelangganApi.get.mockImplementation(async (url) => {
    if (url === '/pelanggan/pesanan/order-1') {
      if (basisData === 404) throw { response: { status: 404, data: {} } };
      return { data: basisData };
    }
    if (url === '/pelanggan/pembayaran/konfigurasi') return { data: { aktif: online } };
    throw new Error(`GET tak terduga ${url}`);
  });
  pelangganApi.post.mockImplementation(async (url) => {
    if (url === '/pelanggan/pesanan/order-1/bayar') {
      return { data: { snapToken: 'snap-tok', snapJsUrl: 'https://app.sandbox.midtrans.com/snap/snap.js', clientKey: 'CK', grossAmount: 58000 } };
    }
    if (url === '/pelanggan/pesanan/order-1/sinkron-pembayaran') return { data: { ...basisData, sinkron: true } };
    throw new Error(`POST tak terduga ${url}`);
  });
}

const tampilkan = (masuk = '/pesanan/order-1') => render(halamanPelanggan(<DetailPesanan />, { path: '/pesanan/:id', masuk }));
const langkahAktif = () => document.querySelector('[aria-current="step"]')?.textContent ?? '';

describe('DetailPesanan (tracking & pembayaran)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
    siapkanSesi();
    realtime.opsi = null;
    realtime.tersambung = true;
    basisData = orderDasar();
    pasangApi();
  });
  afterEach(() => cleanup());

  it('menampilkan nomor pesanan, meja, item, total, dan status dari backend', async () => {
    basisData = orderDasar({ status: 'DIBUAT', pembayaran: { status: 'LUNAS', metode: 'MIDTRANS_QRIS' }, bisaBayarOnline: false });
    tampilkan();
    expect(await screen.findByText('#ABCD1234')).toBeTruthy();
    expect(screen.getAllByText(/Meja 5/).length).toBeGreaterThan(0); // lencana header + info pesanan
    expect(screen.getByText('Nasi Goreng')).toBeTruthy();
    expect(screen.getByText(/tanpa cabai/)).toBeTruthy();
    expect(screen.getAllByText(/58[.,]000/).length).toBeGreaterThan(0);
    expect(langkahAktif()).toMatch(/Pesanan diterima/);
    expect(screen.getByText('Real-time')).toBeTruthy();
  });

  it.each([
    ['DIBUAT', /Pesanan diterima/],
    ['SELESAI', /Siap disajikan/],
  ])('status %s ditampilkan sesuai data database', async (status, harapan) => {
    basisData = orderDasar({ status, pembayaran: { status: 'LUNAS', metode: 'MIDTRANS_QRIS' }, bisaBayarOnline: false });
    tampilkan();
    await screen.findByText('#ABCD1234');
    expect(langkahAktif()).toMatch(harapan);
  });

  it('status DIBAYAR: semua langkah selesai', async () => {
    basisData = orderDasar({ status: 'DIBAYAR', pembayaran: { status: 'LUNAS', metode: 'MIDTRANS_QRIS' }, bisaBayarOnline: false });
    tampilkan();
    await screen.findByText('#ABCD1234');
    expect(document.querySelector('[aria-current="step"]')).toBeNull();
    expect(screen.getByText(/Pembayaran diterima \(online\)/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Bayar sekarang/ })).toBeNull();
  });

  it('pesanan belum dibayar tidak menampilkan tracking aktif dan meminta menyelesaikan pembayaran dulu', async () => {
    basisData = orderDasar({ status: 'DIBUAT', pembayaran: { status: 'BELUM_BAYAR' }, bisaBayarOnline: true });
    tampilkan();
    expect(await screen.findByText(/Pesanan belum dibayar/i)).toBeTruthy();
    expect(screen.getByText(/Selesaikan pembayaran sebelum melanjutkan tracking pesanan/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Bayar sekarang/ })).toBeTruthy();
    expect(document.querySelector('[aria-current="step"]')).toBeNull();
  });

  it('event real-time dari backend memperbarui status seketika, lalu data lengkap diambil ulang', async () => {
    basisData = orderDasar({ status: 'DIBUAT', pembayaran: { status: 'LUNAS', metode: 'MIDTRANS_QRIS' }, bisaBayarOnline: false });
    tampilkan();
    await screen.findByText('#ABCD1234');
    expect(langkahAktif()).toMatch(/Pesanan diterima/);
    const awal = pelangganApi.get.mock.calls.filter((c) => c[0].startsWith('/pelanggan/pesanan/')).length;

    // Koki menandai SELESAI di sistem internal -> backend memancarkan event
    basisData = orderDasar({ status: 'SELESAI', pembayaran: { status: 'LUNAS', metode: 'MIDTRANS_QRIS' }, bisaBayarOnline: false });
    await act(async () => {
      realtime.opsi.onEvent('pesanan:diperbarui', { id: 'order-1', status: 'SELESAI' });
    });
    expect(langkahAktif()).toMatch(/Siap disajikan/);
    await waitFor(() => expect(pelangganApi.get.mock.calls.filter((c) => c[0].startsWith('/pelanggan/pesanan/')).length).toBeGreaterThan(awal));
  });

  it('event milik pesanan lain diabaikan', async () => {
    basisData = orderDasar({ status: 'DIBUAT', pembayaran: { status: 'LUNAS', metode: 'MIDTRANS_QRIS' }, bisaBayarOnline: false });
    tampilkan();
    await screen.findByText('#ABCD1234');
    const awal = pelangganApi.get.mock.calls.length;
    await act(async () => {
      realtime.opsi.onEvent('pesanan:diperbarui', { id: 'order-LAIN', status: 'DIBAYAR' });
    });
    expect(langkahAktif()).toMatch(/Pesanan diterima/);
    expect(pelangganApi.get.mock.calls.length).toBe(awal);
  });

  it('polling cadangan (onPoll) mengambil status terbaru dari backend', async () => {
    basisData = orderDasar({ status: 'DIBUAT', pembayaran: { status: 'LUNAS', metode: 'MIDTRANS_QRIS' }, bisaBayarOnline: false });
    realtime.tersambung = false;
    tampilkan();
    await screen.findByText('#ABCD1234');
    expect(screen.getByText('Memperbarui…')).toBeTruthy();
    basisData = orderDasar({ status: 'SELESAI', pembayaran: { status: 'LUNAS', metode: 'MIDTRANS_QRIS' }, bisaBayarOnline: false });
    await act(async () => {
      await realtime.opsi.onPoll();
    });
    expect(langkahAktif()).toMatch(/Siap disajikan/);
  });

  describe('pembayaran Midtrans', () => {
    it('"Bayar sekarang" membuat transaksi di backend lalu membuka Snap dengan token dari server', async () => {
      const user = userEvent.setup();
      tampilkan();
      await user.click(await screen.findByRole('button', { name: /Bayar sekarang/ }));
      await waitFor(() => expect(tampilkanSnap).toHaveBeenCalledTimes(1));
      expect(pelangganApi.post).toHaveBeenCalledWith('/pelanggan/pesanan/order-1/bayar');
      const [argumen, callbacks] = tampilkanSnap.mock.calls[0];
      expect(argumen).toEqual({ snapToken: 'snap-tok', snapJsUrl: 'https://app.sandbox.midtrans.com/snap/snap.js', clientKey: 'CK' });
      expect(Object.keys(callbacks).sort()).toEqual(['onClose', 'onError', 'onPending', 'onSuccess']);
    });

    it('callback sukses dari Snap BUKAN bukti bayar: status baru lunas setelah backend memverifikasi', async () => {
      const user = userEvent.setup();
      tampilkan();
      await user.click(await screen.findByRole('button', { name: /Bayar sekarang/ }));
      await waitFor(() => expect(tampilkanSnap).toHaveBeenCalled());
      const { onSuccess } = tampilkanSnap.mock.calls[0][1];

      // browser mengklaim sukses, tetapi backend (Midtrans) belum mengonfirmasi -> tetap belum lunas
      basisData = orderDasar({ pembayaran: { status: 'MENUNGGU' } });
      await act(async () => {
        await onSuccess({ transaction_status: 'settlement' });
      });
      expect(pelangganApi.post).toHaveBeenCalledWith('/pelanggan/pesanan/order-1/sinkron-pembayaran');
      expect(screen.queryByText(/Pembayaran diterima/)).toBeNull();
      expect(screen.getAllByText(/Menunggu pembayaran/).length).toBeGreaterThan(0);

      // setelah backend memverifikasi (webhook/status API) barulah tampil lunas
      basisData = orderDasar({ pembayaran: { status: 'LUNAS', metode: 'MIDTRANS_GOPAY' }, bisaBayarOnline: false });
      await act(async () => {
        realtime.opsi.onEvent('pembayaran:diperbarui', { pesananId: 'order-1', statusTransaksi: 'BERHASIL' });
      });
      expect(await screen.findByText(/Pembayaran diterima \(online\)/)).toBeTruthy();
      expect(screen.queryByRole('button', { name: /Bayar sekarang|Lanjutkan pembayaran/ })).toBeNull();
    });

    it('status MENUNGGU: tersedia "Lanjutkan pembayaran" dan "Cek status pembayaran"', async () => {
      basisData = orderDasar({ pembayaran: { status: 'MENUNGGU' } });
      const user = userEvent.setup();
      tampilkan();
      expect(await screen.findByRole('button', { name: /Lanjutkan pembayaran/ })).toBeTruthy();
      basisData = orderDasar({ pembayaran: { status: 'LUNAS', metode: 'MIDTRANS_QRIS' }, bisaBayarOnline: false });
      await user.click(screen.getByRole('button', { name: /Cek status pembayaran/ }));
      expect((await screen.findAllByText(/Pembayaran diterima/)).length).toBeGreaterThan(0); // teks + toast
    });

    it.each([
      ['GAGAL', /Pembayaran gagal/],
      ['KEDALUWARSA', /Pembayaran kedaluwarsa/],
      ['DIBATALKAN', /Pembayaran dibatalkan/],
    ])('status %s ditampilkan dan pelanggan dapat mencoba lagi', async (status, label) => {
      basisData = orderDasar({ pembayaran: { status } });
      tampilkan();
      expect((await screen.findAllByText(label)).length).toBeGreaterThan(0);
      expect(screen.getByRole('button', { name: /Bayar sekarang/ })).toBeTruthy();
    });

    it('pesanan sudah dibayar (409 dari backend) -> pemberitahuan dan data dimuat ulang', async () => {
      pelangganApi.post.mockImplementation(async (url) => {
        if (url.endsWith('/bayar')) throw { response: { status: 409, data: { message: 'Pesanan ini sudah dibayar' } } };
        return { data: basisData };
      });
      const user = userEvent.setup();
      tampilkan();
      await user.click(await screen.findByRole('button', { name: /Bayar sekarang/ }));
      await waitFor(() => expect(pelangganApi.post).toHaveBeenCalled());
      expect(tampilkanSnap).not.toHaveBeenCalled();
    });

    it('pesanan belum dibayar tetap diblokir dari tracking aktif meski pembayaran online tidak tersedia', async () => {
      pasangApi({ online: false });
      tampilkan();
      await screen.findByText('#ABCD1234');
      expect(screen.getByText(/Pesanan belum dibayar/i)).toBeTruthy();
      expect(screen.getByText(/Selesaikan pembayaran sebelum melanjutkan tracking pesanan/i)).toBeTruthy();
      expect(screen.queryByRole('button', { name: /Bayar sekarang/ })).toBeNull();
      expect(document.querySelector('[aria-current="step"]')).toBeNull();
    });

    it('dari checkout "Pesan & Bayar Online": Snap terbuka otomatis tepat satu kali', async () => {
      tampilkan({ pathname: '/pesanan/order-1', state: { bayarOnline: true } });
      await waitFor(() => expect(tampilkanSnap).toHaveBeenCalledTimes(1));
      await new Promise((r) => setTimeout(r, 50));
      expect(tampilkanSnap).toHaveBeenCalledTimes(1);
    });

    it('kembali dari redirect Midtrans: parameter URL tidak dipercaya, backend yang memverifikasi', async () => {
      tampilkan('/pesanan/order-1?order_id=RZ-1&status_code=200&transaction_status=settlement');
      await screen.findByText('#ABCD1234');
      await waitFor(() => expect(pelangganApi.post).toHaveBeenCalledWith('/pelanggan/pesanan/order-1/sinkron-pembayaran'));
      expect(screen.queryByText(/Pembayaran diterima/)).toBeNull(); // backend belum menyatakan lunas
    });
  });

  it('pesanan milik orang lain / tidak ada (404) -> pesan tidak ditemukan', async () => {
    basisData = 404;
    tampilkan();
    expect(await screen.findByText('Pesanan tidak ditemukan')).toBeTruthy();
  });

  it('tanpa sesi tamu -> penjelasan perlu memindai QR', async () => {
    localStorage.clear();
    tampilkan();
    expect(await screen.findByText('Sesi tidak ditemukan')).toBeTruthy();
    expect(pelangganApi.get).not.toHaveBeenCalledWith('/pelanggan/pesanan/order-1');
  });

  it('gagal memuat (jaringan) -> tombol coba lagi', async () => {
    pelangganApi.get.mockImplementation(async (url) => {
      if (url === '/pelanggan/pembayaran/konfigurasi') return { data: { aktif: true } };
      throw {};
    });
    tampilkan();
    expect(await screen.findByText('Gagal memuat pesanan')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Coba lagi/ })).toBeTruthy();
  });
});
