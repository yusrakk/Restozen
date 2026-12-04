import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import { CheckCircle2, ChefHat, CreditCard, RefreshCw, Utensils, Wifi, WifiOff } from 'lucide-react';
import { pelangganApi } from './api';
import { usePelanggan } from './pelangganContext';
import { useOrderTracking } from './useOrderTracking';
import { tampilkanSnap } from './snap';
import { GambarMenu, Kerangka, Lencana, PanelPesan } from './Komponen';
import { LANGKAH_PESANAN, indeksLangkah, labelPembayaran, pesanDariError, rupiah, waktuLokal } from './format';

const IKON_LANGKAH = [ChefHat, Utensils, CheckCircle2];

function Linimasa({ status }) {
  const sekarang = indeksLangkah(status);
  const selesaiSemua = status === 'DIBAYAR';
  return (
    <ol className="space-y-0" aria-label="Status pesanan">
      {LANGKAH_PESANAN.map((langkah, i) => {
        const Ikon = IKON_LANGKAH[i];
        const sudah = selesaiSemua || i < sekarang;
        const aktif = !selesaiSemua && i === sekarang;
        return (
          <li key={langkah.kunci} className="flex gap-3" aria-current={aktif ? 'step' : undefined}>
            <div className="flex flex-col items-center">
              <span
                className={`w-9 h-9 rounded-full flex items-center justify-center ${
                  sudah ? 'bg-green-500 text-white' : aktif ? 'bg-blue-600 text-white animate-pulse' : 'bg-gray-200 text-gray-400'
                }`}
              >
                <Ikon size={18} />
              </span>
              {i < LANGKAH_PESANAN.length - 1 && <span className={`w-0.5 flex-1 min-h-[1.5rem] ${sudah ? 'bg-green-400' : 'bg-gray-200'}`} />}
            </div>
            <div className="pb-4">
              <p className={`font-semibold ${sudah || aktif ? 'text-gray-800' : 'text-gray-400'}`}>{langkah.judul}</p>
              <p className={`text-sm ${aktif ? 'text-blue-700' : 'text-gray-400'}`}>{aktif || sudah ? langkah.deskripsi : ''}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export default function DetailPesanan() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { adaSesi, meja } = usePelanggan();
  const { order, loading, error, tidakDitemukan, tersambung, refetch } = useOrderTracking(adaSesi ? id : null);
  const [membayar, setMembayar] = useState(false);
  const [mengecek, setMengecek] = useState(false);
  const [bayarOnlineAktif, setBayarOnlineAktif] = useState(false);
  const sudahOtomatis = useRef(false);
  const sudahDariRedirect = useRef(false);

  useEffect(() => {
    if (!adaSesi) return;
    pelangganApi
      .get('/pelanggan/pembayaran/konfigurasi')
      .then((res) => setBayarOnlineAktif(Boolean(res.data?.aktif)))
      .catch(() => setBayarOnlineAktif(false));
  }, [adaSesi]);

  /** Meminta backend memeriksa status ke Midtrans (server-to-server). Klaim dari browser TIDAK dipercaya. */
  const sinkron = useCallback(
    async (diam = false) => {
      try {
        const res = await pelangganApi.post(`/pelanggan/pesanan/${id}/sinkron-pembayaran`);
        await refetch();
        return res.data;
      } catch (err) {
        if (!diam) toast.error(pesanDariError(err, 'Gagal memeriksa status pembayaran.'));
        return null;
      }
    },
    [id, refetch],
  );

  const infoHasil = useCallback((hasil) => {
    const status = hasil?.pembayaran?.status;
    if (status === 'LUNAS') toast.success('Pembayaran diterima. Terima kasih!');
    else if (status === 'MENUNGGU') toast.info('Menunggu pembayaran Anda diselesaikan.');
    else if (status === 'GAGAL') toast.error('Pembayaran gagal. Silakan coba lagi.');
    else if (status === 'KEDALUWARSA') toast.warn('Waktu pembayaran habis. Silakan coba lagi.');
  }, []);

  const bayarSekarang = useCallback(async () => {
    setMembayar(true);
    try {
      const res = await pelangganApi.post(`/pelanggan/pesanan/${id}/bayar`);
      const sesudahSnap = async () => infoHasil(await sinkron(true));
      await tampilkanSnap(
        { snapToken: res.data.snapToken, snapJsUrl: res.data.snapJsUrl, clientKey: res.data.clientKey },
        {
          onSuccess: sesudahSnap,
          onPending: sesudahSnap,
          onError: sesudahSnap,
          onClose: () => sinkron(true),
        },
      );
    } catch (err) {
      if (err.response?.status === 409) {
        toast.info('Pesanan ini sudah dibayar.');
        refetch();
      } else if (err.response?.status === 503) {
        toast.warn('Pembayaran online belum tersedia. Silakan bayar di kasir.');
      } else {
        toast.error(pesanDariError(err, 'Tidak dapat memulai pembayaran. Silakan coba lagi atau bayar di kasir.'));
      }
    } finally {
      setMembayar(false);
    }
  }, [id, sinkron, refetch, infoHasil]);

  const cekPembayaran = async () => {
    setMengecek(true);
    infoHasil(await sinkron(false));
    setMengecek(false);
  };

  // Dari checkout "Pesan & Bayar Online": buka Snap otomatis sekali setelah pesanan termuat
  useEffect(() => {
    if (sudahOtomatis.current || !order || !location.state?.bayarOnline) return;
    sudahOtomatis.current = true;
    navigate(location.pathname, { replace: true, state: null });
    if (order.bisaBayarOnline && bayarOnlineAktif) bayarSekarang();
  }, [order, location, navigate, bayarOnlineAktif, bayarSekarang]);

  // Kembali dari halaman Midtrans (redirect): parameter URL bukan bukti bayar -> minta backend memverifikasi
  useEffect(() => {
    if (sudahDariRedirect.current || !adaSesi) return;
    if (searchParams.get('transaction_status') || searchParams.get('order_id')) {
      sudahDariRedirect.current = true;
      sinkron(true);
    }
  }, [searchParams, adaSesi, sinkron]);

  if (!adaSesi) {
    return (
      <PanelPesan ikon="📱" judul="Sesi tidak ditemukan">
        <p>Pesanan hanya dapat dilihat dari perangkat yang digunakan untuk memesan.</p>
        <p>Pindai QR Code pada meja Anda untuk memulai.</p>
      </PanelPesan>
    );
  }

  if (loading) return <Kerangka baris={3} />;

  if (tidakDitemukan) {
    return (
      <PanelPesan ikon="🔍" judul="Pesanan tidak ditemukan">
        <p>Pesanan ini tidak ada atau bukan milik Anda.</p>
        <Link to="/riwayat" className="inline-block bg-blue-600 text-white font-semibold px-5 py-2.5 rounded-lg">Lihat riwayat pesanan</Link>
      </PanelPesan>
    );
  }

  if (!order) {
    return (
      <PanelPesan ikon="📡" judul="Gagal memuat pesanan">
        <p>{error || 'Terjadi kesalahan.'}</p>
        <button onClick={refetch} className="inline-flex items-center gap-2 bg-blue-600 text-white font-semibold px-4 py-2 rounded-lg">
          <RefreshCw size={16} /> Coba lagi
        </button>
      </PanelPesan>
    );
  }

  const pembayaran = order.pembayaran;
  const lencana = labelPembayaran(pembayaran.status);
  const bisaBayar = order.bisaBayarOnline && bayarOnlineAktif;
  const trackingDiblokir = pembayaran.status === 'BELUM_BAYAR';
  const tombolPrima = 'inline-flex items-center justify-center gap-2 rounded-xl border border-transparent bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60';
  const tombolSekunder = 'inline-flex items-center justify-center gap-2 rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 shadow-sm transition hover:border-gray-400 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-gray-300 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60';

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl shadow-sm p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs text-gray-500">Nomor pesanan</p>
            <h1 className="text-xl font-bold tracking-wide">#{order.kode}</h1>
            <p className="text-sm text-gray-500">
              Meja {order.mejaNomor} · {waktuLokal(order.createdAt)}
            </p>
          </div>
          <span className={`inline-flex items-center gap-1 text-xs ${tersambung ? 'text-green-600' : 'text-amber-600'}`} title={tersambung ? 'Terhubung real-time' : 'Memperbarui otomatis setiap 3 detik'}>
            {tersambung ? <Wifi size={14} /> : <WifiOff size={14} />} {tersambung ? 'Real-time' : 'Memperbarui…'}
          </span>
        </div>
        {error && <p className="text-xs text-amber-600 mt-2">{error}</p>}
      </div>

      {trackingDiblokir ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-100 text-xl">💳</div>
            <div className="flex-1">
              <h2 className="text-lg font-bold text-amber-900">Pesanan belum dibayar</h2>
              <p className="mt-1 text-sm text-amber-700">Selesaikan pembayaran sebelum melanjutkan tracking pesanan.</p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {bisaBayar && (
              <button onClick={bayarSekarang} disabled={membayar} className={tombolPrima}>
                <CreditCard size={18} />
                {membayar ? 'Membuka pembayaran…' : pembayaran.status === 'MENUNGGU' ? 'Lanjutkan pembayaran' : 'Bayar sekarang'}
              </button>
            )}
            {pembayaran.status === 'MENUNGGU' && (
              <button onClick={cekPembayaran} disabled={mengecek} className={tombolSekunder}>
                <RefreshCw size={16} className={mengecek ? 'animate-spin' : ''} /> Cek status pembayaran
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-xl shadow-sm p-4">
          <h2 className="font-bold mb-3">Status pesanan</h2>
          <Linimasa status={order.status} />
        </div>
      )}

      <div className="bg-white rounded-xl shadow-sm p-4" aria-live="polite">
        <div className="flex items-center justify-between mb-2">
          <h2 className="font-bold">Pembayaran</h2>
          <Lencana warna={lencana.warna}>{lencana.label}</Lencana>
        </div>

        {trackingDiblokir ? (
          <p className="text-sm text-amber-700">Pembayaran belum diterima. Selesaikan pembayaran terlebih dahulu agar tracking pesanan bisa dilanjutkan.</p>
        ) : pembayaran.status === 'LUNAS' ? (
          <p className="text-sm text-green-700">
            Pembayaran diterima{pembayaran.metode ? ` (${pembayaran.metode.startsWith('MIDTRANS') ? 'online' : pembayaran.metode})` : ''}. Terima kasih!
          </p>
        ) : (
          <>
            <p className="text-sm text-gray-500 mb-3">
              {pembayaran.status === 'MENUNGGU'
                ? 'Selesaikan pembayaran pada jendela Midtrans. Status akan diperbarui otomatis setelah pembayaran terverifikasi.'
                : 'Bayar online sekarang, atau bayar langsung di kasir.'}
            </p>
            <div className="flex flex-wrap gap-2">
              {bisaBayar && (
                <button onClick={bayarSekarang} disabled={membayar} className={tombolPrima}>
                  <CreditCard size={18} />
                  {membayar ? 'Membuka pembayaran…' : pembayaran.status === 'MENUNGGU' ? 'Lanjutkan pembayaran' : 'Bayar sekarang'}
                </button>
              )}
              {pembayaran.status === 'MENUNGGU' && (
                <button onClick={cekPembayaran} disabled={mengecek} className={tombolSekunder}>
                  <RefreshCw size={16} className={mengecek ? 'animate-spin' : ''} /> Cek status pembayaran
                </button>
              )}
            </div>
            {!bayarOnlineAktif && <p className="text-xs text-gray-400 mt-2">Pembayaran online belum tersedia — silakan bayar di kasir.</p>}
          </>
        )}
      </div>

      <div className="bg-white rounded-xl shadow-sm p-4">
        <h2 className="font-bold mb-3">Rincian pesanan</h2>
        <ul className="divide-y">
          {order.items.map((item) => (
            <li key={item.productId} className="flex items-center gap-3 py-2">
              <GambarMenu src={item.gambarUrl} nama={item.nama ?? 'Menu'} className="w-12 h-12 rounded-lg shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="font-medium truncate">{item.nama ?? 'Menu'}</p>
                <p className="text-xs text-gray-500">{item.quantity} × {rupiah(item.hargaSatuan)}</p>
              </div>
              <p className="font-semibold text-sm">{rupiah(item.subtotal)}</p>
            </li>
          ))}
        </ul>
        {order.catatan && <p className="text-sm text-amber-700 bg-amber-50 rounded-lg px-3 py-2 mt-3">📝 {order.catatan}</p>}
        <div className="flex justify-between text-lg font-bold pt-3 border-t mt-2">
          <span>Total</span>
          <span>{rupiah(order.totalHarga)}</span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Link to={meja ? `/menu/${meja.token}` : '/riwayat'} className="text-center rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700">
          Pesan lagi
        </Link>
        <Link to="/riwayat" className="text-center rounded-xl border border-gray-300 bg-white px-4 py-3 text-sm font-semibold text-gray-700 shadow-sm transition hover:border-gray-400 hover:bg-gray-50">
          Riwayat pesanan
        </Link>
      </div>
    </div>
  );
}
