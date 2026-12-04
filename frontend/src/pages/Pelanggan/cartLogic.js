// Logika keranjang murni (tanpa React/DOM) agar mudah diuji.
// Harga di sini hanya untuk TAMPILAN — total tagihan sebenarnya selalu dihitung ulang oleh backend.

export const MAKS_QTY = 50; // sama dengan batas validasi backend

const bulatkanQty = (q) => {
  const n = Math.floor(Number(q));
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(MAKS_QTY, n));
};

/** Menambahkan menu ke keranjang (menggabungkan item yang sama, maksimal MAKS_QTY). */
export function tambahItem(cart, menu, qty = 1) {
  if (!menu || menu.tersedia === false) return cart;
  const tambah = bulatkanQty(qty);
  if (tambah <= 0) return cart;
  const ada = cart.find((i) => i.productId === menu.id);
  if (ada) {
    return cart.map((i) =>
      i.productId === menu.id ? { ...i, quantity: Math.min(MAKS_QTY, i.quantity + tambah) } : i,
    );
  }
  return [
    ...cart,
    {
      productId: menu.id,
      nama: menu.nama,
      harga: Number(menu.harga) || 0,
      gambarUrl: menu.gambarUrl ?? null,
      quantity: Math.min(MAKS_QTY, tambah),
    },
  ];
}

/** Mengubah jumlah; jumlah <= 0 menghapus item. */
export function ubahJumlah(cart, productId, quantity) {
  const q = bulatkanQty(quantity);
  if (q <= 0) return hapusItem(cart, productId);
  return cart.map((i) => (i.productId === productId ? { ...i, quantity: q } : i));
}

export function hapusItem(cart, productId) {
  return cart.filter((i) => i.productId !== productId);
}

export const jumlahItem = (cart) => cart.reduce((s, i) => s + i.quantity, 0);

export const totalHarga = (cart) => cart.reduce((s, i) => s + i.harga * i.quantity, 0);

export const jumlahDi = (cart, productId) => cart.find((i) => i.productId === productId)?.quantity ?? 0;

/**
 * Menyelaraskan keranjang dengan menu terbaru dari server:
 *  - harga berubah  -> harga diperbarui + dicatat sebagai perubahan
 *  - menu habis     -> item ditandai `habis` (checkout diblokir sampai dihapus)
 *  - menu dihapus   -> item ditandai `hilang`
 */
export function sinkronkanDenganMenu(cart, daftarMenu) {
  const peta = new Map(daftarMenu.map((m) => [m.id, m]));
  const perubahan = [];
  const baru = cart.map((item) => {
    const menu = peta.get(item.productId);
    if (!menu) {
      perubahan.push({ productId: item.productId, nama: item.nama, jenis: 'HILANG' });
      return { ...item, hilang: true, habis: true };
    }
    let hasil = { ...item, hilang: false, gambarUrl: menu.gambarUrl ?? item.gambarUrl, nama: menu.nama };
    if (Number(menu.harga) !== item.harga) {
      perubahan.push({ productId: item.productId, nama: menu.nama, jenis: 'HARGA', dari: item.harga, ke: Number(menu.harga) });
      hasil = { ...hasil, harga: Number(menu.harga) };
    }
    if (menu.tersedia === false) {
      perubahan.push({ productId: item.productId, nama: menu.nama, jenis: 'HABIS' });
      hasil = { ...hasil, habis: true };
    } else {
      hasil = { ...hasil, habis: false };
    }
    return hasil;
  });
  return { cart: baru, perubahan };
}

export const adaItemTidakTersedia = (cart) => cart.some((i) => i.habis || i.hilang);

/** Bentuk yang dikirim ke API: hanya id & jumlah (harga/total TIDAK dikirim). */
export const keDaftarItem = (cart) => cart.map((i) => ({ productId: i.productId, quantity: i.quantity }));

/** Tanda tangan keranjang (untuk kunci idempotensi yang stabil selama isi keranjang sama). */
export function tandaTanganKeranjang(cart) {
  return [...cart]
    .sort((a, b) => a.productId.localeCompare(b.productId))
    .map((i) => `${i.productId}x${i.quantity}`)
    .join('|');
}

/** Membaca keranjang dari JSON tersimpan dengan aman (data rusak -> keranjang kosong). */
export function bacaKeranjang(json) {
  try {
    const data = JSON.parse(json);
    if (!Array.isArray(data)) return [];
    return data
      .filter((i) => i && typeof i.productId === 'string' && Number.isFinite(i.quantity) && i.quantity > 0)
      .map((i) => ({
        productId: i.productId,
        nama: String(i.nama ?? ''),
        harga: Number(i.harga) || 0,
        gambarUrl: i.gambarUrl ?? null,
        quantity: Math.min(MAKS_QTY, Math.floor(i.quantity)),
      }));
  } catch {
    return [];
  }
}
