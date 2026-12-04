import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { GambarMenu, Stepper } from './Komponen';
import { rupiah } from './format';
import { MAKS_QTY } from './cartLogic';

/** Detail menu: nama, deskripsi, harga, gambar (bila ada), dan ketersediaan. */
export default function DetailMenuModal({ menu, jumlahDiKeranjang, onTutup, onTambah }) {
  const [qty, setQty] = useState(1);
  const sisa = Math.max(0, MAKS_QTY - jumlahDiKeranjang);

  useEffect(() => {
    const tombol = (e) => e.key === 'Escape' && onTutup();
    window.addEventListener('keydown', tombol);
    return () => window.removeEventListener('keydown', tombol);
  }, [onTutup]);

  return (
    <div
      className="fixed inset-0 z-40 bg-black/50 flex items-end sm:items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-label={`Detail ${menu.nama}`}
      onClick={onTutup}
    >
      <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl overflow-hidden max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="relative">
          <GambarMenu src={menu.gambarUrl} nama={menu.nama} className="w-full h-52" />
          <button onClick={onTutup} className="absolute top-3 right-3 bg-white/90 rounded-full p-2 shadow" aria-label="Tutup">
            <X size={18} />
          </button>
        </div>
        <div className="p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-xl font-bold">{menu.nama}</h2>
            <span className="text-lg font-bold text-blue-700 whitespace-nowrap">{rupiah(menu.harga)}</span>
          </div>
          {menu.kategori && <span className="inline-block text-xs font-semibold bg-blue-100 text-blue-700 px-2.5 py-1 rounded-full">{menu.kategori}</span>}
          <p className="text-sm text-gray-600">{menu.deskripsi || 'Belum ada deskripsi untuk menu ini.'}</p>

          {menu.tersedia ? (
            <>
              <p className="text-sm text-green-600 font-medium">✔ Tersedia</p>
              <div className="flex items-center justify-between pt-2">
                <Stepper
                  ukuran="besar"
                  jumlah={qty}
                  maks={Math.max(1, sisa)}
                  onKurang={() => setQty((q) => Math.max(1, q - 1))}
                  onTambah={() => setQty((q) => Math.min(Math.max(1, sisa), q + 1))}
                />
                <button
                  onClick={() => {
                    onTambah(menu, qty);
                    onTutup();
                  }}
                  disabled={sisa <= 0}
                  className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold rounded-xl px-5 py-3"
                >
                  Tambah · {rupiah(menu.harga * qty)}
                </button>
              </div>
              {sisa <= 0 && <p className="text-xs text-red-500">Jumlah maksimal untuk menu ini sudah ada di keranjang.</p>}
            </>
          ) : (
            <p className="text-sm font-semibold text-red-600 bg-red-50 rounded-lg px-3 py-2">Maaf, menu ini sedang habis.</p>
          )}
        </div>
      </div>
    </div>
  );
}
