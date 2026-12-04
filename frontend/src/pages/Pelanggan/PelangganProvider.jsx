import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PelangganContext } from './pelangganContext';
import { pelangganApi } from './api';
import {
  bacaSesi,
  bacaKeranjangTersimpan,
  hapusSesi,
  simpanKeranjangTersimpan,
  simpanSesi,
} from './session';
import { bacaKeranjang, hapusItem, jumlahItem, tambahItem, totalHarga, ubahJumlah } from './cartLogic';

/**
 * Menyimpan sesi tamu (hasil pemindaian QR) dan keranjang. Keranjang disimpan per meja di localStorage
 * sehingga tidak hilang saat halaman dimuat ulang.
 */
export default function PelangganProvider({ children }) {
  const [sesi, setSesi] = useState(() => bacaSesi());
  const [cart, setCart] = useState(() => {
    const awal = bacaSesi();
    return awal?.meja?.token ? bacaKeranjang(bacaKeranjangTersimpan(awal.meja.token)) : [];
  });
  const sedangMulai = useRef(null);
  const tokenMeja = sesi?.meja?.token ?? null;

  useEffect(() => {
    if (tokenMeja) simpanKeranjangTersimpan(tokenMeja, JSON.stringify(cart));
  }, [cart, tokenMeja]);

  /** Memindai QR: backend memvalidasi token meja lalu menerbitkan token sesi pelanggan. */
  const mulaiSesi = useCallback(async (tokenMejaBaru, nama) => {
    // Hindari dua permintaan sesi bersamaan (mis. StrictMode pada mode pengembangan)
    if (sedangMulai.current?.token === tokenMejaBaru) return sedangMulai.current.promise;
    const promise = (async () => {
      const res = await pelangganApi.post('/pelanggan/sesi', { tokenMeja: tokenMejaBaru, ...(nama ? { nama } : {}) });
      simpanSesi({
        token: res.data.access_token,
        pelanggan: res.data.pelanggan,
        meja: res.data.meja,
        tokenMeja: tokenMejaBaru,
      });
      const baru = bacaSesi();
      setSesi(baru);
      setCart(bacaKeranjang(bacaKeranjangTersimpan(tokenMejaBaru)));
      return baru;
    })().finally(() => {
      sedangMulai.current = null;
    });
    sedangMulai.current = { token: tokenMejaBaru, promise };
    return promise;
  }, []);

  const keluar = useCallback(() => {
    hapusSesi();
    setSesi(null);
    setCart([]);
  }, []);

  const tambah = useCallback((menu, qty = 1) => setCart((c) => tambahItem(c, menu, qty)), []);
  const ubah = useCallback((productId, qty) => setCart((c) => ubahJumlah(c, productId, qty)), []);
  const hapus = useCallback((productId) => setCart((c) => hapusItem(c, productId)), []);
  const kosongkan = useCallback(() => setCart([]), []);
  const gantiKeranjang = useCallback((baru) => setCart(baru), []);

  const nilai = useMemo(
    () => ({
      sesi,
      adaSesi: Boolean(sesi?.token),
      meja: sesi?.meja ?? null,
      tokenMeja,
      mulaiSesi,
      keluar,
      cart,
      jumlah: jumlahItem(cart),
      total: totalHarga(cart),
      tambah,
      ubah,
      hapus,
      kosongkan,
      gantiKeranjang,
    }),
    [sesi, tokenMeja, mulaiSesi, keluar, cart, tambah, ubah, hapus, kosongkan, gantiKeranjang],
  );

  return <PelangganContext.Provider value={nilai}>{children}</PelangganContext.Provider>;
}
