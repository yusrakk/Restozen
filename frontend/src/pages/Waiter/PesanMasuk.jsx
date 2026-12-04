import React, { useState, useEffect, useCallback } from "react";
import axios from "axios";
import { API_BASE_URL } from '../../config/api';
import { useRealtime } from '../../lib/useRealtime';
import { BadgeSumber, BadgePembayaran, CatatanPesanan } from '../../components/OrderBadges';

const PesanMasuk = () => {
  const [orders, setOrders] = useState([]);
  const [error, setError] = useState("");

  const fetchOrders = useCallback(async () => {
    try {
      const response = await axios.get(`${API_BASE_URL}/pesanan`);

      // Filter hanya status "SELESAI"
      const filteredOrders = response.data.filter(
        (order) => order.status === "SELESAI"
      );

      // Urutkan berdasarkan waktu selesai terbaru
      const sortedOrders = filteredOrders.sort(
        (a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)
      );

      setOrders(sortedOrders);
    } catch (err) {
      console.error("Gagal mengambil daftar pesanan:", err);
    }
  }, []);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  const { tersambung } = useRealtime({
    token: localStorage.getItem("token"),
    onEvent: fetchOrders,
    onPoll: fetchOrders,
  });

  // Pesanan yang sudah LUNAS (mis. dibayar online lewat Midtrans) ditutup oleh Waiter setelah diantar.
  // Pesanan yang belum lunas tetap menunggu pembayaran di Kasir seperti alur lama.
  const tandaiSudahDiantar = async (order) => {
    try {
      await axios.patch(`${API_BASE_URL}/pesanan/${order.id}`, { status: "DIBAYAR" });
      setError("");
      fetchOrders();
    } catch (err) {
      setError(err.response?.data?.message || "Gagal menandai pesanan sudah diantar.");
    }
  };

  return (
    <div className="bg-gray-50 min-h-screen p-8">
      <h1 className="text-4xl font-bold mb-2 text-center text-gray-800">
        ✅ Pesanan Selesai
      </h1>
      <p className="text-center text-xs text-gray-400 mb-8">
        {tersambung ? "🟢 Real-time aktif" : "🟠 Memperbarui berkala"}
      </p>
      {error && <p className="text-red-500 text-center mb-4">{error}</p>}

      {orders.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-1 md:grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-8">
          {orders.map((order) => (
            <div
              key={order.id}
              className="bg-white rounded-2xl shadow-lg p-6 hover:shadow-2xl transition"
            >
              <div className="space-y-2 text-gray-600">
                <p><span className="font-semibold">ID:</span> {order.id}</p>
 <div className="flex flex-wrap gap-2">
                  <BadgeSumber order={order} />
                  <BadgePembayaran order={order} />
                </div>
                <p><span className="font-semibold">Waiter:</span> {order.waiterId ?? "— (pesanan mandiri pelanggan)"}</p>
                <p>
                  <span className="font-semibold">Status:</span> 
                  <span className="ml-2 font-bold text-green-600">
                    {order.status}
                  </span>
                </p>
                <p><span className="font-semibold">Tanggal:</span> {new Date(order.updatedAt).toLocaleString()}</p>
              </div>

              <div className="mt-4">
                <h3 className="text-lg font-bold text-gray-700 mb-2">🛍️ Detail:</h3>
                <ul className="list-disc list-inside text-gray-600 space-y-1">
                  {order.OrderItem.map((item, index) => (
                    <li key={index}>
                      {item.product?.nama || `Produk ID: ${item.productId}`} - 
                      Rp {item.hargaSatuan?.toLocaleString()} x {item.quantity} = 
                      <span className="font-semibold"> Rp {(item.hargaSatuan * item.quantity).toLocaleString()}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <CatatanPesanan order={order} />

              <p className="text-lg font-bold text-gray-800 mt-6">
                💰 Rp {order.totalHarga.toLocaleString()}
              </p>

              {order.Pembayaran?.length > 0 ? (
                <button
                  onClick={() => tandaiSudahDiantar(order)}
                  className="mt-4 w-full bg-green-600 hover:bg-green-700 text-white font-semibold py-2 rounded-lg transition"
                >
                  🍽️ Sudah Diantar
                </button>
              ) : (
                <p className="mt-4 text-sm text-amber-600">Menunggu pembayaran di kasir.</p>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="italic text-gray-400 text-center">Belum ada pesanan selesai.</p>
      )}
    </div>
  );
};

export default PesanMasuk;