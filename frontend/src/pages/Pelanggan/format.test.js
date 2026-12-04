import { describe, expect, it } from 'vitest';
import { indeksLangkah, labelPembayaran, labelStatusPesanan, pesanDariError, ringkasItem, rupiah } from './format';
import { urlSnapAman } from './snap';

describe('format & pemetaan status', () => {
  it('rupiah', () => {
    expect(rupiah(58000)).toMatch(/^Rp 58[.,]000$/);
    expect(rupiah(null)).toBe('Rp 0');
  });

  it('langkah pesanan mengikuti status database (DIBUAT/SELESAI/DIBAYAR)', () => {
    expect(indeksLangkah('DIBUAT')).toBe(0);
    expect(indeksLangkah('SELESAI')).toBe(1);
    expect(indeksLangkah('DIBAYAR')).toBe(2);
    expect(indeksLangkah('ASING')).toBe(0);
  });

  it('label status pesanan & pembayaran punya nilai cadangan', () => {
    expect(labelStatusPesanan('SELESAI').label).toBe('Siap disajikan');
    expect(labelStatusPesanan('x').label).toBe('Sedang disiapkan');
    expect(labelPembayaran('LUNAS').label).toBe('Lunas');
    expect(labelPembayaran('GAGAL').label).toMatch(/gagal/i);
    expect(labelPembayaran('apa').label).toBe('Belum dibayar');
  });

  it('pesan error ramah', () => {
    expect(pesanDariError({ response: { data: { message: 'Menu habis' } } })).toBe('Menu habis');
    expect(pesanDariError({ response: { data: { message: ['a', 'b'] } } })).toBe('a, b');
    expect(pesanDariError({ response: { data: {} } }, 'cadangan')).toBe('cadangan');
    expect(pesanDariError({})).toMatch(/tidak dapat terhubung/i);
    expect(pesanDariError({ code: 'ECONNABORTED' })).toMatch(/lambat/i);
  });

  it('ringkasan item', () => {
    expect(ringkasItem([])).toBe('');
    expect(ringkasItem([{ nama: 'Nasi', quantity: 2 }])).toBe('Nasi ×2');
    expect(ringkasItem([{ nama: 'Nasi', quantity: 2 }, { nama: 'Teh', quantity: 1 }, { nama: 'Soto', quantity: 1 }])).toBe('Nasi ×2, +2 lainnya');
  });
});

describe('urlSnapAman', () => {
  it('hanya menerima domain resmi Midtrans', () => {
    expect(urlSnapAman('https://app.sandbox.midtrans.com/snap/snap.js')).toBe(true);
    expect(urlSnapAman('https://app.midtrans.com/snap/snap.js')).toBe(true);
    expect(urlSnapAman('https://app.sandbox.midtrans.com.evil.test/snap.js')).toBe(false);
    expect(urlSnapAman('http://app.midtrans.com/snap/snap.js')).toBe(false);
    expect(urlSnapAman('https://evil.test/snap.js')).toBe(false);
    expect(urlSnapAman(undefined)).toBe(false);
  });
});
