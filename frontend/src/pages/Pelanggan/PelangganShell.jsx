import React from 'react';
import PelangganProvider from './PelangganProvider';
import PelangganLayout from './PelangganLayout';

/** Pembungkus rute pelanggan: konteks sesi/keranjang + tata letak (header, toast). */
export default function PelangganShell() {
  return (
    <PelangganProvider>
      <PelangganLayout />
    </PelangganProvider>
  );
}
