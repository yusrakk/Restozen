import React, { useState, useEffect, useCallback } from "react";
import axios from "axios";
import { API_BASE_URL } from '../../config/api';

const API_URL = `${API_BASE_URL}/menu`;

const MENU_BARU = { nama: "", deskripsi: "", harga: "", gambarUrl: "", kategori: "", tersedia: true };

const LaporanMenu = () => {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editProduct, setEditProduct] = useState(null); // Untuk menyimpan produk yang sedang diedit
  const [newProduct, setNewProduct] = useState(MENU_BARU);

  // Fetch data produk
  const fetchProducts = useCallback(async () => {
    try {
      const response = await axios.get(API_URL);
      setProducts(response.data);
      setLoading(false);
    } catch (err) {
      console.error("Error fetching products:", err);
      setError("Gagal memuat data produk.");
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  // Tambah produk baru
  const handleAddProduct = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        nama: newProduct.nama,
        deskripsi: newProduct.deskripsi,
        harga: parseInt(newProduct.harga, 10),
        tersedia: newProduct.tersedia
      };
      // Atribut menu digital pelanggan (opsional)
      if (newProduct.gambarUrl.trim()) payload.gambarUrl = newProduct.gambarUrl.trim();
      if (newProduct.kategori.trim()) payload.kategori = newProduct.kategori.trim();
      const response = await axios.post(API_URL, payload);
      setProducts([...products, response.data]);
      setNewProduct(MENU_BARU);
      setError("");
      alert("Produk berhasil ditambahkan!");
    } catch (err) {
      console.error("Error adding product:", err);
      setError(err.response?.data?.message?.toString() || "Gagal menambahkan produk.");
    }
  };

  // Hapus produk
  const handleDeleteProduct = async (id) => {
    const confirmDelete = window.confirm("Apakah Anda yakin ingin menghapus produk ini?");
    if (confirmDelete) {
      try {
        await axios.delete(`${API_URL}/${id}`);
        setProducts(products.filter((product) => product.id !== id));
        alert("Produk berhasil dihapus!");
      } catch (err) {
        console.error("Error deleting product:", err);
        setError("Gagal menghapus produk.");
      }
    }
  };

  // Edit produk
  const handleEditProduct = (product) => {
    setEditProduct(product); // Set produk yang akan diedit
  };

  // Simpan perubahan produk
  const handleUpdateProduct = async (e) => {
    e.preventDefault();
    try {
      const updatedProduct = {
        harga: parseInt(editProduct.harga, 10),
        tersedia: Boolean(editProduct.tersedia),
        kategori: editProduct.kategori?.trim() ? editProduct.kategori.trim() : null,
        gambarUrl: editProduct.gambarUrl?.trim() ? editProduct.gambarUrl.trim() : null
      };
      await axios.patch(`${API_URL}/${editProduct.id}`, updatedProduct);

      // Perbarui produk di state
      setProducts((prevProducts) =>
        prevProducts.map((product) =>
          product.id === editProduct.id ? { ...product, ...updatedProduct } : product
        )
      );

      setEditProduct(null); // Reset form edit
      alert("Produk berhasil diperbarui!");
    } catch (err) {
      console.error("Error updating product:", err);
      setError(err.response?.data?.message?.toString() || "Gagal memperbarui produk.");
    }
  };

  // Handle perubahan input untuk tambah/edit produk
  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;
    const nilai = type === "checkbox" ? checked : value;
    if (editProduct) {
      setEditProduct((prev) => ({
        ...prev,
        [name]: nilai
      }));
    } else {
      setNewProduct((prev) => ({
        ...prev,
        [name]: nilai
      }));
    }
  };

  // Ubah ketersediaan menu dengan satu klik (menu "habis" tidak dapat dipesan pelanggan)
  const handleToggleTersedia = async (item) => {
    try {
      await axios.patch(`${API_URL}/${item.id}`, { tersedia: !item.tersedia });
      setProducts((prev) => prev.map((p) => (p.id === item.id ? { ...p, tersedia: !item.tersedia } : p)));
    } catch (err) {
      console.error("Error toggling availability:", err);
      setError("Gagal mengubah ketersediaan menu.");
    }
  };

  const primaryButton = "inline-flex items-center justify-center rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60";
  const secondaryButton = "inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-slate-300 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60";
  const editButton = "inline-flex items-center justify-center rounded-xl bg-amber-500 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-300 focus:ring-offset-2";
  const toggleButton = "inline-flex items-center justify-center rounded-xl bg-slate-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-300 focus:ring-offset-2";
  const deleteButton = "inline-flex items-center justify-center rounded-xl bg-red-500 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-red-600 focus:outline-none focus:ring-2 focus:ring-red-300 focus:ring-offset-2";

  return (
    <div className="min-h-screen bg-slate-100 p-4 md:p-6">
      <div className="mx-auto max-w-7xl">
        <h1 className="mb-6 text-center text-3xl font-bold text-slate-800">Laporan Produk</h1>

      {error && <p className="mb-4 text-center text-sm font-medium text-red-600">{error}</p>}

      {/* Form Tambah Produk */}
      <div className="bg-white shadow-md rounded-lg p-6 mb-8">
        <h2 className="text-xl font-semibold mb-4">Tambah Produk Baru</h2>
        <form onSubmit={handleAddProduct} className="space-y-4">
          <div>
            <label className="block mb-1 font-medium">Nama Produk</label>
            <input
              type="text"
              name="nama"
              value={newProduct.nama}
              onChange={handleInputChange}
              required
              className="w-full border border-gray-300 p-2 rounded"
            />
          </div>
          <div>
            <label className="block mb-1 font-medium">Deskripsi</label>
            <input
              type="text"
              name="deskripsi"
              value={newProduct.deskripsi}
              onChange={handleInputChange}
              required
              className="w-full border border-gray-300 p-2 rounded"
            />
          </div>
          <div>
            <label className="block mb-1 font-medium">Harga</label>
            <input
              type="number"
              name="harga"
              value={newProduct.harga}
              onChange={handleInputChange}
              required
              className="w-full border border-gray-300 p-2 rounded"
            />
          </div>
          <div>
            <label className="block mb-1 font-medium">Kategori (opsional)</label>
            <input
              type="text"
              name="kategori"
              list="daftar-kategori"
              placeholder="MAKANAN / MINUMAN"
              value={newProduct.kategori}
              onChange={handleInputChange}
              className="w-full border border-gray-300 p-2 rounded"
            />
            <datalist id="daftar-kategori">
              <option value="MAKANAN" />
              <option value="MINUMAN" />
              <option value="CEMILAN" />
            </datalist>
          </div>
          <div>
            <label className="block mb-1 font-medium">URL Gambar (opsional)</label>
            <input
              type="url"
              name="gambarUrl"
              placeholder="https://..."
              value={newProduct.gambarUrl}
              onChange={handleInputChange}
              className="w-full border border-gray-300 p-2 rounded"
            />
          </div>
          <label className="flex items-center gap-2 font-medium">
            <input
              type="checkbox"
              name="tersedia"
              checked={newProduct.tersedia}
              onChange={handleInputChange}
            />
            Tersedia untuk dipesan
          </label>
          <button
            type="submit"
            className={primaryButton}
          >
            Tambah Produk
          </button>
        </form>
      </div>

      {/* Loader atau Daftar Produk */}
      {loading ? (
        <p className="text-center text-gray-500">Memuat data produk...</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {products.map((item) => (
            <div key={item.id} className="bg-white shadow-md rounded-lg p-4">
              {item.gambarUrl && (
                <img
                  src={item.gambarUrl}
                  alt={item.nama}
                  className="w-full h-32 object-cover rounded mb-3"
                  onError={(e) => { e.currentTarget.style.display = "none"; }}
                />
              )}
              <div className="flex flex-wrap gap-2 mb-1">
                {item.kategori && (
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">{item.kategori}</span>
                )}
                {item.tersedia === false && (
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-red-100 text-red-700">Habis</span>
                )}
              </div>
              <h3 className="text-lg font-semibold text-gray-800">{item.nama}</h3>
              <p className="text-gray-600 text-sm mt-1">{item.deskripsi}</p>
              <p className="text-gray-800 font-bold mt-2">
                Rp {item.harga.toLocaleString()}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  onClick={() => handleEditProduct(item)}
                  className={editButton}
                >
                  Edit
                </button>
                <button
                  onClick={() => handleToggleTersedia(item)}
                  className={toggleButton}
                >
                  {item.tersedia === false ? "Tersedia" : "Habis"}
                </button>
                <button
                  onClick={() => handleDeleteProduct(item.id)}
                  className={deleteButton}
                >
                  Hapus
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Form Edit Produk */}
      {editProduct && (
        <div className="bg-white shadow-md rounded-lg p-6 mt-8">
          <h2 className="text-xl font-semibold mb-4">Edit Produk</h2>
          <form onSubmit={handleUpdateProduct} className="space-y-4">
            <div>
              <label className="block mb-1 font-medium">Harga</label>
              <input
                type="number"
                name="harga"
                value={editProduct.harga}
                onChange={handleInputChange}
                required
                className="w-full border border-gray-300 p-2 rounded"
              />
            </div>
            <div>
              <label className="block mb-1 font-medium">Kategori</label>
              <input
                type="text"
                name="kategori"
                list="daftar-kategori"
                value={editProduct.kategori || ""}
                onChange={handleInputChange}
                className="w-full border border-gray-300 p-2 rounded"
              />
            </div>
            <div>
              <label className="block mb-1 font-medium">URL Gambar</label>
              <input
                type="url"
                name="gambarUrl"
                placeholder="https://..."
                value={editProduct.gambarUrl || ""}
                onChange={handleInputChange}
                className="w-full border border-gray-300 p-2 rounded"
              />
            </div>
            <label className="flex items-center gap-2 font-medium">
              <input
                type="checkbox"
                name="tersedia"
                checked={editProduct.tersedia !== false}
                onChange={handleInputChange}
              />
              Tersedia untuk dipesan
            </label>
            <button
              type="submit"
              className={primaryButton}
            >
              Simpan Perubahan
            </button>
            <button
              type="button"
              onClick={() => setEditProduct(null)}
              className={secondaryButton}
            >
              Batal
            </button>
          </form>
        </div>
      )}
      </div>
    </div>
  );
};

export default LaporanMenu;