import { describe, expect, it } from 'vitest';
import {
  MAKS_QTY,
  adaItemTidakTersedia,
  bacaKeranjang,
  hapusItem,
  jumlahItem,
  keDaftarItem,
  sinkronkanDenganMenu,
  tambahItem,
  tandaTanganKeranjang,
  totalHarga,
  ubahJumlah,
} from './cartLogic';

const nasi = { id: 'p1', nama: 'Nasi Goreng', harga: 25000, tersedia: true, gambarUrl: null };
const teh = { id: 'p2', nama: 'Es Teh', harga: 8000, tersedia: true };

describe('keranjang pelanggan', () => {
  it('menambah item baru dan menggabungkan item yang sama', () => {
    let cart = tambahItem([], nasi);
    cart = tambahItem(cart, nasi, 2);
    cart = tambahItem(cart, teh);
    expect(cart).toHaveLength(2);
    expect(cart[0]).toMatchObject({ productId: 'p1', quantity: 3, harga: 25000 });
    expect(jumlahItem(cart)).toBe(4);
  });

  it('menghitung total dengan benar', () => {
    let cart = tambahItem([], nasi, 2);
    cart = tambahItem(cart, teh, 1);
    expect(totalHarga(cart)).toBe(2 * 25000 + 8000);
    expect(totalHarga([])).toBe(0);
  });

  it('mengubah jumlah, menghapus saat 0, dan membatasi maksimal', () => {
    let cart = tambahItem([], nasi);
    cart = ubahJumlah(cart, 'p1', 5);
    expect(cart[0].quantity).toBe(5);
    expect(ubahJumlah(cart, 'p1', 999)[0].quantity).toBe(MAKS_QTY);
    expect(ubahJumlah(cart, 'p1', 0)).toEqual([]);
    expect(ubahJumlah(cart, 'p1', -3)).toEqual([]);
    expect(ubahJumlah(cart, 'p1', 'abc')).toEqual([]);
    expect(ubahJumlah(cart, 'p1', 2.9)[0].quantity).toBe(2);
  });

  it('batas jumlah per menu saat menambah berulang', () => {
    let cart = [];
    for (let i = 0; i < 60; i++) cart = tambahItem(cart, nasi);
    expect(cart[0].quantity).toBe(MAKS_QTY);
  });

  it('menu habis tidak dapat ditambahkan', () => {
    expect(tambahItem([], { ...nasi, tersedia: false })).toEqual([]);
    expect(tambahItem([], null)).toEqual([]);
  });

  it('menghapus item', () => {
    const cart = tambahItem(tambahItem([], nasi), teh);
    expect(hapusItem(cart, 'p1').map((i) => i.productId)).toEqual(['p2']);
  });

  it('hanya mengirim id & jumlah ke API (tanpa harga/total)', () => {
    const cart = tambahItem([], nasi, 2);
    expect(keDaftarItem(cart)).toEqual([{ productId: 'p1', quantity: 2 }]);
  });

  it('tanda tangan keranjang stabil terhadap urutan item', () => {
    const a = tambahItem(tambahItem([], nasi, 2), teh);
    const b = tambahItem(tambahItem([], teh), nasi, 2);
    expect(tandaTanganKeranjang(a)).toBe(tandaTanganKeranjang(b));
    expect(tandaTanganKeranjang(a)).not.toBe(tandaTanganKeranjang(ubahJumlah(a, 'p1', 3)));
  });
});

describe('sinkronkanDenganMenu', () => {
  it('memperbarui harga, menandai menu habis dan menu yang sudah dihapus', () => {
    const cart = tambahItem(tambahItem(tambahItem([], nasi), teh), { id: 'p3', nama: 'Soto', harga: 20000, tersedia: true });
    const menuBaru = [
      { ...nasi, harga: 27000 },
      { ...teh, tersedia: false },
    ];
    const { cart: hasil, perubahan } = sinkronkanDenganMenu(cart, menuBaru);
    expect(hasil.find((i) => i.productId === 'p1')).toMatchObject({ harga: 27000, habis: false });
    expect(hasil.find((i) => i.productId === 'p2')).toMatchObject({ habis: true });
    expect(hasil.find((i) => i.productId === 'p3')).toMatchObject({ hilang: true, habis: true });
    expect(perubahan.map((p) => p.jenis).sort()).toEqual(['HABIS', 'HARGA', 'HILANG']);
    expect(adaItemTidakTersedia(hasil)).toBe(true);
    expect(adaItemTidakTersedia(hasil.filter((i) => i.productId === 'p1'))).toBe(false);
  });

  it('tanpa perubahan -> tidak ada catatan perubahan', () => {
    const cart = tambahItem([], nasi);
    expect(sinkronkanDenganMenu(cart, [nasi]).perubahan).toEqual([]);
  });
});

describe('bacaKeranjang (data tersimpan)', () => {
  it('membaca data valid', () => {
    const json = JSON.stringify([{ productId: 'p1', nama: 'Nasi', harga: 25000, quantity: 2 }]);
    expect(bacaKeranjang(json)).toEqual([{ productId: 'p1', nama: 'Nasi', harga: 25000, gambarUrl: null, quantity: 2 }]);
  });
  it('data rusak / bukan array / item tidak valid -> aman', () => {
    expect(bacaKeranjang('bukan json')).toEqual([]);
    expect(bacaKeranjang('{"a":1}')).toEqual([]);
    expect(bacaKeranjang(null)).toEqual([]);
    expect(bacaKeranjang(JSON.stringify([{ productId: 1, quantity: 2 }, { productId: 'x', quantity: 0 }, null]))).toEqual([]);
  });
  it('jumlah di atas batas dipangkas', () => {
    expect(bacaKeranjang(JSON.stringify([{ productId: 'p1', quantity: 500 }]))[0].quantity).toBe(MAKS_QTY);
  });
});
