// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const soket = vi.hoisted(() => ({ daftar: [], io: null }));
vi.mock('socket.io-client', () => {
  const buat = () => {
    const h = {};
    const s = {
      on: (e, f) => ((h[e] ||= []).push(f), s),
      off: (e, f) => {
        h[e] = (h[e] || []).filter((x) => x !== f);
      },
      emit: (e, ...a) => (h[e] || []).forEach((f) => f(...a)),
      disconnect: vi.fn(),
    };
    return s;
  };
  soket.io = vi.fn((url, opsi) => {
    const s = buat();
    s.url = url;
    s.opsi = opsi;
    soket.daftar.push(s);
    return s;
  });
  return { io: soket.io };
});
import { useRealtime } from './useRealtime';

describe('useRealtime (Socket.IO + polling cadangan)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    soket.daftar.length = 0;
    soket.io.mockClear();
  });
  afterEach(() => vi.useRealTimers());

  it('tanpa token / dinonaktifkan: tidak membuka koneksi dan tidak polling', () => {
    const onPoll = vi.fn();
    renderHook(() => useRealtime({ token: null, onPoll }));
    renderHook(() => useRealtime({ token: 'jwt', enabled: false, onPoll }));
    act(() => vi.advanceTimersByTime(60000));
    expect(soket.io).not.toHaveBeenCalled();
    expect(onPoll).not.toHaveBeenCalled();
  });

  it('mengirim JWT pada handshake dan meneruskan event ke onEvent', () => {
    const onEvent = vi.fn();
    const { result } = renderHook(() => useRealtime({ token: 'jwt-123', onEvent, onPoll: vi.fn() }));
    expect(soket.io).toHaveBeenCalledTimes(1);
    expect(soket.daftar[0].opsi.auth).toEqual({ token: 'jwt-123' });
    expect(result.current.tersambung).toBe(false);
    act(() => soket.daftar[0].emit('connect'));
    expect(result.current.tersambung).toBe(true);
    act(() => soket.daftar[0].emit('pesanan:diperbarui', { id: 'o1', status: 'SELESAI' }));
    expect(onEvent).toHaveBeenCalledWith('pesanan:diperbarui', { id: 'o1', status: 'SELESAI' });
  });

  it('socket terputus -> polling setiap 3 detik; tersambung -> polling pengaman 30 detik + sinkron ulang saat tersambung', () => {
    const onPoll = vi.fn();
    const { result } = renderHook(() => useRealtime({ token: 'jwt', onPoll }));

    // belum tersambung: polling rapat
    act(() => vi.advanceTimersByTime(9000));
    expect(onPoll).toHaveBeenCalledTimes(3);

    // tersambung: sinkron ulang sekali, lalu polling jarang
    onPoll.mockClear();
    act(() => soket.daftar[0].emit('connect'));
    expect(result.current.tersambung).toBe(true);
    expect(onPoll).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(29000));
    expect(onPoll).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(2000));
    expect(onPoll).toHaveBeenCalledTimes(2);

    // terputus lagi: kembali ke polling 3 detik
    onPoll.mockClear();
    act(() => soket.daftar[0].emit('disconnect'));
    expect(result.current.tersambung).toBe(false);
    act(() => vi.advanceTimersByTime(6000));
    expect(onPoll).toHaveBeenCalledTimes(2);
  });

  it('connect_error atau auth_error dianggap terputus (polling cadangan aktif)', () => {
    const onPoll = vi.fn();
    const { result } = renderHook(() => useRealtime({ token: 'jwt', onPoll }));
    act(() => soket.daftar[0].emit('connect'));
    expect(result.current.tersambung).toBe(true);
    act(() => soket.daftar[0].emit('connect_error', new Error('x')));
    expect(result.current.tersambung).toBe(false);
    act(() => soket.daftar[0].emit('connect'));
    act(() => soket.daftar[0].emit('auth_error', { message: 'token' }));
    expect(result.current.tersambung).toBe(false);
  });

  it('membersihkan koneksi saat komponen dilepas', () => {
    const { unmount } = renderHook(() => useRealtime({ token: 'jwt', onPoll: vi.fn() }));
    const s = soket.daftar[0];
    unmount();
    expect(s.disconnect).toHaveBeenCalledTimes(1);
  });
});
