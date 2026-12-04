import React, { useState } from 'react';
import { Minus, Plus, Utensils } from 'lucide-react';

/** Gambar menu dengan placeholder bila tidak ada/tidak dapat dimuat. */
export function GambarMenu({ src, nama, className = '' }) {
  const [gagal, setGagal] = useState(false);
  if (!src || gagal) {
    return (
      <div className={`flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100 text-blue-300 ${className}`} aria-hidden="true">
        <Utensils size={28} />
      </div>
    );
  }
  return <img src={src} alt={nama} loading="lazy" onError={() => setGagal(true)} className={`object-cover ${className}`} />;
}

/** Tombol − jumlah + */
export function Stepper({ jumlah, onKurang, onTambah, maks = 50, ukuran = 'normal' }) {
  const besar = ukuran === 'besar';
  const tombol = `flex items-center justify-center rounded-full bg-blue-600 text-white active:scale-95 disabled:opacity-40 ${besar ? 'w-11 h-11' : 'w-8 h-8'}`;
  return (
    <div className="flex items-center gap-3">
      <button type="button" onClick={onKurang} className={tombol} aria-label="Kurangi jumlah">
        <Minus size={besar ? 20 : 16} />
      </button>
      <span className={`text-center font-semibold ${besar ? 'min-w-[2rem] text-lg' : 'min-w-[1.5rem]'}`} aria-live="polite">
        {jumlah}
      </span>
      <button type="button" onClick={onTambah} disabled={jumlah >= maks} className={tombol} aria-label="Tambah jumlah">
        <Plus size={besar ? 20 : 16} />
      </button>
    </div>
  );
}

export function Lencana({ warna, children }) {
  return <span className={`inline-flex items-center text-xs font-semibold px-2.5 py-1 rounded-full ${warna}`}>{children}</span>;
}

export function Kerangka({ baris = 3 }) {
  return (
    <div className="space-y-3" role="status" aria-label="Memuat">
      {Array.from({ length: baris }).map((_, i) => (
        <div key={i} className="bg-white rounded-xl p-3 flex gap-3 animate-pulse">
          <div className="w-24 h-24 rounded-lg bg-gray-200" />
          <div className="flex-1 space-y-2 py-1">
            <div className="h-4 bg-gray-200 rounded w-2/3" />
            <div className="h-3 bg-gray-200 rounded w-full" />
            <div className="h-3 bg-gray-200 rounded w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function PanelPesan({ ikon, judul, children }) {
  return (
    <div className="bg-white rounded-xl shadow-sm p-8 text-center">
      {ikon && <div className="text-5xl mb-3">{ikon}</div>}
      <h2 className="text-lg font-bold text-gray-800">{judul}</h2>
      <div className="text-sm text-gray-500 mt-2 space-y-3">{children}</div>
    </div>
  );
}
