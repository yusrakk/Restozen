// @vitest-environment jsdom
/* global process */
/**
 * UJI FULL-STACK: komponen React ASLI (tanpa mock API) <-> backend NestJS ASLI <-> PostgreSQL <-> Socket.IO.
 * Hanya dijalankan bila INTEGRATION_FIXTURE di-set (lihat backend/test/serve-e2e.ts). Satu-satunya yang
 * ditiru: popup Midtrans Snap (butuh internet) dan notifikasi Midtrans (ditandatangani dengan server key PALSU uji).
 *
 *   (backend)  DATABASE_URL_TEST=... npm run e2e:serve
 *   (frontend) VITE_API_URL=<baseUrl di output> INTEGRATION_FIXTURE=/tmp/restozen-e2e-fixture.json npm run test:integration
 */
import React from 'react';
import { readFileSync } from 'fs';
import { createHash } from 'crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import axios from 'axios';

vi.mock('../../pages/Pelanggan/snap', () => ({ tampilkanSnap: vi.fn(), muatSnap: vi.fn(), urlSnapAman: () => true }));
import { tampilkanSnap } from '../../pages/Pelanggan/snap';
import PelangganShell from '../../pages/Pelanggan/PelangganShell';
import MenuPelanggan from '../../pages/Pelanggan/MenuPelanggan';
import Keranjang from '../../pages/Pelanggan/Keranjang';
import Checkout from '../../pages/Pelanggan/Checkout';
import DetailPesanan from '../../pages/Pelanggan/DetailPesanan';
import RiwayatPesanan from '../../pages/Pelanggan/RiwayatPesanan';

const FIXTURE = process.env.INTEGRATION_FIXTURE;
const jalankan = FIXTURE ? describe : describe.skip;
const BATAS_MS = 3000;

jalankan('Full-stack: pelanggan memesan lewat QR -> dapur -> pembayaran -> tracking real-time', () => {
  let fx;
  const staf = (peran) => ({ headers: { Authorization: `Bearer ${fx.staf[peran].token}` } });
  const rute = (masuk) => (
    <MemoryRouter initialEntries={[masuk]}>
      <Routes>
        <Route element={<PelangganShell />}>
          <Route path="/menu/:tokenMeja" element={<MenuPelanggan />} />
          <Route path="/keranjang" element={<Keranjang />} />
          <Route path="/checkout" element={<Checkout />} />
          <Route path="/pesanan/:id" element={<DetailPesanan />} />
          <Route path="/riwayat" element={<RiwayatPesanan />} />
        </Route>
      </Routes>
    </MemoryRouter>
  );
  const langkahAktif = () => document.querySelector('[aria-current="step"]')?.textContent ?? '';
  const tandatangani = (orderId, statusCode, gross) =>
    createHash('sha512').update(`${orderId}${statusCode}${gross}${fx.serverKey}`).digest('hex');

  beforeAll(() => {
    fx = JSON.parse(readFileSync(FIXTURE, 'utf8'));
    localStorage.clear();
  });
  afterAll(() => cleanup());

  it('alur lengkap', async () => {
    const user = userEvent.setup();
    const hasilUkur = {};

    // 1) Pindai QR -> sesi tamu + menu dari database
    render(rute(`/menu/${fx.meja.qrToken}`));
    expect((await screen.findAllByText(new RegExp(`Meja ${fx.meja.nomor}`))).length).toBeGreaterThan(0);
    const namaNasi = fx.menu.nasi.nama;
    const kartuNasi = (await screen.findByText(namaNasi)).closest('li');
    const kartuHabis = screen.getByText(fx.menu.habis.nama).closest('li');
    expect(within(kartuHabis).getByText('Habis')).toBeTruthy();
    expect(localStorage.getItem('rz_pelanggan_token')).toBeTruthy();

    // 2) Keranjang: 2 nasi + 1 es teh
    await user.click(within(kartuNasi).getByRole('button', { name: /\+ Tambah/ }));
    await user.click(within(kartuNasi).getByRole('button', { name: 'Tambah jumlah' }));
    const kartuEs = screen.getByText(fx.menu.esTeh.nama).closest('li');
    await user.click(within(kartuEs).getByRole('button', { name: /\+ Tambah/ }));
    await user.click(await screen.findByText(/Lihat keranjang · 3 item/));
    expect(await screen.findByText('Keranjang')).toBeTruthy();

    // 3) Checkout (bayar di kasir dulu; pembayaran online dilakukan dari halaman pesanan)
    await user.click(screen.getByRole('link', { name: 'Lanjut checkout' }));
    await screen.findByText('Total pembayaran');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Pesan, bayar di kasir' }).disabled).toBe(false));
    await user.type(screen.getByLabelText(/Catatan/), 'tanpa cabai');
    await user.click(screen.getByRole('button', { name: 'Pesan, bayar di kasir' }));

    // 4) Halaman pesanan: data dari backend (total dihitung server) + status awal
    expect(await screen.findByText(/^#[A-Z0-9]{8}$/)).toBeTruthy();
    expect(langkahAktif()).toMatch(/Pesanan diterima/);
    expect(screen.getAllByText(/58[.,]000/).length).toBeGreaterThan(0);
    expect(screen.getByText(/tanpa cabai/)).toBeTruthy();
    const kode = screen.getByText(/^#[A-Z0-9]{8}$/).textContent.slice(1);

    // 5) Pesanan tercatat di sistem internal dengan data yang sesuai
    const semua = (await axios.get(`${fx.baseUrl}/pesanan`, staf('KOKI'))).data;
    const pesanan = semua.find((p) => p.id.toUpperCase().startsWith(kode));
    expect(pesanan).toMatchObject({ sumber: 'QR_PELANGGAN', mejaNomor: fx.meja.nomor, status: 'DIBUAT', totalHarga: 58000, waiterId: null, catatan: 'tanpa cabai' });
    expect(pesanan.OrderItem).toHaveLength(2);

    // 6) Bayar online SAAT dapur masih memasak: backend membuat transaksi Snap dari data server;
    //    callback dari browser BUKAN bukti bayar
    await user.click(await screen.findByRole('button', { name: /Bayar sekarang/ }));
    await waitFor(() => expect(tampilkanSnap).toHaveBeenCalledTimes(1));
    const [{ snapToken }, callbacks] = tampilkanSnap.mock.calls[0];
    expect(snapToken).toMatch(/^snap-token-RZ-/);
    const midtransOrderId = snapToken.replace('snap-token-', '');
    await callbacks.onSuccess({ transaction_status: 'settlement' }); // klaim sukses dari browser
    expect(screen.queryByText(/Pembayaran diterima/)).toBeNull();
    expect(screen.getAllByText(/Menunggu pembayaran/).length).toBeGreaterThan(0);

    // 7) Webhook Midtrans (ditandatangani) -> backend memverifikasi & mencatat -> UI lunas <= 3 detik
    const gross = '58000.00';
    const notifikasi = {
      order_id: midtransOrderId, status_code: '200', gross_amount: gross, transaction_status: 'settlement',
      payment_type: 'qris', fraud_status: 'accept', transaction_id: 'trx-fullstack', transaction_time: '2026-10-13 10:00:00',
      signature_key: tandatangani(midtransOrderId, '200', gross),
    };
    const t1 = Date.now();
    const wh = await axios.post(`${fx.baseUrl}/midtrans/notification`, notifikasi);
    expect(wh.data).toMatchObject({ ok: true, diterapkan: true });
    await waitFor(() => expect(screen.getAllByText(/Pembayaran diterima/).length).toBeGreaterThan(0), { timeout: BATAS_MS, interval: 25 });
    hasilUkur.sinkronPembayaranMs = Date.now() - t1;
    // dapur tidak terganggu: pesanan tetap DIBUAT; Kasir melihat pesanan sudah lunas (tanpa konfirmasi manual)
    const kasir = (await axios.get(`${fx.baseUrl}/pesanan`, staf('KASIR'))).data.find((p) => p.id === pesanan.id);
    expect(kasir.status).toBe('DIBUAT');
    expect(kasir.Pembayaran).toHaveLength(1);
    expect(kasir.Pembayaran[0]).toMatchObject({ metode: 'MIDTRANS_QRIS', jumlah: 58000 });
    expect(langkahAktif()).toMatch(/Pesanan diterima/);

    // 8) Koki menandai SELESAI -> tampil di layar pelanggan <= 3 detik (Socket.IO)
    const t0 = Date.now();
    await axios.patch(`${fx.baseUrl}/pesanan/${pesanan.id}`, { status: 'SELESAI' }, staf('KOKI'));
    await waitFor(() => expect(langkahAktif()).toMatch(/Siap disajikan/), { timeout: BATAS_MS, interval: 25 });
    hasilUkur.sinkronStatusMs = Date.now() - t0;
    expect(hasilUkur.sinkronStatusMs).toBeLessThanOrEqual(BATAS_MS);
    expect(hasilUkur.sinkronPembayaranMs).toBeLessThanOrEqual(BATAS_MS);

    // 9) Waiter menandai sudah diantar (pesanan sudah lunas) -> selesai di layar pelanggan <= 3 detik
    const t2 = Date.now();
    await axios.patch(`${fx.baseUrl}/pesanan/${pesanan.id}`, { status: 'DIBAYAR' }, staf('WAITER'));
    await waitFor(() => expect(document.querySelector('[aria-current="step"]')).toBeNull(), { timeout: BATAS_MS, interval: 25 });
    hasilUkur.sinkronSelesaiMs = Date.now() - t2;
    expect(hasilUkur.sinkronSelesaiMs).toBeLessThanOrEqual(BATAS_MS);

    // 10) Riwayat: pesanan muncul dengan status & pembayaran dari backend
    cleanup();
    render(rute('/riwayat'));
    const riwayat = await screen.findByText(`#${kode}`);
    const kartu = riwayat.closest('a');
    expect(within(kartu).getByText('Selesai')).toBeTruthy();
    expect(within(kartu).getByText('Lunas')).toBeTruthy();

    console.log('[full-stack] latensi sinkronisasi (ms):', JSON.stringify(hasilUkur), `(target <= ${BATAS_MS})`);
  }, 60000);

  it('QR yang tidak valid ditolak backend dan UI menampilkan pesan (tanpa data menu)', async () => {
    cleanup();
    localStorage.clear();
    render(rute('/menu/token-palsu-123'));
    expect(await screen.findByText('QR Code tidak valid')).toBeTruthy();
  });
});
