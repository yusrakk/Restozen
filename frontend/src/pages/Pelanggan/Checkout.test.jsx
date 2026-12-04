// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MENU_CONTOH, halamanPelanggan, siapkanSesi } from '../../test/util';

vi.mock('./api', () => ({ pelangganApi: { get: vi.fn(), post: vi.fn() } }));
import { pelangganApi } from './api';
import Checkout from './Checkout';
import Keranjang from './Keranjang';

const keranjangAwal = [
  { productId: 'p1', nama: 'Nasi Goreng', harga: 25000, gambarUrl: null, quantity: 2 },
  { productId: 'p2', nama: 'Es Teh', harga: 8000, gambarUrl: null, quantity: 1 },
];

function siapkan({ cart = keranjangAwal, online = true, menu = MENU_CONTOH } = {}) {
  localStorage.clear();
  sessionStorage.clear();
  siapkanSesi();
  localStorage.setItem('rz_keranjang_tok-meja-5', JSON.stringify(cart));
  pelangganApi.get.mockImplementation(async (url) => {
    if (url === '/pelanggan/menu') return { data: menu };
    if (url === '/pelanggan/pembayaran/konfigurasi') return { data: { aktif: online } };
    throw new Error(`GET tak terduga ${url}`);
  });
}

describe('Checkout', () => {
  beforeEach(() => vi.resetAllMocks());
  afterEach(() => cleanup());

  it('menampilkan nomor meja, rincian item, dan total pembayaran', async () => {
    siapkan();
    render(halamanPelanggan(<Checkout />, { path: '/checkout', masuk: '/checkout' }));
    expect(await screen.findByText('Total pembayaran')).toBeTruthy();
    expect(screen.getAllByText('5').length).toBeGreaterThan(0); // nomor meja
    expect(screen.getByText('Nasi Goreng')).toBeTruthy();
    expect(screen.getByText(/2 × /)).toBeTruthy();
    expect(screen.getAllByText(/58[.,]000/).length).toBeGreaterThan(0);
  });

  it('mengirim HANYA id & jumlah (tanpa harga/total/status) + Idempotency-Key, lalu berpindah ke halaman pesanan dan mengosongkan keranjang', async () => {
    siapkan();
    pelangganApi.post.mockResolvedValue({ data: { id: 'order-1', duplikat: false } });
    const user = userEvent.setup();
    render(halamanPelanggan(<Checkout />, { path: '/checkout', masuk: '/checkout' }));
    await screen.findByText('Total pembayaran');
    await user.type(screen.getByLabelText(/Nama/), 'Budi');
    await user.type(screen.getByLabelText(/Catatan/), 'tidak pedas');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Pesan, bayar di kasir' }).disabled).toBe(false));
    await user.click(screen.getByRole('button', { name: 'Pesan, bayar di kasir' }));

    await waitFor(() => expect(pelangganApi.post).toHaveBeenCalledTimes(1));
    const [url, body, config] = pelangganApi.post.mock.calls[0];
    expect(url).toBe('/pelanggan/pesanan');
    expect(body).toEqual({
      tokenMeja: 'tok-meja-5',
      items: [{ productId: 'p1', quantity: 2 }, { productId: 'p2', quantity: 1 }],
      catatan: 'tidak pedas',
      namaPelanggan: 'Budi',
    });
    expect(JSON.stringify(body)).not.toMatch(/harga|total|status/i);
    expect(config.headers['Idempotency-Key']).toMatch(/.{8,}/);
    expect(await screen.findByText('HALAMAN PESANAN')).toBeTruthy();
    expect(JSON.parse(localStorage.getItem('rz_keranjang_tok-meja-5'))).toEqual([]);
  });

  it('klik ganda saat request berjalan hanya mengirim SATU pesanan', async () => {
    siapkan();
    let selesaikan;
    pelangganApi.post.mockImplementation(() => new Promise((resolve) => { selesaikan = () => resolve({ data: { id: 'order-1' } }); }));
    const user = userEvent.setup();
    render(halamanPelanggan(<Checkout />, { path: '/checkout', masuk: '/checkout' }));
    await screen.findByText('Total pembayaran');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Pesan, bayar di kasir' }).disabled).toBe(false));
    const tombol = screen.getByRole('button', { name: 'Pesan, bayar di kasir' });
    await user.click(tombol);
    await user.click(tombol);
    await user.click(tombol);
    expect(pelangganApi.post).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole('button', { name: /Mengirim pesanan/ }).every((b) => b.disabled)).toBe(true);
    selesaikan();
    expect(await screen.findByText('HALAMAN PESANAN')).toBeTruthy();
  });

  it('kegagalan kirim ulang memakai kunci idempotensi YANG SAMA (aman dicoba ulang)', async () => {
    siapkan();
    pelangganApi.post.mockRejectedValueOnce({}).mockResolvedValue({ data: { id: 'order-1' } });
    const user = userEvent.setup();
    render(halamanPelanggan(<Checkout />, { path: '/checkout', masuk: '/checkout' }));
    await screen.findByText('Total pembayaran');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Pesan, bayar di kasir' }).disabled).toBe(false));
    await user.click(screen.getByRole('button', { name: 'Pesan, bayar di kasir' }));
    expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0); // banner galat jaringan (selain toast)
    await user.click(screen.getByRole('button', { name: 'Pesan, bayar di kasir' }));
    await waitFor(() => expect(pelangganApi.post).toHaveBeenCalledTimes(2));
    expect(pelangganApi.post.mock.calls[1][2].headers['Idempotency-Key']).toBe(pelangganApi.post.mock.calls[0][2].headers['Idempotency-Key']);
  });

  it('pesan validasi dari backend ditampilkan (mis. menu habis)', async () => {
    siapkan();
    pelangganApi.post.mockRejectedValue({ response: { status: 400, data: { message: 'Menu tidak tersedia saat ini: Es Teh' } } });
    const user = userEvent.setup();
    render(halamanPelanggan(<Checkout />, { path: '/checkout', masuk: '/checkout' }));
    await screen.findByText('Total pembayaran');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Pesan, bayar di kasir' }).disabled).toBe(false));
    await user.click(screen.getByRole('button', { name: 'Pesan, bayar di kasir' }));
    expect((await screen.findAllByText(/Menu tidak tersedia saat ini: Es Teh/)).length).toBeGreaterThan(0); // banner + toast
  });

  it('QR meja sudah tidak berlaku (404) -> arahkan pindai ulang', async () => {
    siapkan();
    pelangganApi.post.mockRejectedValue({ response: { status: 404, data: { message: 'x' } } });
    const user = userEvent.setup();
    render(halamanPelanggan(<Checkout />, { path: '/checkout', masuk: '/checkout' }));
    await screen.findByText('Total pembayaran');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Pesan, bayar di kasir' }).disabled).toBe(false));
    await user.click(screen.getByRole('button', { name: 'Pesan, bayar di kasir' }));
    expect((await screen.findAllByText(/pindai ulang QR Code/)).length).toBeGreaterThan(0); // banner + toast
  });

  it('opsi bayar online hanya muncul bila Midtrans aktif', async () => {
    siapkan({ online: true });
    const { unmount } = render(halamanPelanggan(<Checkout />, { path: '/checkout', masuk: '/checkout' }));
    expect(await screen.findByRole('button', { name: 'Pesan & Bayar Online' })).toBeTruthy();
    unmount();
    cleanup();
    siapkan({ online: false });
    render(halamanPelanggan(<Checkout />, { path: '/checkout', masuk: '/checkout' }));
    await screen.findByText('Total pembayaran');
    expect(screen.queryByRole('button', { name: 'Pesan & Bayar Online' })).toBeNull();
  });

  it('keranjang disinkronkan dengan menu terbaru: menu habis memblokir checkout', async () => {
    siapkan({ cart: [{ productId: 'p3', nama: 'Soto Ayam', harga: 22000, gambarUrl: null, quantity: 1 }] });
    render(halamanPelanggan(<Checkout />, { path: '/checkout', masuk: '/checkout' }));
    expect(await screen.findByText(/Ada menu yang tidak tersedia/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pesan, bayar di kasir' }).disabled).toBe(true);
  });

  it('keranjang kosong -> tidak bisa checkout', async () => {
    siapkan({ cart: [] });
    render(halamanPelanggan(<Checkout />, { path: '/checkout', masuk: '/checkout' }));
    expect(await screen.findByText('Keranjang masih kosong')).toBeTruthy();
  });

  it('tanpa sesi (belum scan QR) -> diminta memindai QR', async () => {
    localStorage.clear();
    render(halamanPelanggan(<Checkout />, { path: '/checkout', masuk: '/checkout' }));
    expect(await screen.findByText('Pindai QR Code meja Anda')).toBeTruthy();
  });
});

describe('Keranjang', () => {
  beforeEach(() => vi.resetAllMocks());
  afterEach(() => cleanup());

  it('mengubah jumlah, menghapus item, dan menghitung ulang total', async () => {
    siapkan();
    const user = userEvent.setup();
    render(halamanPelanggan(<Keranjang />, { path: '/keranjang', masuk: '/keranjang' }));
    await screen.findByText('Nasi Goreng');
    expect(screen.getAllByText(/58[.,]000/).length).toBeGreaterThan(0);

    const kartu = screen.getByText('Nasi Goreng').closest('li');
    await user.click(kartu.querySelector('button[aria-label="Tambah jumlah"]'));
    expect(screen.getAllByText(/83[.,]000/).length).toBeGreaterThan(0); // 3×25.000 + 8.000
    await user.click(screen.getByRole('button', { name: 'Hapus Es Teh' }));
    expect(screen.queryByText('Es Teh')).toBeNull();
    expect(screen.getAllByText(/75[.,]000/).length).toBeGreaterThan(0);
  });

  it('harga berubah di server -> keranjang diperbarui dan pelanggan diberi tahu', async () => {
    siapkan({ menu: [{ ...MENU_CONTOH[0], harga: 30000 }, MENU_CONTOH[1]] });
    render(halamanPelanggan(<Keranjang />, { path: '/keranjang', masuk: '/keranjang' }));
    expect(await screen.findByText(/Harga Nasi Goreng berubah/)).toBeTruthy();
    expect(screen.getAllByText(/68[.,]000/).length).toBeGreaterThan(0); // 2×30.000 + 8.000
  });

  it('menghapus semua item -> empty state dengan tautan ke menu', async () => {
    siapkan({ cart: [keranjangAwal[1]] });
    const user = userEvent.setup();
    render(halamanPelanggan(<Keranjang />, { path: '/keranjang', masuk: '/keranjang' }));
    await user.click(await screen.findByRole('button', { name: 'Hapus Es Teh' }));
    expect(await screen.findByText('Keranjang masih kosong')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Lihat menu' }).getAttribute('href')).toBe('/menu/tok-meja-5');
  });
});
