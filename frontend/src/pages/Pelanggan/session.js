// Penyimpanan sesi pelanggan di browser (tamu tanpa login). Semua akses dibungkus try/catch
// karena localStorage dapat tidak tersedia (mis. mode privat tertentu).

const KUNCI_TOKEN = 'rz_pelanggan_token';
const KUNCI_PELANGGAN = 'rz_pelanggan';
const KUNCI_MEJA = 'rz_meja';
const awalanKeranjang = 'rz_keranjang_';
const awalanIdem = 'rz_idem_';

const baca = (kunci) => {
  try {
    return localStorage.getItem(kunci);
  } catch {
    return null;
  }
};
const tulis = (kunci, nilai) => {
  try {
    localStorage.setItem(kunci, nilai);
  } catch {
    /* abaikan */
  }
};
const hapus = (kunci) => {
  try {
    localStorage.removeItem(kunci);
  } catch {
    /* abaikan */
  }
};
const bacaJson = (kunci) => {
  try {
    const v = baca(kunci);
    return v ? JSON.parse(v) : null;
  } catch {
    return null;
  }
};

export const ambilToken = () => baca(KUNCI_TOKEN);

export function simpanSesi({ token, pelanggan, meja, tokenMeja }) {
  tulis(KUNCI_TOKEN, token);
  tulis(KUNCI_PELANGGAN, JSON.stringify(pelanggan));
  tulis(KUNCI_MEJA, JSON.stringify({ ...meja, token: tokenMeja }));
}

export function bacaSesi() {
  const token = ambilToken();
  if (!token) return null;
  return { token, pelanggan: bacaJson(KUNCI_PELANGGAN), meja: bacaJson(KUNCI_MEJA) };
}

export function hapusSesi() {
  hapus(KUNCI_TOKEN);
  hapus(KUNCI_PELANGGAN);
  hapus(KUNCI_MEJA);
}

export const bacaKeranjangTersimpan = (tokenMeja) => baca(awalanKeranjang + tokenMeja);
export const simpanKeranjangTersimpan = (tokenMeja, json) => tulis(awalanKeranjang + tokenMeja, json);
export const hapusKeranjangTersimpan = (tokenMeja) => hapus(awalanKeranjang + tokenMeja);

/**
 * Kunci idempotensi per isi keranjang: selama isi keranjang sama (mis. klik dua kali atau muat ulang halaman
 * saat request berjalan) kunci yang sama dipakai -> backend tidak membuat pesanan ganda.
 */
export function kunciIdempotensiUntuk(tandaTangan) {
  const k = awalanIdem + tandaTangan;
  try {
    const ada = sessionStorage.getItem(k);
    if (ada) return ada;
    const baru = (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`).toString();
    sessionStorage.setItem(k, baru);
    return baru;
  } catch {
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
}

export function hapusKunciIdempotensi(tandaTangan) {
  try {
    sessionStorage.removeItem(awalanIdem + tandaTangan);
  } catch {
    /* abaikan */
  }
}
