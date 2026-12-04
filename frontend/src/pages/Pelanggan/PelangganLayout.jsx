import React from 'react';
import { Link, Outlet } from 'react-router-dom';
import { ReceiptText, ShoppingCart, Utensils } from 'lucide-react';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import { usePelanggan } from './pelangganContext';

export default function PelangganLayout() {
  const { meja, jumlah } = usePelanggan();

  return (
    <div className="min-h-screen bg-gray-100 text-gray-800">
      <header className="sticky top-0 z-30 bg-blue-950 text-white shadow">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <Link to={meja ? `/menu/${meja.token}` : '/riwayat'} className="flex items-center gap-2 font-bold text-lg">
            <Utensils size={20} /> RestoZen
          </Link>
          {meja && <span className="text-xs font-semibold bg-blue-800 rounded-full px-3 py-1">Meja {meja.nomor}</span>}
          <nav className="flex items-center gap-1">
            <Link to="/riwayat" className="p-2 rounded-lg hover:bg-blue-900" aria-label="Pesanan saya">
              <ReceiptText size={22} />
            </Link>
            <Link to="/keranjang" className="relative p-2 rounded-lg hover:bg-blue-900" aria-label="Keranjang">
              <ShoppingCart size={22} />
              {jumlah > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[1.25rem] h-5 px-1 rounded-full bg-red-500 text-[11px] font-bold flex items-center justify-center">
                  {jumlah}
                </span>
              )}
            </Link>
          </nav>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-5 pb-28">
        <Outlet />
      </main>

      <ToastContainer position="top-center" autoClose={3500} />
    </div>
  );
}
