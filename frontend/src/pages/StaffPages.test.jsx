// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('axios', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn(), interceptors: { request: { use: vi.fn() }, response: { use: vi.fn() } } },
}));
const realtime = vi.hoisted(() => ({ opsi: null, tersambung: true }));
vi.mock('../lib/useRealtime', () => ({
  SEMUA_EVENT: [],
  useRealtime: (opsi) => {
    realtime.opsi = opsi;
    return { tersambung: realtime.tersambung };
  },
}));
vi.mock('qrcode.react', () => ({
  QRCodeSVG: ({ value }) => <svg data-testid="qr-svg" data-value={value} />,
  QRCodeCanvas: ({ value }) => <canvas data-testid="qr-canvas" data-value={value} />,
}));
import axios from 'axios';
import Meja from './KepalaToko/Meja';
import PesanMasuk from './Waiter/PesanMasuk';
import PaymentDetails from './Kasir/PaymentDetails';
import TransaksiOnline from './Kasir/TransaksiOnline';
import KokiOrderDetails from './Koki/OrderDetails';

const item = (nama) => [{ id: `i-${nama}`, quantity: 1, hargaSatuan: 10000, product: { nama } }];
const pesanan = (o) => ({
  id: 'order-' + o.kode,
  waiterId: 4,
  kokiId: null,
  totalHarga: 10000,
  status: 'SELESAI',
  sumber: 'WAITER',
  mejaNomor: null,
  catatan: null,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  OrderItem: item('Nasi Goreng'),
  Pembayaran: [],
  ...o,
});

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  localStorage.setItem('token', 'jwt-staf');
  localStorage.setItem('karyawanId', '7');
  realtime.tersambung = true;
});
afterEach(() => cleanup());

describe('Kepala Toko — Meja & QR', () => {
  const daftar = [
    { id: 'm1', nomor: '1', nama: 'Teras', kapasitas: 4, aktif: true, terisi: false, pesananAktif: 0, qrToken: 'tokA', urlMenu: 'https://resto.test/menu/tokA' },
    { id: 'm2', nomor: '2', nama: null, kapasitas: 2, aktif: false, terisi: true, pesananAktif: 2, qrToken: 'tokB', urlMenu: 'https://resto.test/menu/tokB' },
  ];

  it('menampilkan daftar meja dengan nomor, status aktif/nonaktif dan terisi/kosong dari API', async () => {
    axios.get.mockResolvedValue({ data: daftar });
    render(<Meja />);
    expect(await screen.findByText('Meja 1')).toBeTruthy();
    expect(axios.get.mock.calls[0][0]).toMatch(/\/meja$/);
    expect(screen.getByText('Teras')).toBeTruthy();
    expect(screen.getByText('Aktif')).toBeTruthy();
    expect(screen.getByText('Nonaktif')).toBeTruthy();
    expect(screen.getByText('Kosong')).toBeTruthy();
    expect(screen.getByText(/Terisi · 2 pesanan/)).toBeTruthy();
  });

  it('menambah meja: mengirim data ke API lalu memuat ulang daftar', async () => {
    axios.get.mockResolvedValue({ data: daftar });
    axios.post.mockResolvedValue({ data: {} });
    const user = userEvent.setup();
    render(<Meja />);
    await screen.findByText('Meja 1');
    await user.click(screen.getByRole('button', { name: '+ Tambah Meja' }));
    await user.type(screen.getByPlaceholderText(/mis\. 1 atau A1/), 'A7');
    await user.type(screen.getByPlaceholderText(/Teras, Lantai 2/), 'Lantai 2');
    await user.click(screen.getByRole('button', { name: 'Simpan' }));
    await waitFor(() => expect(axios.post).toHaveBeenCalled());
    expect(axios.post.mock.calls[0][0]).toMatch(/\/meja$/);
    expect(axios.post.mock.calls[0][1]).toEqual({ nomor: 'A7', nama: 'Lantai 2', kapasitas: 4, aktif: true });
    expect(await screen.findByText(/berhasil ditambahkan beserta QR Code uniknya/)).toBeTruthy();
    expect(axios.get.mock.calls.length).toBeGreaterThan(1);
  });

  it('nomor ganda (409) ditampilkan sebagai pesan galat', async () => {
    axios.get.mockResolvedValue({ data: daftar });
    axios.post.mockRejectedValue({ response: { data: { message: 'Nomor meja "1" sudah digunakan' } } });
    const user = userEvent.setup();
    render(<Meja />);
    await screen.findByText('Meja 1');
    await user.click(screen.getByRole('button', { name: '+ Tambah Meja' }));
    await user.type(screen.getByPlaceholderText(/mis\. 1 atau A1/), '1');
    await user.click(screen.getByRole('button', { name: 'Simpan' }));
    expect(await screen.findByText(/sudah digunakan/)).toBeTruthy();
  });

  it('Lihat QR: QR memuat URL menu dengan token meja; salin tautan tersedia', async () => {
    axios.get.mockResolvedValue({ data: daftar });
    const user = userEvent.setup();
    render(<Meja />);
    await screen.findByText('Meja 1');
    await user.click(screen.getAllByRole('button', { name: 'Lihat QR' })[0]);
    expect(await screen.findByText('QR Code Meja 1')).toBeTruthy();
    expect(screen.getByTestId('qr-svg').getAttribute('data-value')).toBe('https://resto.test/menu/tokA');
    expect(screen.getAllByText('https://resto.test/menu/tokA').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Unduh PNG' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cetak' })).toBeTruthy();
  });

  it('Buat QR baru: meminta konfirmasi lalu memanggil API regenerasi', async () => {
    axios.get.mockResolvedValue({ data: daftar });
    axios.post.mockResolvedValue({ data: {} });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const user = userEvent.setup();
    render(<Meja />);
    await screen.findByText('Meja 1');
    await user.click(screen.getAllByRole('button', { name: 'Lihat QR' })[0]);
    await user.click(await screen.findByRole('button', { name: 'Buat QR baru' }));
    expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(/QR Code lama.*tidak berlaku/s));
    await waitFor(() => expect(axios.post).toHaveBeenCalled());
    expect(axios.post.mock.calls[0][0]).toMatch(/\/meja\/m1\/regenerasi-qr$/);
  });

  it('menghapus meja yang punya riwayat pesanan: pesan penolakan backend ditampilkan', async () => {
    axios.get.mockResolvedValue({ data: daftar });
    axios.delete.mockRejectedValue({ response: { data: { message: 'Meja 1 memiliki 3 riwayat pesanan sehingga tidak dapat dihapus. Nonaktifkan meja ini sebagai gantinya.' } } });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const user = userEvent.setup();
    render(<Meja />);
    await screen.findByText('Meja 1');
    await user.click(screen.getAllByRole('button', { name: 'Hapus' })[0]);
    expect(await screen.findByText(/Nonaktifkan meja ini sebagai gantinya/)).toBeTruthy();
    expect(axios.delete.mock.calls[0][0]).toMatch(/\/meja\/m1$/);
  });

  it('mengubah status aktif lewat tombol Nonaktifkan/Aktifkan', async () => {
    axios.get.mockResolvedValue({ data: daftar });
    axios.patch.mockResolvedValue({ data: {} });
    const user = userEvent.setup();
    render(<Meja />);
    await screen.findByText('Meja 1');
    await user.click(screen.getByRole('button', { name: 'Nonaktifkan' }));
    await waitFor(() => expect(axios.patch).toHaveBeenCalled());
    expect(axios.patch.mock.calls[0][1]).toEqual({ aktif: false });
  });

  it('daftar kosong -> empty state; gagal memuat -> pesan galat', async () => {
    axios.get.mockResolvedValueOnce({ data: [] });
    const { unmount } = render(<Meja />);
    expect(await screen.findByText(/Belum ada meja/)).toBeTruthy();
    unmount();
    axios.get.mockRejectedValueOnce({});
    render(<Meja />);
    expect(await screen.findByText(/Gagal memuat daftar meja/)).toBeTruthy();
  });

  it('daftar meja diperbarui saat ada event real-time (status terisi berubah)', async () => {
    axios.get.mockResolvedValueOnce({ data: daftar });
    render(<Meja />);
    await screen.findByText('Meja 1');
    axios.get.mockResolvedValueOnce({ data: [{ ...daftar[0], terisi: true, pesananAktif: 1 }, daftar[1]] });
    await act(async () => {
      await realtime.opsi.onEvent('pesanan:baru', { id: 'x' });
    });
    expect(await screen.findByText(/Terisi · 1 pesanan/)).toBeTruthy();
  });
});

describe('Waiter — Pesan Masuk (pesanan SELESAI)', () => {
  it('pesanan lunas (mis. Midtrans) punya tombol "Sudah Diantar"; yang belum lunas menunggu Kasir', async () => {
    axios.get.mockResolvedValue({
      data: [
        pesanan({ kode: 'LUNAS', sumber: 'QR_PELANGGAN', mejaNomor: '5', waiterId: null, Pembayaran: [{ id: 'b', metode: 'MIDTRANS_QRIS' }] }),
        pesanan({ kode: 'BELUM' }),
        pesanan({ kode: 'MASIH-DIMASAK', status: 'DIBUAT' }),
      ],
    });
    render(<PesanMasuk />);
    expect(await screen.findByText(/Pesanan QR · Meja 5/)).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Sudah Diantar/ })).toHaveLength(1);
    expect(screen.getAllByText('Menunggu pembayaran di kasir.')).toHaveLength(1);
    expect(screen.getByText(/pesanan mandiri pelanggan/)).toBeTruthy();
    expect(screen.getByText(/Lunas · Online \(Midtrans\)/)).toBeTruthy();
  });

  it('"Sudah Diantar" menandai pesanan DIBAYAR lewat API lalu memuat ulang', async () => {
    axios.get.mockResolvedValue({ data: [pesanan({ kode: 'LUNAS', Pembayaran: [{ id: 'b', metode: 'MIDTRANS_QRIS' }] })] });
    axios.patch.mockResolvedValue({ data: {} });
    const user = userEvent.setup();
    render(<PesanMasuk />);
    await user.click(await screen.findByRole('button', { name: /Sudah Diantar/ }));
    await waitFor(() => expect(axios.patch).toHaveBeenCalled());
    expect(axios.patch.mock.calls[0][0]).toMatch(/\/pesanan\/order-LUNAS$/);
    expect(axios.patch.mock.calls[0][1]).toEqual({ status: 'DIBAYAR' });
  });

  it('error dari backend ditampilkan', async () => {
    axios.get.mockResolvedValue({ data: [pesanan({ kode: 'LUNAS', Pembayaran: [{ id: 'b', metode: 'CASH' }] })] });
    axios.patch.mockRejectedValue({ response: { data: { message: 'Role Anda tidak berhak' } } });
    const user = userEvent.setup();
    render(<PesanMasuk />);
    await user.click(await screen.findByRole('button', { name: /Sudah Diantar/ }));
    expect(await screen.findByText('Role Anda tidak berhak')).toBeTruthy();
  });

  it('pesanan QR baru muncul otomatis lewat event real-time', async () => {
    axios.get.mockResolvedValueOnce({ data: [] });
    render(<PesanMasuk />);
    await screen.findByText(/Pesanan Selesai/);
    axios.get.mockResolvedValueOnce({ data: [pesanan({ kode: 'BARU', sumber: 'QR_PELANGGAN', mejaNomor: '9', waiterId: null })] });
    await act(async () => {
      await realtime.opsi.onEvent('pesanan:diperbarui', { id: 'order-BARU' });
    });
    expect(await screen.findByText(/Pesanan QR · Meja 9/)).toBeTruthy();
  });
});

describe('Kasir — Pembayaran', () => {
  it('hanya pesanan BELUM lunas yang dapat dibayar manual; yang sudah lunas online dipisahkan', async () => {
    axios.get.mockResolvedValue({
      data: [
        pesanan({ kode: 'UTANG' }),
        pesanan({ kode: 'ONLINE', sumber: 'QR_PELANGGAN', mejaNomor: '5', waiterId: null, Pembayaran: [{ id: 'b', metode: 'MIDTRANS_QRIS' }] }),
        pesanan({ kode: 'DAPUR', status: 'DIBUAT' }),
      ],
    });
    render(<PaymentDetails />);
    expect(await screen.findByText('ID Pesanan: order-UTANG')).toBeTruthy();
    expect(screen.queryByText('ID Pesanan: order-ONLINE')).toBeNull();
    expect(screen.queryByText(/order-DAPUR/)).toBeNull();
    expect(screen.getByText(/Sudah lunas — menunggu diantar Waiter/)).toBeTruthy();
    expect(screen.getByText('#order-ONLINE')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Bayar' })).toHaveLength(1);
    expect(screen.getByText(/tidak perlu dikonfirmasi manual/)).toBeTruthy();
  });

  it('daftar diperbarui real-time saat pembayaran online terkonfirmasi', async () => {
    axios.get.mockResolvedValueOnce({ data: [pesanan({ kode: 'UTANG' })] });
    render(<PaymentDetails />);
    expect(await screen.findByText('ID Pesanan: order-UTANG')).toBeTruthy();
    axios.get.mockResolvedValueOnce({ data: [pesanan({ kode: 'UTANG', Pembayaran: [{ id: 'b', metode: 'MIDTRANS_GOPAY' }] })] });
    await act(async () => {
      await realtime.opsi.onEvent('pembayaran:diperbarui', { pesananId: 'order-UTANG', statusTransaksi: 'BERHASIL' });
    });
    await waitFor(() => expect(screen.queryByText('ID Pesanan: order-UTANG')).toBeNull());
    expect(screen.getByText(/Sudah lunas/)).toBeTruthy();
  });
});

describe('Kasir — Transaksi Online', () => {
  const sekarang = new Date().toISOString();
  const transaksi = [
    { id: 't1', pesananId: 'o1', midtransOrderId: 'RZ-aaa-1', grossAmount: 58000, status: 'BERHASIL', paymentType: 'qris', catatan: null, createdAt: sekarang, pesanan: { id: 'o1abcdef', mejaNomor: '5', sumber: 'QR_PELANGGAN', status: 'DIBUAT' } },
    { id: 't2', pesananId: 'o2', midtransOrderId: 'RZ-bbb-2', grossAmount: 20000, status: 'MENUNGGU', paymentType: 'gopay', catatan: null, createdAt: sekarang, pesanan: { id: 'o2abcdef', mejaNomor: '6', sumber: 'QR_PELANGGAN', status: 'DIBUAT' } },
    { id: 't3', pesananId: 'o3', midtransOrderId: 'RZ-ccc-3', grossAmount: 10000, status: 'BERHASIL', paymentType: 'qris', catatan: 'PEMBAYARAN GANDA: pesanan sudah dibayar (CASH).', createdAt: sekarang, pesanan: { id: 'o3abcdef', mejaNomor: '7', sumber: 'QR_PELANGGAN', status: 'DIBAYAR' } },
  ];

  it('menampilkan ringkasan, status, dan menandai transaksi yang perlu tindakan Kasir', async () => {
    axios.get.mockResolvedValue({ data: transaksi });
    render(<TransaksiOnline />);
    expect(await screen.findByText('RZ-aaa-1')).toBeTruthy();
    expect(axios.get.mock.calls[0][0]).toMatch(/\/midtrans\/transaksi$/);
    expect(screen.getByText(/PEMBAYARAN GANDA/)).toBeTruthy();
    const kartuTindakan = screen.getByText('Perlu tindakan Kasir').closest('div');
    expect(within(kartuTindakan).getByText('1')).toBeTruthy();
    const kartuMenunggu = screen.getByText('Menunggu pembayaran').closest('div');
    expect(within(kartuMenunggu).getByText('1')).toBeTruthy();
  });

  it('filter status menyaring tabel', async () => {
    axios.get.mockResolvedValue({ data: transaksi });
    const user = userEvent.setup();
    render(<TransaksiOnline />);
    await screen.findByText('RZ-aaa-1');
    await user.click(screen.getByRole('button', { name: 'Menunggu' }));
    expect(screen.queryByText('RZ-aaa-1')).toBeNull();
    expect(screen.getByText('RZ-bbb-2')).toBeTruthy();
  });

  it('gagal memuat -> pesan galat', async () => {
    axios.get.mockRejectedValue({});
    render(<TransaksiOnline />);
    expect(await screen.findByText(/Gagal memuat transaksi online/)).toBeTruthy();
  });
});

describe('Koki — Daftar Pesanan', () => {
  it('menampilkan sumber/meja, status bayar, catatan pelanggan; Koki tidak menampilkan pesanan DIBAYAR', async () => {
    axios.get.mockResolvedValue({
      data: [
        pesanan({ kode: 'QR', status: 'DIBUAT', sumber: 'QR_PELANGGAN', mejaNomor: '5', waiterId: null, catatan: 'tanpa cabai' }),
        pesanan({ kode: 'DONE', status: 'DIBAYAR' }),
      ],
    });
    render(<KokiOrderDetails />);
    expect(await screen.findByText(/Pesanan QR · Meja 5/)).toBeTruthy();
    expect(screen.getByText(/tanpa cabai/)).toBeTruthy();
    expect(screen.getByText(/Belum dibayar/)).toBeTruthy();
    expect(screen.queryByText(/order-DONE/)).toBeNull();
  });

  it('Koki menandai selesai memakai ID akun yang login (bukan ID tetap)', async () => {
    axios.get.mockResolvedValue({ data: [pesanan({ kode: 'QR', status: 'DIBUAT' })] });
    axios.patch.mockResolvedValue({ data: {} });
    const user = userEvent.setup();
    render(<KokiOrderDetails />);
    await user.click(await screen.findByRole('button', { name: /Tandai Selesai/ }));
    await waitFor(() => expect(axios.patch).toHaveBeenCalled());
    expect(axios.patch.mock.calls[0][1]).toMatchObject({ status: 'SELESAI', kokiId: 7 });
  });

  it('pesanan QR baru muncul otomatis di layar Koki (real-time)', async () => {
    axios.get.mockResolvedValueOnce({ data: [] });
    render(<KokiOrderDetails />);
    await screen.findByText(/Daftar Pesanan/);
    axios.get.mockResolvedValueOnce({ data: [pesanan({ kode: 'BARU', status: 'DIBUAT', sumber: 'QR_PELANGGAN', mejaNomor: '3' })] });
    await act(async () => {
      await realtime.opsi.onEvent('pesanan:baru', { id: 'order-BARU' });
    });
    expect(await screen.findByText(/Pesanan QR · Meja 3/)).toBeTruthy();
  });
});

describe('Waiter — input pesanan manual (alur lama tetap berjalan)', () => {
  it('pesanan tetap dikirim dengan ID waiter yang login; meja bersifat opsional; menu habis tidak dapat ditambahkan', async () => {
    const { default: WaiterMenu } = await import('./Waiter/Menu');
    const { MemoryRouter } = await import('react-router-dom');
    axios.get.mockImplementation(async (url) => {
      if (String(url).endsWith('/menu')) {
        return { data: [
          { id: 'p1', nama: 'Nasi Goreng', deskripsi: 'enak', harga: 25000, tersedia: true },
          { id: 'p2', nama: 'Soto', deskripsi: 'hangat', harga: 20000, tersedia: false },
        ] };
      }
      if (String(url).endsWith('/meja')) {
        return { data: [
          { id: 'm1', nomor: '1', nama: 'Teras', aktif: true },
          { id: 'm2', nomor: '2', nama: null, aktif: false },
        ] };
      }
      throw new Error('GET tak terduga ' + url);
    });
    axios.post.mockResolvedValue({ data: { id: 'o1' } });
    const user = userEvent.setup();
    render(<MemoryRouter><WaiterMenu /></MemoryRouter>);

    await screen.findByText('Nasi Goreng');
    expect(screen.getByText('Habis')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Tambah' })).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Tambah' }));

    // hanya meja aktif yang ditawarkan
    const pilih = await screen.findByLabelText(/Meja \(opsional\)/);
    expect(within(pilih).getAllByRole('option').map((o) => o.textContent)).toEqual(['— Tanpa meja —', 'Meja 1 · Teras']);
    await user.selectOptions(pilih, 'm1');
    await user.click(screen.getByRole('button', { name: 'Submit Pesanan' }));
    await waitFor(() => expect(axios.post).toHaveBeenCalled());
    expect(axios.post.mock.calls[0][1]).toEqual({ waiterId: 7, mejaId: 'm1', items: [{ productId: 'p1', quantity: 1 }] });
  });
});
