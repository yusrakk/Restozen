import React from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import PelangganProvider from '../pages/Pelanggan/PelangganProvider';
import PelangganLayout from '../pages/Pelanggan/PelangganLayout';

/** Menyiapkan sesi tamu di localStorage seolah-olah QR sudah dipindai. */
export function siapkanSesi({ tokenMeja = 'tok-meja-5', nomor = '5', nama = null } = {}) {
  localStorage.setItem('rz_pelanggan_token', 'jwt-pelanggan');
  localStorage.setItem('rz_pelanggan', JSON.stringify({ id: 'pel-1', nama }));
  localStorage.setItem('rz_meja', JSON.stringify({ id: 'm1', nomor, nama: null, token: tokenMeja }));
}

export const MENU_CONTOH = [
  { id: 'p1', nama: 'Nasi Goreng', deskripsi: 'Nasi goreng spesial', harga: 25000, gambarUrl: null, kategori: 'MAKANAN', tersedia: true },
  { id: 'p2', nama: 'Es Teh', deskripsi: null, harga: 8000, gambarUrl: null, kategori: 'MINUMAN', tersedia: true },
  { id: 'p3', nama: 'Soto Ayam', deskripsi: 'Soto hangat', harga: 22000, gambarUrl: null, kategori: 'MAKANAN', tersedia: false },
];

/** Render halaman pelanggan di dalam provider + layout + router. */
export function halamanPelanggan(elemen, { path, masuk }) {
  return (
    <MemoryRouter initialEntries={[masuk]}>
      <PelangganProvider>
        <Routes>
          <Route element={<PelangganLayout />}>
            <Route path={path} element={elemen} />
            <Route path="/checkout" element={<p>HALAMAN CHECKOUT</p>} />
            <Route path="/keranjang" element={<p>HALAMAN KERANJANG</p>} />
            <Route path="/pesanan/:id" element={<p>HALAMAN PESANAN</p>} />
          </Route>
        </Routes>
      </PelangganProvider>
    </MemoryRouter>
  );
}
