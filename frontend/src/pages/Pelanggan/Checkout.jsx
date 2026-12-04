import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { pelangganApi } from './api';
import { usePelanggan } from './pelangganContext';
import { useSinkronKeranjang } from './useSinkronKeranjang';
import { PanelPesan } from './Komponen';
import { adaItemTidakTersedia, keDaftarItem, tandaTanganKeranjang } from './cartLogic';
import { hapusKunciIdempotensi, kunciIdempotensiUntuk } from './session';
import { pesanDariError, rupiah } from './format';

export default function Checkout() {
  const navigate = useNavigate();
  const { adaSesi, sesi, meja, cart, total, kosongkan } = usePelanggan();
  const { perubahan, selesai } = useSinkronKeranjang();
  const [nama, setNama] = useState(sesi?.pelanggan?.nama ?? '');
  const [catatan, setCatatan] = useState('');
  const [mengirim, setMengirim] = useState(null); // null | 'online' | 'kasir'
  const [error, setError] = useState('');
  const [bayarOnlineAktif, setBayarOnlineAktif] = useState(false);

  useEffect(() => {
    if (!adaSesi) return;
    pelangganApi
      .get('/pelanggan/pembayaran/konfigurasi')
      .then((res) => setBayarOnlineAktif(Boolean(res.data?.aktif)))
      .catch(() => setBayarOnlineAktif(false));
  }, [adaSesi]);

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
        <Link to={`/menu/${meja.token}`} className="inline-block bg-blue-600 text-white font-semibold px-5 py-2.5 rounded-lg">
          Lihat menu
        </Link>
      </PanelPesan>
    );
  }

  const tidakTersedia = adaItemTidakTersedia(cart);
  const terkunci = Boolean(mengirim) || tidakTersedia || !selesai;

  const kirim = async (mode) => {
    if (terkunci) return;
    setMengirim(mode);
    setError('');
    const tandaTangan = `${meja.token}|${tandaTanganKeranjang(cart)}`;
    const kunci = kunciIdempotensiUntuk(tandaTangan); // klik ganda / muat ulang tidak membuat pesanan ganda
    try {
      const res = await pelangganApi.post(
        '/pelanggan/pesanan',
        {
          tokenMeja: meja.token,
          items: keDaftarItem(cart), // hanya id & jumlah; harga/total dihitung backend
          ...(catatan.trim() ? { catatan: catatan.trim() } : {}),
          ...(nama.trim() ? { namaPelanggan: nama.trim() } : {}),
        },
        { headers: { 'Idempotency-Key': kunci } },
      );
      hapusKunciIdempotensi(tandaTangan);
      kosongkan();
      toast.success('Pesanan berhasil dikirim ke dapur!');
      navigate(`/pesanan/${res.data.id}`, { replace: true, state: { bayarOnline: mode === 'online' } });
    } catch (err) {
      const status = err.response?.status;
      const pesan =
        status === 404 || status === 403
          ? 'QR Code meja ini tidak berlaku lagi. Silakan pindai ulang QR Code pada meja Anda.'
          : status === 429
            ? 'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.'
            : pesanDariError(err, 'Gagal mengirim pesanan.');
      setError(pesan);
      toast.error(pesan);
    } finally {
      setMengirim(null);
    }
  };

  return (
    <div>
      <h1 className="text-xl font-bold mb-4">Checkout</h1>

      <div className="bg-blue-600 text-white rounded-xl px-4 py-3 mb-4 flex items-center justify-between">
        <span className="text-sm opacity-90">Nomor meja</span>
        <span className="text-xl font-bold">{meja.nomor}</span>
      </div>

      {perubahan.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 text-amber-800 text-sm rounded-xl p-3 mb-4" role="alert">
          Keranjang diperbarui sesuai menu terbaru. Silakan periksa kembali pesanan Anda.
        </div>
      )}

      <div className="bg-white rounded-xl shadow-sm divide-y">
        {cart.map((item) => (
          <div key={item.productId} className="flex justify-between gap-3 p-3 text-sm">
            <div>
              <p className="font-medium">{item.nama}</p>
              <p className="text-gray-500">
                {item.quantity} × {rupiah(item.harga)}
              </p>
              {item.habis && <p className="text-red-600 text-xs font-semibold">Tidak tersedia</p>}
            </div>
            <p className="font-semibold">{rupiah(item.harga * item.quantity)}</p>
          </div>
        ))}
        <div className="flex justify-between p-3 text-lg font-bold">
          <span>Total pembayaran</span>
          <span>{rupiah(total)}</span>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm p-4 mt-4 space-y-3">
        <div>
          <label htmlFor="nama" className="block text-sm font-medium mb-1">Nama (opsional)</label>
          <input id="nama" value={nama} maxLength={60} onChange={(e) => setNama(e.target.value)} placeholder="Agar pelayan mudah memanggil Anda" className="w-full border border-gray-300 rounded-lg px-3 py-2" />
        </div>
        <div>
          <label htmlFor="catatan" className="block text-sm font-medium mb-1">Catatan untuk dapur (opsional)</label>
          <textarea id="catatan" value={catatan} maxLength={300} rows={3} onChange={(e) => setCatatan(e.target.value)} placeholder="mis. tidak pedas, tanpa bawang" className="w-full border border-gray-300 rounded-lg px-3 py-2" />
          <p className="text-xs text-gray-400 text-right">{catatan.length}/300</p>
        </div>
      </div>

      {error && (
        <p className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl px-4 py-3 mt-4" role="alert">
          {error}
        </p>
      )}
      {tidakTersedia && (
        <p className="text-sm text-red-600 mt-3">
          Ada menu yang tidak tersedia. <Link to="/keranjang" className="underline font-semibold">Kembali ke keranjang</Link> untuk menghapusnya.
        </p>
      )}

      <div className="space-y-3 mt-5">
        {bayarOnlineAktif && (
          <button onClick={() => kirim('online')} disabled={terkunci} className="w-full rounded-xl bg-blue-600 px-4 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50">
            {mengirim === 'online' ? 'Mengirim pesanan…' : 'Pesan & Bayar Online'}
          </button>
        )}
        <button
          onClick={() => kirim('kasir')}
          disabled={terkunci}
          className={`w-full rounded-xl px-4 py-3.5 text-sm font-semibold shadow-sm transition focus:outline-none focus:ring-2 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${bayarOnlineAktif ? 'border border-gray-300 bg-white text-gray-700 hover:border-gray-400 hover:bg-gray-50 focus:ring-gray-300' : 'bg-blue-600 text-white hover:bg-blue-700 focus:ring-blue-500'}`}
        >
          {mengirim === 'kasir' ? 'Mengirim pesanan…' : 'Pesan, bayar di kasir'}
        </button>
        <p className="text-xs text-gray-400 text-center">
          Pesanan langsung diteruskan ke dapur. Pembayaran online dapat dilakukan sekarang atau nanti dari halaman pesanan.
        </p>
      </div>
    </div>
  );
}
