// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MENU_CONTOH, halamanPelanggan } from '../../test/util';

vi.mock('./api', () => ({ pelangganApi: { get: vi.fn(), post: vi.fn() } }));
import { pelangganApi } from './api';
import MenuPelanggan from './MenuPelanggan';

const tampilkan = (token = 'tok-meja-5') =>
  render(halamanPelanggan(<MenuPelanggan />, { path: '/menu/:tokenMeja', masuk: `/menu/${token}` }));

describe('MenuPelanggan (QR entry)', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetAllMocks();
  });
  afterEach(() => cleanup());

  it('QR valid: sesi dimulai dengan token meja, nomor meja dikenali otomatis, menu dari API tampil', async () => {
    pelangganApi.post.mockResolvedValue({
      data: { access_token: 'jwt-baru', pelanggan: { id: 'pel-1', nama: null }, meja: { id: 'm1', nomor: '5', nama: 'Teras' } },
    });
    pelangganApi.get.mockResolvedValue({ data: MENU_CONTOH });
    tampilkan();

    expect(await screen.findByText(/Meja 5 · Teras/)).toBeTruthy();
    expect(pelangganApi.post).toHaveBeenCalledWith('/pelanggan/sesi', { tokenMeja: 'tok-meja-5' });
    expect(pelangganApi.get).toHaveBeenCalledWith('/pelanggan/menu');
    expect(screen.getByText('Nasi Goreng')).toBeTruthy();
    expect(screen.getByText('Es Teh')).toBeTruthy();
    expect(screen.getAllByText(/25\.000|25,000/).length).toBeGreaterThan(0);
    // menu habis ditandai dan tidak bisa ditambahkan
    const soto = screen.getByText('Soto Ayam').closest('li');
    expect(within(soto).getByText('Habis')).toBeTruthy();
    expect(within(soto).queryByRole('button', { name: /\+ Tambah/ })).toBeNull();
    // sesi tersimpan untuk halaman berikutnya
    expect(localStorage.getItem('rz_pelanggan_token')).toBe('jwt-baru');
    expect(JSON.parse(localStorage.getItem('rz_meja')).token).toBe('tok-meja-5');
  });

  it('menambah ke keranjang memperbarui jumlah, total, dan bilah keranjang; keranjang tersimpan', async () => {
    pelangganApi.post.mockResolvedValue({ data: { access_token: 'j', pelanggan: { id: 'p' }, meja: { id: 'm1', nomor: '5' } } });
    pelangganApi.get.mockResolvedValue({ data: MENU_CONTOH });
    const user = userEvent.setup();
    tampilkan();
    await screen.findByText('Nasi Goreng');

    const nasi = screen.getByText('Nasi Goreng').closest('li');
    await user.click(within(nasi).getByRole('button', { name: /\+ Tambah/ }));
    await user.click(within(nasi).getByRole('button', { name: 'Tambah jumlah' }));
    const teh = screen.getByText('Es Teh').closest('li');
    await user.click(within(teh).getByRole('button', { name: /\+ Tambah/ }));

    const bar = await screen.findByText(/Lihat keranjang · 3 item/);
    expect(bar.closest('a').textContent).toMatch(/58[.,]000/);
    const tersimpan = JSON.parse(localStorage.getItem('rz_keranjang_tok-meja-5'));
    expect(tersimpan.map((i) => [i.productId, i.quantity])).toEqual([['p1', 2], ['p2', 1]]);
  });

  it('membuka detail menu (deskripsi, harga, ketersediaan) dan menambah dari modal', async () => {
    pelangganApi.post.mockResolvedValue({ data: { access_token: 'j', pelanggan: { id: 'p' }, meja: { id: 'm1', nomor: '5' } } });
    pelangganApi.get.mockResolvedValue({ data: MENU_CONTOH });
    const user = userEvent.setup();
    tampilkan();
    await screen.findByText('Nasi Goreng');

    await user.click(screen.getByRole('button', { name: 'Lihat detail Nasi Goreng' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Nasi goreng spesial')).toBeTruthy();
    expect(within(dialog).getByText(/Tersedia/)).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Tambah jumlah' }));
    await user.click(within(dialog).getByRole('button', { name: /Tambah ·/ }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByText(/Lihat keranjang · 2 item/)).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Lihat detail Soto Ayam' }));
    expect(await screen.findByText(/sedang habis/i)).toBeTruthy();
  });

  it('filter kategori dan pencarian bekerja pada data dari API', async () => {
    pelangganApi.post.mockResolvedValue({ data: { access_token: 'j', pelanggan: { id: 'p' }, meja: { id: 'm1', nomor: '5' } } });
    pelangganApi.get.mockResolvedValue({ data: MENU_CONTOH });
    const user = userEvent.setup();
    tampilkan();
    await screen.findByText('Nasi Goreng');

    await user.click(screen.getByRole('tab', { name: 'Minuman' }));
    expect(screen.queryByText('Nasi Goreng')).toBeNull();
    expect(screen.getByText('Es Teh')).toBeTruthy();
    await user.click(screen.getByRole('tab', { name: 'Semua' }));
    await user.type(screen.getByLabelText('Cari menu'), 'soto');
    expect(screen.getByText('Soto Ayam')).toBeTruthy();
    expect(screen.queryByText('Es Teh')).toBeNull();
    await user.clear(screen.getByLabelText('Cari menu'));
    await user.type(screen.getByLabelText('Cari menu'), 'zzz');
    expect(await screen.findByText('Menu tidak ditemukan')).toBeTruthy();
  });

  it('QR tidak valid (404) -> pesan jelas tanpa menu', async () => {
    pelangganApi.post.mockRejectedValue({ response: { status: 404, data: { message: 'x' } } });
    tampilkan('ngawur');
    expect(await screen.findByText('QR Code tidak valid')).toBeTruthy();
    expect(pelangganApi.get).not.toHaveBeenCalled();
  });

  it('meja nonaktif (403) -> pesan meja belum dapat digunakan', async () => {
    pelangganApi.post.mockRejectedValue({ response: { status: 403, data: { message: 'x' } } });
    tampilkan();
    expect(await screen.findByText('Meja belum dapat digunakan')).toBeTruthy();
  });

  it('gangguan jaringan -> pesan galat + tombol "Coba lagi" yang memuat ulang', async () => {
    pelangganApi.post.mockRejectedValueOnce({}); // tanpa response = jaringan
    pelangganApi.post.mockResolvedValue({ data: { access_token: 'j', pelanggan: { id: 'p' }, meja: { id: 'm1', nomor: '5' } } });
    pelangganApi.get.mockResolvedValue({ data: MENU_CONTOH });
    const user = userEvent.setup();
    tampilkan();
    expect(await screen.findByText('Gagal memuat menu')).toBeTruthy();
    expect(screen.getByText(/Tidak dapat terhubung ke server/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /Coba lagi/ }));
    await waitFor(() => expect(screen.getByText('Nasi Goreng')).toBeTruthy());
  });

  it('menu kosong dari backend -> empty state', async () => {
    pelangganApi.post.mockResolvedValue({ data: { access_token: 'j', pelanggan: { id: 'p' }, meja: { id: 'm1', nomor: '5' } } });
    pelangganApi.get.mockResolvedValue({ data: [] });
    tampilkan();
    expect(await screen.findByText('Menu belum tersedia')).toBeTruthy();
  });
});
