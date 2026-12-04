import { hitungStatusPembayaran } from '../pembayaran/status-pembayaran';

/** Bentuk menu untuk pelanggan (tanpa data internal). */
export function serialisasiMenu(p: any) {
    return {
        id: p.id,
        nama: p.nama,
        deskripsi: p.deskripsi ?? null,
        harga: p.harga,
        gambarUrl: p.gambarUrl ?? null,
        kategori: p.kategori ?? null,
        tersedia: p.tersedia !== false,
    };
}

/**
 * Bentuk pesanan untuk pelanggan. Sengaja tidak menyertakan data staf (waiter/koki),
 * password, ataupun data pelanggan lain.
 */
export function serialisasiPesananPelanggan(p: any) {
    const statusPembayaran = hitungStatusPembayaran(p);
    const bayar = p.Pembayaran?.[0];
    const transaksiTerbaru = [...(p.TransaksiMidtrans ?? [])].sort(
        (a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )[0];

    return {
        id: p.id,
        kode: String(p.id).slice(0, 8).toUpperCase(),
        status: p.status,
        sumber: p.sumber,
        mejaNomor: p.mejaNomor ?? null,
        totalHarga: p.totalHarga,
        catatan: p.catatan ?? null,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
        items: (p.OrderItem ?? []).map((i: any) => ({
            productId: i.productId,
            nama: i.product?.nama ?? null,
            gambarUrl: i.product?.gambarUrl ?? null,
            quantity: i.quantity,
            hargaSatuan: i.hargaSatuan,
            subtotal: i.quantity * i.hargaSatuan,
        })),
        pembayaran: {
            status: statusPembayaran,
            metode: bayar?.metode ?? null,
            dibayarPada: bayar?.createdAt ?? null,
            transaksiTerakhir: transaksiTerbaru
                ? {
                      status: transaksiTerbaru.status,
                      paymentType: transaksiTerbaru.paymentType ?? null,
                      grossAmount: transaksiTerbaru.grossAmount,
                  }
                : null,
        },
        bisaBayarOnline: statusPembayaran !== 'LUNAS' && statusPembayaran !== 'DIKEMBALIKAN',
    };
}
