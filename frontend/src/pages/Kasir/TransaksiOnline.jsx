import React, { useState, useEffect, useCallback, useMemo } from "react";
import axios from "axios";
import { API_BASE_URL } from "../../config/api";
import { useRealtime } from "../../lib/useRealtime";

const API_URL = `${API_BASE_URL}/midtrans/transaksi`;

const FILTER = [
  { nilai: "", label: "Semua" },
  { nilai: "MENUNGGU", label: "Menunggu" },
  { nilai: "BERHASIL", label: "Berhasil" },
  { nilai: "GAGAL", label: "Gagal" },
  { nilai: "KEDALUWARSA", label: "Kedaluwarsa" },
  { nilai: "DIBATALKAN", label: "Dibatalkan" },
  { nilai: "DIKEMBALIKAN", label: "Dikembalikan" },
];

const WARNA_STATUS = {
  MENUNGGU: "bg-amber-100 text-amber-700",
  BERHASIL: "bg-green-100 text-green-700",
  GAGAL: "bg-red-100 text-red-700",
  KEDALUWARSA: "bg-gray-200 text-gray-600",
  DIBATALKAN: "bg-gray-200 text-gray-600",
  DIKEMBALIKAN: "bg-purple-100 text-purple-700",
};

const rupiah = (n) => `Rp ${Number(n || 0).toLocaleString("id-ID")}`;

const TransaksiOnline = () => {
  const [transaksi, setTransaksi] = useState([]);
  const [filter, setFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchTransaksi = useCallback(async () => {
    try {
      const response = await axios.get(API_URL, { params: { limit: 300 } });
      setTransaksi(response.data);
      setError("");
    } catch (err) {
      console.error("Gagal memuat transaksi online:", err);
      setError("Gagal memuat transaksi online. Pastikan backend berjalan.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTransaksi();
  }, [fetchTransaksi]);

  const { tersambung } = useRealtime({
    token: localStorage.getItem("token"),
    onEvent: fetchTransaksi,
    onPoll: fetchTransaksi,
  });

  const tampil = useMemo(() => (filter ? transaksi.filter((t) => t.status === filter) : transaksi), [transaksi, filter]);

  const ringkasan = useMemo(() => {
    const hariIni = new Date().toDateString();
    const berhasilHariIni = transaksi.filter((t) => t.status === "BERHASIL" && new Date(t.createdAt).toDateString() === hariIni);
    return {
      pendapatan: berhasilHariIni.reduce((s, t) => s + t.grossAmount, 0),
      jumlahBerhasil: berhasilHariIni.length,
      menunggu: transaksi.filter((t) => t.status === "MENUNGGU").length,
      perluTindakan: transaksi.filter((t) => t.catatan && (t.status === "BERHASIL" || t.status === "DIKEMBALIKAN")).length,
    };
  }, [transaksi]);

  return (
    <div className="p-6 bg-gray-100 min-h-screen">
      <div className="max-w-6xl mx-auto">
        <h1 className="text-3xl font-bold text-gray-800">Transaksi Online (Midtrans)</h1>
        <p className="text-sm text-gray-500 mb-5">
          Status pembayaran diperbarui otomatis oleh backend setelah notifikasi Midtrans diverifikasi — tidak perlu konfirmasi manual.{" "}
          <span className="text-xs">{tersambung ? "🟢 Real-time aktif" : "🟠 Memperbarui berkala"}</span>
        </p>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <div className="bg-white rounded-xl shadow p-4">
            <p className="text-xs text-gray-500">Pembayaran online hari ini</p>
            <p className="text-xl font-bold text-green-600">{rupiah(ringkasan.pendapatan)}</p>
          </div>
          <div className="bg-white rounded-xl shadow p-4">
            <p className="text-xs text-gray-500">Transaksi berhasil hari ini</p>
            <p className="text-xl font-bold text-gray-800">{ringkasan.jumlahBerhasil}</p>
          </div>
          <div className="bg-white rounded-xl shadow p-4">
            <p className="text-xs text-gray-500">Menunggu pembayaran</p>
            <p className="text-xl font-bold text-amber-600">{ringkasan.menunggu}</p>
          </div>
          <div className="bg-white rounded-xl shadow p-4">
            <p className="text-xs text-gray-500">Perlu tindakan Kasir</p>
            <p className={`text-xl font-bold ${ringkasan.perluTindakan ? "text-red-600" : "text-gray-800"}`}>{ringkasan.perluTindakan}</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 mb-4">
          {FILTER.map((f) => (
            <button
              key={f.nilai || "semua"}
              onClick={() => setFilter(f.nilai)}
              className={`px-3 py-1.5 rounded-full text-sm font-medium border ${
                filter === f.nilai ? "bg-blue-600 text-white border-blue-600" : "bg-white text-gray-600 border-gray-300 hover:bg-gray-50"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {error && <p className="bg-red-50 text-red-600 border border-red-200 rounded-lg px-4 py-2 mb-4">{error}</p>}

        {loading ? (
          <p className="text-center text-gray-500">Memuat transaksi...</p>
        ) : tampil.length === 0 ? (
          <div className="bg-white rounded-xl shadow p-10 text-center text-gray-500">Belum ada transaksi pada filter ini.</div>
        ) : (
          <div className="bg-white rounded-xl shadow overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-gray-600 text-left">
                <tr>
                  <th className="px-4 py-3">Waktu</th>
                  <th className="px-4 py-3">Pesanan</th>
                  <th className="px-4 py-3">Metode</th>
                  <th className="px-4 py-3 text-right">Jumlah</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Catatan</th>
                </tr>
              </thead>
              <tbody>
                {tampil.map((t) => (
                  <tr key={t.id} className="border-t align-top">
                    <td className="px-4 py-3 whitespace-nowrap">{new Date(t.createdAt).toLocaleString("id-ID")}</td>
                    <td className="px-4 py-3">
                      <p className="font-semibold">#{String(t.pesanan?.id || t.pesananId).slice(0, 8).toUpperCase()}</p>
                      <p className="text-xs text-gray-500">
                        {t.pesanan?.sumber === "QR_PELANGGAN" ? "Pesanan QR" : "Waiter"}
                        {t.pesanan?.mejaNomor ? ` · Meja ${t.pesanan.mejaNomor}` : ""}
                      </p>
                      <p className="text-[11px] text-gray-400 break-all">{t.midtransOrderId}</p>
                    </td>
                    <td className="px-4 py-3">{t.paymentType ? t.paymentType.replace(/_/g, " ") : "—"}</td>
                    <td className="px-4 py-3 text-right font-semibold">{rupiah(t.grossAmount)}</td>
                    <td className="px-4 py-3">
                      <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${WARNA_STATUS[t.status] || "bg-gray-100"}`}>{t.status}</span>
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-600 max-w-xs">
                      {t.catatan ? (
                        <span className={t.status === "BERHASIL" || t.status === "DIKEMBALIKAN" ? "text-red-600 font-medium" : ""}>{t.catatan}</span>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default TransaksiOnline;
