import React from "react";

/** Lencana asal pesanan (Waiter / QR pelanggan) + nomor meja. Dipakai pada halaman staf. */
export function BadgeSumber({ order }) {
  const qr = order.sumber === "QR_PELANGGAN";
  if (!qr && !order.mejaNomor) return null;
  return (
    <span
      className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full ${
        qr ? "bg-indigo-100 text-indigo-700" : "bg-gray-100 text-gray-600"
      }`}
    >
      {qr ? "📱 Pesanan QR" : "🧑‍🍳 Waiter"}
      {order.mejaNomor ? ` · Meja ${order.mejaNomor}` : ""}
    </span>
  );
}

/** Lencana status pembayaran: lunas (Kasir manual / Midtrans) atau belum dibayar. */
export function BadgePembayaran({ order }) {
  const pembayaran = order.Pembayaran?.[0];
  if (pembayaran) {
    const online = String(pembayaran.metode || "").startsWith("MIDTRANS");
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-green-100 text-green-700">
        ✅ Lunas · {online ? "Online (Midtrans)" : pembayaran.metode}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-100 text-amber-700">
      ⏳ Belum dibayar
    </span>
  );
}

/** Catatan dari pelanggan (bila ada). */
export function CatatanPesanan({ order }) {
  if (!order.catatan) return null;
  return (
    <p className="text-sm text-amber-700 bg-amber-50 rounded-lg px-3 py-2 mt-3">
      📝 Catatan pelanggan: {order.catatan}
    </p>
  );
}
