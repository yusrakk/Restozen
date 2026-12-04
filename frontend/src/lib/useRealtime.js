import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { HEADER_NGROK, PAKAI_HEADER_NGROK, SOCKET_URL } from '../config/api';

export const EVENT_PESANAN_BARU = 'pesanan:baru';
export const EVENT_PESANAN_DIPERBARUI = 'pesanan:diperbarui';
export const EVENT_PEMBAYARAN_DIPERBARUI = 'pembayaran:diperbarui';
export const SEMUA_EVENT = [EVENT_PESANAN_BARU, EVENT_PESANAN_DIPERBARUI, EVENT_PEMBAYARAN_DIPERBARUI];

/**
 * Sinkronisasi real-time (Socket.IO) dengan polling cadangan.
 *  - Tersambung: event dari backend memanggil onEvent(event, payload); polling "pengaman" jarang (pollAmanMs).
 *  - Terputus / gagal tersambung: polling efisien setiap pollTerputusMs (default 3 detik) memanggil onPoll(),
 *    dan onPoll() juga dipanggil sekali begitu koneksi pulih agar event yang terlewat tidak hilang.
 * Server tidak pernah menerima perintah dari klien lewat socket; ini hanya saluran notifikasi.
 */
export function useRealtime({
  token,
  onEvent,
  onPoll,
  events = SEMUA_EVENT,
  enabled = true,
  pollTerputusMs = 3000,
  pollAmanMs = 30000,
}) {
  const [tersambung, setTersambung] = useState(false);
  const onEventRef = useRef(onEvent);
  const onPollRef = useRef(onPoll);
  useEffect(() => {
    onEventRef.current = onEvent;
    onPollRef.current = onPoll;
  });

  const eventsKey = events.join('|');

  useEffect(() => {
    if (!enabled || !token) return undefined;

    const socket = io(SOCKET_URL, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnectionDelayMax: 5000,
      extraHeaders: PAKAI_HEADER_NGROK ? HEADER_NGROK : undefined,
    });

    const handlers = eventsKey.split('|').map((nama) => {
      const handler = (payload) => onEventRef.current?.(nama, payload);
      socket.on(nama, handler);
      return [nama, handler];
    });

    socket.on('connect', () => {
      setTersambung(true);
      onPollRef.current?.(); // sinkronkan ulang: ada kemungkinan event terlewat saat terputus
    });
    socket.on('disconnect', () => setTersambung(false));
    socket.on('connect_error', () => setTersambung(false));
    socket.on('auth_error', () => setTersambung(false));

    return () => {
      handlers.forEach(([nama, handler]) => socket.off(nama, handler));
      socket.disconnect();
      setTersambung(false);
    };
  }, [token, enabled, eventsKey]);

  // Polling cadangan: rapat saat socket terputus, jarang saat tersambung.
  useEffect(() => {
    if (!enabled || !token) return undefined;
    const interval = setInterval(() => onPollRef.current?.(), tersambung ? pollAmanMs : pollTerputusMs);
    return () => clearInterval(interval);
  }, [enabled, token, tersambung, pollTerputusMs, pollAmanMs]);

  return { tersambung };
}
