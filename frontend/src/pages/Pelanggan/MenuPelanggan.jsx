import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { RefreshCw, Search } from 'lucide-react';
import { pelangganApi } from './api';
import { usePelanggan } from './pelangganContext';
import { GambarMenu, Kerangka, PanelPesan, Stepper } from './Komponen';
import DetailMenuModal from './DetailMenuModal';
import { jumlahDi } from './cartLogic';
import { pesanDariError, rupiah } from './format';

/**
 * Halaman tujuan QR Code: /menu/:tokenMeja
 * Backend memvalidasi token meja; nomor meja dikenali otomatis (pelanggan tidak mengetik nomor meja).
 */
export default function MenuPelanggan() {
  const { tokenMeja } = useParams();
  const { mulaiSesi, meja, cart, tambah, ubah, jumlah, total } = usePelanggan();
  const [status, setStatus] = useState('memuat'); // memuat | siap | qr-tidak-valid | meja-nonaktif | galat
  const [pesanGalat, setPesanGalat] = useState('');
  const [menu, setMenu] = useState([]);
  const [kategori, setKategori] = useState('SEMUA');
  const [cari, setCari] = useState('');
  const [detail, setDetail] = useState(null);

  const muat = useCallback(async () => {
    setStatus('memuat');
    setPesanGalat('');
    try {
      await mulaiSesi(tokenMeja);
    } catch (err) {
      const kode = err.response?.status;
      if (kode === 404) return setStatus('qr-tidak-valid');
      if (kode === 403) return setStatus('meja-nonaktif');
      setPesanGalat(pesanDariError(err));
      return setStatus('galat');
    }
    try {
      const res = await pelangganApi.get('/pelanggan/menu');
      setMenu(res.data);
      setStatus('siap');
    } catch (err) {
      setPesanGalat(pesanDariError(err, 'Gagal memuat menu.'));
      setStatus('galat');
    }
  }, [tokenMeja, mulaiSesi]);

  useEffect(() => {
    muat();
  }, [muat]);

  const daftarKategori = useMemo(() => {
    const unik = [...new Set(menu.map((m) => m.kategori).filter(Boolean))].sort();
    return unik.length > 0 ? ['SEMUA', ...unik] : [];
  }, [menu]);

  const tampil = useMemo(() => {
    const kata = cari.trim().toLowerCase();
    return menu.filter(
      (m) =>
        (kategori === 'SEMUA' || m.kategori === kategori) &&
        (!kata || m.nama.toLowerCase().includes(kata) || (m.deskripsi ?? '').toLowerCase().includes(kata)),
    );
  }, [menu, kategori, cari]);

  if (status === 'memuat') {
    return (
      <div>
        <p className="text-center text-gray-500 mb-4">Menyiapkan menu untuk meja Anda…</p>
        <Kerangka baris={4} />
      </div>
    );
  }

  if (status === 'qr-tidak-valid') {
    return (
      <PanelPesan ikon="🚫" judul="QR Code tidak valid">
        <p>QR Code ini tidak dikenali atau sudah tidak berlaku.</p>
        <p>Silakan pindai ulang QR Code pada meja Anda, atau minta bantuan pelayan.</p>
      </PanelPesan>
    );
  }

  if (status === 'meja-nonaktif') {
    return (
      <PanelPesan ikon="🪑" judul="Meja belum dapat digunakan">
        <p>Meja ini sedang tidak aktif untuk pemesanan mandiri.</p>
        <p>Silakan hubungi pelayan, mereka akan dengan senang hati membantu pesanan Anda.</p>
      </PanelPesan>
    );
  }

  if (status === 'galat') {
    return (
      <PanelPesan ikon="📡" judul="Gagal memuat menu">
        <p>{pesanGalat}</p>
        <button onClick={muat} className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold px-4 py-2 rounded-lg">
          <RefreshCw size={16} /> Coba lagi
        </button>
      </PanelPesan>
    );
  }

  return (
    <div>
      <div className="bg-blue-600 text-white rounded-xl px-4 py-3 mb-4 shadow-sm">
        <p className="text-xs opacity-80">Anda memesan untuk</p>
        <p className="text-lg font-bold">Meja {meja?.nomor}{meja?.nama ? ` · ${meja.nama}` : ''}</p>
      </div>

      <div className="relative mb-3">
        <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input
          type="search"
          value={cari}
          onChange={(e) => setCari(e.target.value)}
          placeholder="Cari menu…"
          aria-label="Cari menu"
          className="w-full bg-white rounded-xl border border-gray-200 pl-10 pr-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-300"
        />
      </div>

      {daftarKategori.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-2 mb-2 -mx-1 px-1" role="tablist" aria-label="Kategori menu">
          {daftarKategori.map((k) => (
            <button
              key={k}
              role="tab"
              aria-selected={kategori === k}
              onClick={() => setKategori(k)}
              className={`shrink-0 px-4 py-1.5 rounded-full text-sm font-medium border ${
                kategori === k ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-600 border-gray-300'
              }`}
            >
              {k === 'SEMUA' ? 'Semua' : k.charAt(0) + k.slice(1).toLowerCase()}
            </button>
          ))}
        </div>
      )}

      {menu.length === 0 ? (
        <PanelPesan ikon="🍽️" judul="Menu belum tersedia">
          <p>Daftar menu belum diisi oleh restoran. Silakan hubungi pelayan.</p>
        </PanelPesan>
      ) : tampil.length === 0 ? (
        <PanelPesan ikon="🔎" judul="Menu tidak ditemukan">
          <p>Coba kata kunci atau kategori lain.</p>
        </PanelPesan>
      ) : (
        <ul className="space-y-3">
          {tampil.map((item) => {
            const qty = jumlahDi(cart, item.id);
            return (
              <li key={item.id} className={`bg-white rounded-xl shadow-sm p-3 flex gap-3 ${item.tersedia ? '' : 'opacity-70'}`}>
                <button onClick={() => setDetail(item)} className="shrink-0" aria-label={`Lihat detail ${item.nama}`}>
                  <GambarMenu src={item.gambarUrl} nama={item.nama} className="w-24 h-24 rounded-lg" />
                </button>
                <div className="flex-1 min-w-0 flex flex-col">
                  <button onClick={() => setDetail(item)} className="text-left">
                    <h3 className="font-semibold truncate">{item.nama}</h3>
                    {item.deskripsi && <p className="text-xs text-gray-500 line-clamp-2">{item.deskripsi}</p>}
                  </button>
                  <div className="mt-auto flex items-center justify-between pt-2">
                    <span className="font-bold text-blue-700">{rupiah(item.harga)}</span>
                    {!item.tersedia ? (
                      <span className="text-xs font-semibold text-red-600 bg-red-50 px-2.5 py-1 rounded-full">Habis</span>
                    ) : qty > 0 ? (
                      <Stepper jumlah={qty} onKurang={() => ubah(item.id, qty - 1)} onTambah={() => tambah(item)} />
                    ) : (
                      <button onClick={() => tambah(item)} className="bg-blue-600 hover:bg-blue-700 active:scale-95 text-white text-sm font-semibold rounded-full px-4 py-1.5">
                        + Tambah
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {jumlah > 0 && (
        <div className="fixed bottom-0 inset-x-0 z-30 p-3 bg-gradient-to-t from-gray-100 via-gray-100 to-transparent">
          <Link to="/keranjang" className="max-w-3xl mx-auto flex items-center justify-between bg-blue-600 hover:bg-blue-700 text-white rounded-xl px-5 py-3.5 shadow-lg">
            <span className="font-semibold">🛒 Lihat keranjang · {jumlah} item</span>
            <span className="font-bold">{rupiah(total)}</span>
          </Link>
        </div>
      )}

      {detail && (
        <DetailMenuModal
          menu={detail}
          jumlahDiKeranjang={jumlahDi(cart, detail.id)}
          onTutup={() => setDetail(null)}
          onTambah={tambah}
        />
      )}
    </div>
  );
}
