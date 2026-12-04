import { useCallback, useEffect, useRef, useState } from 'react';
import { pelangganApi } from './api';
import { ambilToken } from './session';
import { pesanDariError } from './format';
import { useRealtime } from '../../lib/useRealtime';

/**
 * Memantau satu pesanan:
 *  - Socket.IO: event dari backend langsung memperbarui status (target sinkronisasi <= 3 detik);
 *  - bila socket terputus: polling setiap 3 detik; bila tersambung: polling pengaman 30 detik;
 *  - refetch saat tab kembali aktif;
 *  - data selalu diambil dari backend (status tidak pernah disimulasikan di frontend).
 */
export function useOrderTracking(id) {
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tidakDitemukan, setTidakDitemukan] = useState(false);
  const idRef = useRef(id);
  idRef.current = id;

  const refetch = useCallback(async () => {
    if (!idRef.current) return;
    try {
      const res = await pelangganApi.get(`/pelanggan/pesanan/${idRef.current}`);
      setOrder(res.data);
      setError('');
      setTidakDitemukan(false);
    } catch (err) {
      if (err.response?.status === 404) setTidakDitemukan(true);
      else setError(pesanDariError(err, 'Gagal memperbarui status pesanan.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setOrder(null);
    setTidakDitemukan(false);
    if (!id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    refetch();
  }, [id, refetch]);

  const { tersambung } = useRealtime({
    token: ambilToken(),
    enabled: Boolean(id),
    onEvent: (event, payload) => {
      const untukPesananIni = (payload?.id ?? payload?.pesananId) === idRef.current;
      if (!untukPesananIni) return;
      // tampilkan status baru seketika dari event, lalu ambil data lengkap dari server
      if (payload.status && event !== 'pembayaran:diperbarui') {
        setOrder((o) => (o ? { ...o, status: payload.status } : o));
      }
      refetch();
    },
    onPoll: refetch,
  });

  useEffect(() => {
    const saatTabAktif = () => {
      if (document.visibilityState === 'visible') refetch();
    };
    document.addEventListener('visibilitychange', saatTabAktif);
    return () => document.removeEventListener('visibilitychange', saatTabAktif);
  }, [refetch]);

  return { order, loading, error, tidakDitemukan, tersambung, refetch };
}
