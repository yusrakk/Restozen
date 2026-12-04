import { useEffect, useRef, useState } from 'react';
import { pelangganApi } from './api';
import { sinkronkanDenganMenu } from './cartLogic';
import { usePelanggan } from './pelangganContext';

/**
 * Saat halaman keranjang/checkout dibuka, selaraskan keranjang dengan menu terbaru dari server
 * (harga berubah / menu habis). Harga akhir tetap ditentukan backend saat pesanan dibuat.
 */
export function useSinkronKeranjang() {
  const { adaSesi, cart, gantiKeranjang } = usePelanggan();
  const [perubahan, setPerubahan] = useState([]);
  const [selesai, setSelesai] = useState(false);
  const cartRef = useRef(cart);
  cartRef.current = cart;

  useEffect(() => {
    if (!adaSesi || cartRef.current.length === 0) {
      setSelesai(true);
      return undefined;
    }
    let batal = false;
    (async () => {
      try {
        const res = await pelangganApi.get('/pelanggan/menu');
        if (batal) return;
        const hasil = sinkronkanDenganMenu(cartRef.current, res.data);
        gantiKeranjang(hasil.cart);
        setPerubahan(hasil.perubahan);
      } catch {
        // gagal memuat menu: tetap tampilkan keranjang lokal; server akan memvalidasi saat checkout
      } finally {
        if (!batal) setSelesai(true);
      }
    })();
    return () => {
      batal = true;
    };
  }, [adaSesi, gantiKeranjang]);

  return { perubahan, selesai };
}
