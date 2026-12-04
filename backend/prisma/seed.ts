import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';

const prisma = new PrismaClient();

const karyawanAwal = [
  { nama: 'Kepala Toko', jabatan: 'KEPALA_TOKO' as const, email: 'owner@restozen.id', password: 'Resto123!' },
  { nama: 'Kasir Utama', jabatan: 'KASIR' as const, email: 'kasir@restozen.id', password: 'Resto123!' },
  { nama: 'Koki Kepala', jabatan: 'KOKI' as const, email: 'koki@restozen.id', password: 'Resto123!' },
  { nama: 'Waiter Utama', jabatan: 'WAITER' as const, email: 'waiter@restozen.id', password: 'Resto123!' },
] as const;

const stokAwal = [
  { namaBahan: 'Beras', jumlah: 120, satuan: 'kg' },
  { namaBahan: 'Ayam', jumlah: 40, satuan: 'kg' },
  { namaBahan: 'Telur', jumlah: 50, satuan: 'butir' },
  { namaBahan: 'Wortel', jumlah: 20, satuan: 'kg' },
  { namaBahan: 'Kol', jumlah: 15, satuan: 'kg' },
  { namaBahan: 'Bawang Merah', jumlah: 8, satuan: 'kg' },
  { namaBahan: 'Bawang Putih', jumlah: 7, satuan: 'kg' },
  { namaBahan: 'Cabai', jumlah: 6, satuan: 'kg' },
  { namaBahan: 'Gula', jumlah: 10, satuan: 'kg' },
  { namaBahan: 'Teh', jumlah: 30, satuan: 'box' },
  { namaBahan: 'Jeruk', jumlah: 20, satuan: 'kg' },
  { namaBahan: 'Susu', jumlah: 20, satuan: 'liter' },
  { namaBahan: 'Kopi', jumlah: 15, satuan: 'kg' },
  { namaBahan: 'Pisang', jumlah: 25, satuan: 'kg' },
  { namaBahan: 'Tepung', jumlah: 18, satuan: 'kg' },
] as const;

const produkAwal = [
  { nama: 'Nasi Goreng Spesial', deskripsi: 'Nasi goreng dengan ayam, telur, dan sayur segar.', harga: 28000, kategori: 'MAKANAN', gambarUrl: 'https://images.unsplash.com/photo-1512058564366-18510be2db19', tersedia: true },
  { nama: 'Ayam Bakar', deskripsi: 'Ayam bakar dengan sambal dan lalapan.', harga: 32000, kategori: 'MAKANAN', gambarUrl: 'https://images.unsplash.com/photo-1604908176997-125f25cc6f3d', tersedia: true },
  { nama: 'Mie Goreng', deskripsi: 'Mi goreng dengan telur dan sayuran.', harga: 26000, kategori: 'MAKANAN', gambarUrl: 'https://images.unsplash.com/photo-1559847844-5315695dadae', tersedia: true },
  { nama: 'Bakso Spesial', deskripsi: 'Bakso sapi dengan mie dan kuah gurih.', harga: 30000, kategori: 'MAKANAN', gambarUrl: 'https://images.unsplash.com/photo-1547592180-85f173990554', tersedia: true },
  { nama: 'Es Teh Manis', deskripsi: 'Minuman teh dingin yang menyegarkan.', harga: 6000, kategori: 'MINUMAN', gambarUrl: 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2e6', tersedia: true },
  { nama: 'Kopi Latte', deskripsi: 'Kopi latte lembut dengan busa susu.', harga: 15000, kategori: 'MINUMAN', gambarUrl: 'https://images.unsplash.com/photo-1497636577773-f1231844b336', tersedia: true },
  { nama: 'Pisang Goreng', deskripsi: 'Pisang goreng renyah dengan taburan gula.', harga: 12000, kategori: 'CAMILAN', gambarUrl: 'https://images.unsplash.com/photo-1631452180519-c014fe946bc7', tersedia: true },
  { nama: 'Jus Jeruk', deskripsi: 'Jus jeruk segar tanpa pemanis tambahan.', harga: 14000, kategori: 'MINUMAN', gambarUrl: 'https://images.unsplash.com/photo-1621506289937-a8e4df240857', tersedia: true },
] as const;

const resepPerProduk: Record<string, Array<{ namaBahan: string; kuantitas: number; satuanPakai: string }>> = {
  'Nasi Goreng Spesial': [
    { namaBahan: 'Beras', kuantitas: 0.25, satuanPakai: 'kg' },
    { namaBahan: 'Ayam', kuantitas: 0.15, satuanPakai: 'kg' },
    { namaBahan: 'Telur', kuantitas: 2, satuanPakai: 'butir' },
    { namaBahan: 'Wortel', kuantitas: 0.08, satuanPakai: 'kg' },
    { namaBahan: 'Kol', kuantitas: 0.08, satuanPakai: 'kg' },
    { namaBahan: 'Bawang Merah', kuantitas: 0.04, satuanPakai: 'kg' },
    { namaBahan: 'Cabai', kuantitas: 0.02, satuanPakai: 'kg' },
  ],
  'Ayam Bakar': [
    { namaBahan: 'Ayam', kuantitas: 0.35, satuanPakai: 'kg' },
    { namaBahan: 'Cabai', kuantitas: 0.03, satuanPakai: 'kg' },
    { namaBahan: 'Bawang Merah', kuantitas: 0.05, satuanPakai: 'kg' },
    { namaBahan: 'Bawang Putih', kuantitas: 0.03, satuanPakai: 'kg' },
  ],
  'Mie Goreng': [
    { namaBahan: 'Tepung', kuantitas: 0.2, satuanPakai: 'kg' },
    { namaBahan: 'Telur', kuantitas: 2, satuanPakai: 'butir' },
    { namaBahan: 'Wortel', kuantitas: 0.1, satuanPakai: 'kg' },
    { namaBahan: 'Kol', kuantitas: 0.1, satuanPakai: 'kg' },
    { namaBahan: 'Bawang Merah', kuantitas: 0.04, satuanPakai: 'kg' },
  ],
  'Bakso Spesial': [
    { namaBahan: 'Ayam', kuantitas: 0.18, satuanPakai: 'kg' },
    { namaBahan: 'Tepung', kuantitas: 0.18, satuanPakai: 'kg' },
    { namaBahan: 'Bawang Putih', kuantitas: 0.03, satuanPakai: 'kg' },
    { namaBahan: 'Cabai', kuantitas: 0.02, satuanPakai: 'kg' },
  ],
  'Es Teh Manis': [
    { namaBahan: 'Teh', kuantitas: 0.1, satuanPakai: 'box' },
    { namaBahan: 'Gula', kuantitas: 0.05, satuanPakai: 'kg' },
  ],
  'Kopi Latte': [
    { namaBahan: 'Kopi', kuantitas: 0.08, satuanPakai: 'kg' },
    { namaBahan: 'Susu', kuantitas: 0.15, satuanPakai: 'liter' },
    { namaBahan: 'Gula', kuantitas: 0.02, satuanPakai: 'kg' },
  ],
  'Pisang Goreng': [
    { namaBahan: 'Pisang', kuantitas: 0.2, satuanPakai: 'kg' },
    { namaBahan: 'Tepung', kuantitas: 0.12, satuanPakai: 'kg' },
    { namaBahan: 'Telur', kuantitas: 1, satuanPakai: 'butir' },
  ],
  'Jus Jeruk': [
    { namaBahan: 'Jeruk', kuantitas: 0.25, satuanPakai: 'kg' },
    { namaBahan: 'Gula', kuantitas: 0.02, satuanPakai: 'kg' },
  ],
};

const mejaAwal = [
  { nomor: '1', nama: 'Area Depan', kapasitas: 2, aktif: true },
  { nomor: '2', nama: 'Area Tengah', kapasitas: 4, aktif: true },
  { nomor: '3', nama: 'Area Samping', kapasitas: 4, aktif: true },
  { nomor: '4', nama: 'VIP A', kapasitas: 6, aktif: true },
  { nomor: '5', nama: 'VIP B', kapasitas: 6, aktif: true },
] as const;

async function seedKaryawan() {
  for (const karyawan of karyawanAwal) {
    const passwordHash = await bcrypt.hash(karyawan.password, 10);
    await prisma.karyawan.upsert({
      where: { email: karyawan.email },
      update: {
        nama: karyawan.nama,
        jabatan: karyawan.jabatan,
        password: passwordHash,
        aktif: true,
      },
      create: {
        nama: karyawan.nama,
        jabatan: karyawan.jabatan,
        email: karyawan.email,
        password: passwordHash,
        aktif: true,
      },
    });
  }
}

async function seedBahan() {
  for (const bahan of stokAwal) {
    await prisma.stokBahan.upsert({
      where: { namaBahan: bahan.namaBahan },
      update: {
        jumlah: bahan.jumlah,
        satuan: bahan.satuan,
      },
      create: {
        namaBahan: bahan.namaBahan,
        jumlah: bahan.jumlah,
        satuan: bahan.satuan,
      },
    });
  }
}

async function seedProduk() {
  const daftarProduk = [...produkAwal] as Array<{
    nama: string;
    deskripsi: string | null;
    harga: number;
    kategori: string | null;
    gambarUrl: string | null;
    tersedia: boolean;
  }>;

  for (const item of daftarProduk) {
    const existing = await prisma.produk.findFirst({ where: { nama: item.nama } });
    if (existing) {
      await prisma.produk.update({
        where: { id: existing.id },
        data: {
          deskripsi: item.deskripsi,
          harga: item.harga,
          kategori: item.kategori,
          gambarUrl: item.gambarUrl,
          tersedia: item.tersedia,
        },
      });
    } else {
      await prisma.produk.create({
        data: {
          nama: item.nama,
          deskripsi: item.deskripsi,
          harga: item.harga,
          kategori: item.kategori,
          gambarUrl: item.gambarUrl,
          tersedia: item.tersedia,
        },
      });
    }
  }
}

async function seedResep() {
  for (const [namaProduk, resep] of Object.entries(resepPerProduk)) {
    const produk = await prisma.produk.findFirst({ where: { nama: namaProduk } });
    if (!produk) continue;

    for (const item of resep) {
      const bahan = await prisma.stokBahan.findUnique({ where: { namaBahan: item.namaBahan } });
      if (!bahan) continue;

      await prisma.resep.upsert({
        where: {
          idProduk_idBahan: {
            idProduk: produk.id,
            idBahan: bahan.id,
          },
        },
        update: {
          kuantitas: item.kuantitas,
          satuanPakai: item.satuanPakai,
        },
        create: {
          idProduk: produk.id,
          idBahan: bahan.id,
          kuantitas: item.kuantitas,
          satuanPakai: item.satuanPakai,
        },
      });
    }
  }
}

async function seedMeja() {
  for (const meja of mejaAwal) {
    const existing = await prisma.meja.findUnique({ where: { nomor: meja.nomor } });

    if (existing) {
      await prisma.meja.update({
        where: { id: existing.id },
        data: {
          nama: meja.nama,
          kapasitas: meja.kapasitas,
          aktif: meja.aktif,
        },
      });
      continue;
    }

    await prisma.meja.create({
      data: {
        nomor: meja.nomor,
        nama: meja.nama,
        kapasitas: meja.kapasitas,
        aktif: meja.aktif,
        qrToken: randomBytes(16).toString('base64url'),
      },
    });
  }
}

async function main() {
  await seedKaryawan();
  await seedBahan();
  await seedProduk();
  await seedResep();
  await seedMeja();

  console.log('Seed data berhasil dibuat.');
}

main()
  .catch((error) => {
    console.error('Seed gagal:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
