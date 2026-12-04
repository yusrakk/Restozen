import React from 'react';
import { Link } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import { usePelanggan } from './pelangganContext';
import { useSinkronKeranjang } from './useSinkronKeranjang';
import { GambarMenu, PanelPesan, Stepper } from './Komponen';
import { adaItemTidakTersedia } from './cartLogic';
import { rupiah } from './format';

function CatatanPerubahan({ perubahan }) {
  if (perubahan.length === 0) return null;
  return (
    <div className="bg-amber-50 border border-amber-200 text-amber-800 text-sm rounded-xl p-3 mb-4 space-y-1" role="alert">
      <p className="font-semibold">Keranjang diperbarui sesuai menu terbaru:</p>
      {perubahan.map((p) => (
        <p key={`${p.productId}-${p.jenis}`}>
          •{' '}
          {p.jenis === 'HARGA'
            ? `Harga ${p.nama} berubah menjadi ${rupiah(p.ke)}.`
            : p.jenis === 'HABIS'
              ? `${p.nama} sedang habis — hapus dari keranjang untuk melanjutkan.`
              : `${p.nama} sudah tidak tersedia — hapus dari keranjang untuk melanjutkan.`}
        </p>
      ))}
    </div>
  );
}

export default function Keranjang() {
  const { adaSesi, meja, cart, ubah, hapus, total } = usePelanggan();
  const { perubahan } = useSinkronKeranjang();
  const bermasalah = adaItemTidakTersedia(cart);

  if (!adaSesi) {
    return (
      <PanelPesan ikon="📱" judul="Pindai QR Code meja Anda">
        <p>Untuk mulai memesan, pindai QR Code yang ada di meja Anda.</p>
      </PanelPesan>
    );
  }

  if (cart.length === 0) {
    return (
      <PanelPesan ikon="🛒" judul="Keranjang masih kosong">
        <p>Pilih menu favorit Anda terlebih dahulu.</p>
        <Link to={`/menu/${meja.token}`} className="inline-block bg-blue-600 hover:bg-blue-700 text-white font-semibold px-5 py-2.5 rounded-lg">
          Lihat menu
        </Link>
      </PanelPesan>
    );
  }

  return (
    <div>
      <h1 className="text-xl font-bold mb-1">Keranjang</h1>
      <p className="text-sm text-gray-500 mb-4">Pesanan untuk Meja {meja.nomor}</p>

      <CatatanPerubahan perubahan={perubahan} />

      <ul className="space-y-3">
        {cart.map((item) => (
          <li key={item.productId} className={`bg-white rounded-xl shadow-sm p-3 flex gap-3 ${item.habis ? 'ring-2 ring-red-300' : ''}`}>
            <GambarMenu src={item.gambarUrl} nama={item.nama} className="w-20 h-20 rounded-lg shrink-0" />
            <div className="flex-1 min-w-0">
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-semibold">{item.nama}</h3>
                <button onClick={() => hapus(item.productId)} className="text-gray-400 hover:text-red-500 p-1" aria-label={`Hapus ${item.nama}`}>
                  <Trash2 size={18} />
                </button>
              </div>
              <p className="text-sm text-gray-500">{rupiah(item.harga)}</p>
              {item.habis && <p className="text-xs font-semibold text-red-600 mt-1">Tidak tersedia</p>}
              <div className="flex items-center justify-between mt-2">
                <Stepper jumlah={item.quantity} onKurang={() => ubah(item.productId, item.quantity - 1)} onTambah={() => ubah(item.productId, item.quantity + 1)} />
                <span className="font-bold">{rupiah(item.harga * item.quantity)}</span>
              </div>
            </div>
          </li>
        ))}
      </ul>

      <div className="bg-white rounded-xl shadow-sm p-4 mt-5 space-y-2">
        <div className="flex justify-between text-sm text-gray-600">
          <span>Subtotal ({cart.reduce((s, i) => s + i.quantity, 0)} item)</span>
          <span>{rupiah(total)}</span>
        </div>
        <div className="flex justify-between text-lg font-bold">
          <span>Total</span>
          <span>{rupiah(total)}</span>
        </div>
        <p className="text-xs text-gray-400">Total akhir dihitung ulang oleh sistem saat pesanan dikirim.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 mt-5">
        <Link to={`/menu/${meja.token}`} className="text-center bg-white border border-gray-300 text-gray-700 font-semibold rounded-xl py-3">
          + Tambah menu
        </Link>
        {bermasalah ? (
          <button disabled className="bg-gray-300 text-white font-semibold rounded-xl py-3 cursor-not-allowed">
            Hapus menu yang habis
          </button>
        ) : (
          <Link to="/checkout" className="text-center bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl py-3">
            Lanjut checkout
          </Link>
        )}
      </div>
    </div>
  );
}
