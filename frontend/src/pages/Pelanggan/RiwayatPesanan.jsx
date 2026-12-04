import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { pelangganApi } from './api';
import { usePelanggan } from './pelangganContext';
import { ambilToken } from './session';
import { Kerangka, Lencana, PanelPesan } from './Komponen';
import { labelPembayaran, labelStatusPesanan, pesanDariError, ringkasItem, rupiah, waktuLokal } from './format';
import { useRealtime } from '../../lib/useRealtime';

/** Riwayat pesanan milik tamu pada perangkat ini (diidentifikasi lewat token sesi; tidak bisa melihat milik orang lain). */
export default function RiwayatPesanan() {
  const { adaSesi, meja } = usePelanggan();
  const [daftar, setDaftar] = useState(null);
  const [error, setError] = useState('');

  const muat = useCallback(async () => {
    try {
      const res = await pelangganApi.get('/pelanggan/pesanan');
      setDaftar(res.data);
      setError('');
    } catch (err) {
      setError(pesanDariError(err, 'Gagal memuat riwayat pesanan.'));
    }
  }, []);

  useEffect(() => {
    if (adaSesi) muat();
  }, [adaSesi, muat]);

  useRealtime({ token: ambilToken(), enabled: adaSesi, onEvent: muat, onPoll: muat, pollAmanMs: 30000 });

  if (!adaSesi) {
    return (
      <PanelPesan ikon="📱" judul="Belum ada riwayat">
        <p>Riwayat pesanan tersimpan di perangkat yang Anda gunakan untuk memesan.</p>
        <p>Pindai QR Code pada meja Anda untuk mulai memesan.</p>
      </PanelPesan>
    );
  }

  if (daftar === null && !error) return <Kerangka baris={3} />;

  if (error && daftar === null) {
    return (
      <PanelPesan ikon="📡" judul="Gagal memuat riwayat">
        <p>{error}</p>
        <button onClick={muat} className="inline-flex items-center gap-2 bg-blue-600 text-white font-semibold px-4 py-2 rounded-lg">
          <RefreshCw size={16} /> Coba lagi
        </button>
      </PanelPesan>
    );
  }

  if (daftar.length === 0) {
    return (
      <PanelPesan ikon="🧾" judul="Belum ada pesanan">
        <p>Pesanan yang Anda buat akan muncul di sini.</p>
        {meja && (
          <Link to={`/menu/${meja.token}`} className="inline-block bg-blue-600 text-white font-semibold px-5 py-2.5 rounded-lg">
            Lihat menu
          </Link>
        )}
      </PanelPesan>
    );
  }

  return (
    <div>
      <h1 className="text-xl font-bold mb-4">Pesanan saya</h1>
      {error && <p className="text-xs text-amber-600 mb-2">{error}</p>}
      <ul className="space-y-3">
        {daftar.map((p) => {
          const status = labelStatusPesanan(p.status);
          const bayar = labelPembayaran(p.pembayaran.status);
          return (
            <li key={p.id}>
              <Link to={`/pesanan/${p.id}`} className="block bg-white rounded-xl shadow-sm p-4 hover:shadow-md transition">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold tracking-wide">#{p.kode}</p>
                    <p className="text-xs text-gray-500">Meja {p.mejaNomor} · {waktuLokal(p.createdAt)}</p>
                  </div>
                  <p className="font-bold">{rupiah(p.totalHarga)}</p>
                </div>
                <p className="text-sm text-gray-600 mt-2 truncate">{ringkasItem(p.items)}</p>
                <div className="flex flex-wrap gap-2 mt-3">
                  <Lencana warna={status.warna}>{status.label}</Lencana>
                  <Lencana warna={bayar.warna}>{bayar.label}</Lencana>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
