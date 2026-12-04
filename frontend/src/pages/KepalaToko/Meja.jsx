import React, { useState, useEffect, useCallback, useRef } from "react";
import axios from "axios";
import { QRCodeCanvas, QRCodeSVG } from "qrcode.react";
import { API_BASE_URL } from "../../config/api";
import { useRealtime } from "../../lib/useRealtime";

const API_URL = `${API_BASE_URL}/meja`;
const FORM_KOSONG = { nomor: "", nama: "", kapasitas: 4, aktif: true };

const pesanError = (err, cadangan) => {
  const pesan = err.response?.data?.message;
  return Array.isArray(pesan) ? pesan.join(", ") : pesan || cadangan;
};

const Meja = () => {
  const [daftarMeja, setDaftarMeja] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [form, setForm] = useState(FORM_KOSONG);
  const [formTerbuka, setFormTerbuka] = useState(false);
  const [editId, setEditId] = useState(null);
  const [menyimpan, setMenyimpan] = useState(false);
  const [mejaQr, setMejaQr] = useState(null); // meja yang QR-nya sedang ditampilkan
  const qrKotakRef = useRef(null);
  const qrCanvasRef = useRef(null);

  const fetchMeja = useCallback(async () => {
    try {
      const response = await axios.get(API_URL);
      setDaftarMeja(response.data);
      // jaga agar modal QR selalu memakai data terbaru (mis. setelah regenerasi)
      setMejaQr((lama) => (lama ? response.data.find((m) => m.id === lama.id) || null : null));
      setError("");
    } catch (err) {
      console.error("Gagal memuat daftar meja:", err);
      setError(pesanError(err, "Gagal memuat daftar meja. Pastikan backend berjalan."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMeja();
  }, [fetchMeja]);

  // Status "terisi" mengikuti pesanan aktif -> perbarui otomatis
  useRealtime({ token: localStorage.getItem("token"), onEvent: fetchMeja, onPoll: fetchMeja, pollAmanMs: 30000 });

  const bukaFormBaru = () => {
    setEditId(null);
    setForm(FORM_KOSONG);
    setFormTerbuka(true);
    setInfo("");
  };

  const bukaFormEdit = (meja) => {
    setEditId(meja.id);
    setForm({ nomor: meja.nomor, nama: meja.nama || "", kapasitas: meja.kapasitas, aktif: meja.aktif });
    setFormTerbuka(true);
    setInfo("");
  };

  const simpanMeja = async (e) => {
    e.preventDefault();
    setMenyimpan(true);
    setError("");
    const payload = {
      nomor: form.nomor.trim(),
      nama: form.nama.trim(),
      kapasitas: Number(form.kapasitas),
      aktif: Boolean(form.aktif),
    };
    try {
      if (editId) {
        await axios.patch(`${API_URL}/${editId}`, payload);
        setInfo(`Meja ${payload.nomor} berhasil diperbarui.`);
      } else {
        await axios.post(API_URL, payload);
        setInfo(`Meja ${payload.nomor} berhasil ditambahkan beserta QR Code uniknya.`);
      }
      setFormTerbuka(false);
      fetchMeja();
    } catch (err) {
      setError(pesanError(err, "Gagal menyimpan meja."));
    } finally {
      setMenyimpan(false);
    }
  };

  const ubahAktif = async (meja) => {
    setError("");
    try {
      await axios.patch(`${API_URL}/${meja.id}`, { aktif: !meja.aktif });
      fetchMeja();
    } catch (err) {
      setError(pesanError(err, "Gagal mengubah status meja."));
    }
  };

  const hapusMeja = async (meja) => {
    if (!window.confirm(`Hapus Meja ${meja.nomor}? Tindakan ini tidak dapat dibatalkan.`)) return;
    setError("");
    try {
      await axios.delete(`${API_URL}/${meja.id}`);
      setInfo(`Meja ${meja.nomor} dihapus.`);
      fetchMeja();
    } catch (err) {
      setError(pesanError(err, "Gagal menghapus meja."));
    }
  };

  const regenerasiQr = async (meja) => {
    if (
      !window.confirm(
        `Buat QR Code baru untuk Meja ${meja.nomor}?\n\nQR Code lama (yang sudah dicetak) langsung tidak berlaku. Pesanan yang sudah ada tidak terpengaruh.`,
      )
    )
      return;
    try {
      await axios.post(`${API_URL}/${meja.id}/regenerasi-qr`);
      setInfo(`QR Code Meja ${meja.nomor} diperbarui. Cetak ulang QR Code yang baru.`);
      fetchMeja();
    } catch (err) {
      setError(pesanError(err, "Gagal meregenerasi QR Code."));
    }
  };

  const salinUrl = async (url) => {
    try {
      await navigator.clipboard.writeText(url);
      setInfo("Tautan menu disalin.");
    } catch {
      window.prompt("Salin tautan berikut:", url);
    }
  };

  // Unduh PNG: QR + nomor meja di bawahnya (siap cetak)
  const unduhPng = (meja) => {
    const sumber = qrCanvasRef.current?.querySelector("canvas");
    if (!sumber) return;
    const lebar = 1100;
    const tinggi = 1300;
    const kanvas = document.createElement("canvas");
    kanvas.width = lebar;
    kanvas.height = tinggi;
    const ctx = kanvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, lebar, tinggi);
    ctx.fillStyle = "#111827";
    ctx.textAlign = "center";
    ctx.font = "bold 64px sans-serif";
    ctx.fillText("Scan untuk memesan", lebar / 2, 110);
    ctx.drawImage(sumber, 50, 160, 1000, 1000);
    ctx.font = "bold 90px sans-serif";
    ctx.fillText(`Meja ${meja.nomor}`, lebar / 2, 1260);
    const link = document.createElement("a");
    link.download = `qr-meja-${String(meja.nomor).replace(/[^a-z0-9-_]/gi, "_")}.png`;
    link.href = kanvas.toDataURL("image/png");
    link.click();
  };

  // Cetak: buka jendela khusus berisi QR (SVG) + nomor meja
  const cetak = (meja) => {
    const svg = qrKotakRef.current?.querySelector("svg");
    if (!svg) return;
    const jendela = window.open("", "_blank", "width=700,height=900");
    if (!jendela) {
      setError("Pop-up diblokir browser. Izinkan pop-up untuk mencetak QR Code.");
      return;
    }
    const aman = (teks) => String(teks).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    jendela.document.write(`<!doctype html><html><head><title>QR Meja ${aman(meja.nomor)}</title>
      <style>
        body{font-family:Arial,Helvetica,sans-serif;text-align:center;margin:0;padding:40px}
        h1{font-size:32px;margin:0 0 20px}
        .qr svg{width:420px;height:420px}
        h2{font-size:64px;margin:20px 0 0}
        p{color:#555;font-size:16px}
      </style></head><body>
      <h1>Scan untuk memesan</h1>
      <div class="qr">${svg.outerHTML}</div>
      <h2>Meja ${aman(meja.nomor)}</h2>
      <p>Arahkan kamera ponsel ke QR Code ini</p>
      <script>window.onload=function(){window.print()}</script>
      </body></html>`);
    jendela.document.close();
  };

  return (
    <div className="p-6 bg-gray-100 min-h-screen">
      <div className="max-w-6xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div>
            <h1 className="text-3xl font-bold text-gray-800">Meja &amp; QR Code</h1>
            <p className="text-sm text-gray-500">
              Setiap meja memiliki satu QR Code unik. Pelanggan memindai QR untuk membuka menu digital dengan nomor meja otomatis.
            </p>
          </div>
          <button
            onClick={bukaFormBaru}
            className="bg-blue-600 hover:bg-blue-700 text-white font-semibold px-4 py-2 rounded-lg shadow"
          >
            + Tambah Meja
          </button>
        </div>

        {error && <p className="bg-red-50 text-red-600 border border-red-200 rounded-lg px-4 py-2 mb-4">{error}</p>}
        {info && <p className="bg-green-50 text-green-700 border border-green-200 rounded-lg px-4 py-2 mb-4">{info}</p>}

        {loading ? (
          <p className="text-center text-gray-500">Memuat daftar meja...</p>
        ) : daftarMeja.length === 0 ? (
          <div className="bg-white rounded-xl shadow p-10 text-center text-gray-500">
            Belum ada meja. Klik <strong>+ Tambah Meja</strong> untuk membuat meja pertama dan QR Code-nya.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {daftarMeja.map((meja) => (
              <div key={meja.id} className={`bg-white rounded-xl shadow p-5 ${meja.aktif ? "" : "opacity-70"}`}>
                <div className="flex items-start justify-between">
                  <div>
                    <h2 className="text-2xl font-bold text-gray-800">Meja {meja.nomor}</h2>
                    {meja.nama && <p className="text-sm text-gray-500">{meja.nama}</p>}
                    <p className="text-sm text-gray-500">Kapasitas {meja.kapasitas} orang</p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span
                      className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
                        meja.aktif ? "bg-green-100 text-green-700" : "bg-gray-200 text-gray-600"
                      }`}
                    >
                      {meja.aktif ? "Aktif" : "Nonaktif"}
                    </span>
                    <span
                      className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
                        meja.terisi ? "bg-amber-100 text-amber-700" : "bg-blue-50 text-blue-600"
                      }`}
                    >
                      {meja.terisi ? `Terisi · ${meja.pesananAktif} pesanan` : "Kosong"}
                    </span>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    onClick={() => setMejaQr(meja)}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold px-3 py-1.5 rounded-lg"
                  >
                    Lihat QR
                  </button>
                  <button
                    onClick={() => bukaFormEdit(meja)}
                    className="bg-yellow-500 hover:bg-yellow-600 text-white text-sm font-semibold px-3 py-1.5 rounded-lg"
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => ubahAktif(meja)}
                    className="bg-gray-600 hover:bg-gray-700 text-white text-sm font-semibold px-3 py-1.5 rounded-lg"
                  >
                    {meja.aktif ? "Nonaktifkan" : "Aktifkan"}
                  </button>
                  <button
                    onClick={() => hapusMeja(meja)}
                    className="bg-red-500 hover:bg-red-600 text-white text-sm font-semibold px-3 py-1.5 rounded-lg"
                  >
                    Hapus
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Form tambah / edit meja */}
      {formTerbuka && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <form onSubmit={simpanMeja} className="bg-white rounded-xl shadow-xl w-full max-w-md p-6 space-y-4">
            <h2 className="text-xl font-bold text-gray-800">{editId ? "Edit Meja" : "Tambah Meja"}</h2>
            <div>
              <label className="block mb-1 font-medium">Nomor meja</label>
              <input
                required
                maxLength={20}
                value={form.nomor}
                onChange={(e) => setForm({ ...form, nomor: e.target.value })}
                placeholder="mis. 1 atau A1"
                className="w-full border border-gray-300 p-2 rounded"
              />
            </div>
            <div>
              <label className="block mb-1 font-medium">Nama / area (opsional)</label>
              <input
                maxLength={60}
                value={form.nama}
                onChange={(e) => setForm({ ...form, nama: e.target.value })}
                placeholder="mis. Teras, Lantai 2"
                className="w-full border border-gray-300 p-2 rounded"
              />
            </div>
            <div>
              <label className="block mb-1 font-medium">Kapasitas</label>
              <input
                type="number"
                min={1}
                max={100}
                required
                value={form.kapasitas}
                onChange={(e) => setForm({ ...form, kapasitas: e.target.value })}
                className="w-full border border-gray-300 p-2 rounded"
              />
            </div>
            <label className="flex items-center gap-2 font-medium">
              <input type="checkbox" checked={form.aktif} onChange={(e) => setForm({ ...form, aktif: e.target.checked })} />
              Meja aktif (QR dapat dipakai memesan)
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setFormTerbuka(false)} className="px-4 py-2 rounded-lg bg-gray-200 hover:bg-gray-300">
                Batal
              </button>
              <button
                type="submit"
                disabled={menyimpan}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold disabled:opacity-60"
              >
                {menyimpan ? "Menyimpan..." : "Simpan"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal QR Code */}
      {mejaQr && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-6 text-center">
            <h2 className="text-xl font-bold text-gray-800">QR Code Meja {mejaQr.nomor}</h2>
            <p className="text-sm text-gray-500 mb-4">Tempel atau cetak QR ini pada meja.</p>

            <div ref={qrKotakRef} className="inline-block p-4 bg-white border rounded-xl">
              <QRCodeSVG value={mejaQr.urlMenu} size={240} marginSize={2} level="M" />
            </div>
            {/* Kanvas resolusi tinggi (tersembunyi) khusus untuk unduh PNG */}
            <div ref={qrCanvasRef} style={{ position: "absolute", left: "-9999px", top: 0 }} aria-hidden="true">
              <QRCodeCanvas value={mejaQr.urlMenu} size={1000} marginSize={2} level="M" />
            </div>

            <p className="mt-3 text-xs text-gray-500 break-all">{mejaQr.urlMenu}</p>
            {!mejaQr.aktif && <p className="mt-2 text-sm text-red-600">Meja nonaktif: QR ini belum dapat dipakai memesan.</p>}

            <div className="mt-4 grid grid-cols-2 gap-2">
              <button onClick={() => unduhPng(mejaQr)} className="bg-blue-600 hover:bg-blue-700 text-white font-semibold py-2 rounded-lg">
                Unduh PNG
              </button>
              <button onClick={() => cetak(mejaQr)} className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-2 rounded-lg">
                Cetak
              </button>
              <button onClick={() => salinUrl(mejaQr.urlMenu)} className="bg-gray-200 hover:bg-gray-300 py-2 rounded-lg">
                Salin tautan
              </button>
              <button onClick={() => regenerasiQr(mejaQr)} className="bg-red-100 hover:bg-red-200 text-red-700 font-semibold py-2 rounded-lg">
                Buat QR baru
              </button>
            </div>
            <button onClick={() => setMejaQr(null)} className="mt-4 text-gray-500 hover:text-gray-700 text-sm">
              Tutup
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default Meja;
