import { createContext, useContext } from 'react';

export const PelangganContext = createContext(null);

export function usePelanggan() {
  const ctx = useContext(PelangganContext);
  if (!ctx) throw new Error('usePelanggan harus dipakai di dalam PelangganProvider');
  return ctx;
}
