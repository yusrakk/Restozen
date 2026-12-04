-- Migrasi ADITIF (tanpa DROP/TRUNCATE/DELETE): data lama tetap utuh.
--  * Menambah enum SumberPesanan & StatusTransaksi
--  * Menambah tabel meja, pelanggan, transaksi_midtrans
--  * Menambah kolom pada produk (gambarUrl, kategori, tersedia) dan pesanan
--  * Melonggarkan pesanan.waiterId menjadi NULLABLE (pesanan mandiri pelanggan tidak punya waiter)

-- CreateEnum
CREATE TYPE "SumberPesanan" AS ENUM ('WAITER', 'QR_PELANGGAN');

-- CreateEnum
CREATE TYPE "StatusTransaksi" AS ENUM ('MENUNGGU', 'BERHASIL', 'GAGAL', 'KEDALUWARSA', 'DIBATALKAN', 'DIKEMBALIKAN');

-- AlterTable
ALTER TABLE "produk" ADD COLUMN     "gambarUrl" TEXT,
ADD COLUMN     "kategori" TEXT,
ADD COLUMN     "tersedia" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "pesanan" ADD COLUMN     "catatan" TEXT,
ADD COLUMN     "kunciIdempotensi" TEXT,
ADD COLUMN     "mejaId" TEXT,
ADD COLUMN     "mejaNomor" TEXT,
ADD COLUMN     "pelangganId" TEXT,
ADD COLUMN     "sumber" "SumberPesanan" NOT NULL DEFAULT 'WAITER',
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ALTER COLUMN "waiterId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "meja" (
    "id" TEXT NOT NULL,
    "nomor" TEXT NOT NULL,
    "nama" TEXT,
    "kapasitas" INTEGER NOT NULL DEFAULT 4,
    "aktif" BOOLEAN NOT NULL DEFAULT true,
    "qrToken" TEXT NOT NULL,
    "qrDiregenerasiPada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "meja_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pelanggan" (
    "id" TEXT NOT NULL,
    "nama" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pelanggan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transaksi_midtrans" (
    "id" TEXT NOT NULL,
    "pesananId" TEXT NOT NULL,
    "midtransOrderId" TEXT NOT NULL,
    "snapToken" TEXT,
    "redirectUrl" TEXT,
    "grossAmount" INTEGER NOT NULL,
    "status" "StatusTransaksi" NOT NULL DEFAULT 'MENUNGGU',
    "midtransTransactionId" TEXT,
    "paymentType" TEXT,
    "fraudStatus" TEXT,
    "statusMidtrans" TEXT,
    "waktuTransaksi" TIMESTAMP(3),
    "waktuSettlement" TIMESTAMP(3),
    "catatan" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "transaksi_midtrans_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "meja_nomor_key" ON "meja"("nomor");

-- CreateIndex
CREATE UNIQUE INDEX "meja_qrToken_key" ON "meja"("qrToken");

-- CreateIndex
CREATE UNIQUE INDEX "transaksi_midtrans_midtransOrderId_key" ON "transaksi_midtrans"("midtransOrderId");

-- CreateIndex
CREATE INDEX "transaksi_midtrans_pesananId_createdAt_idx" ON "transaksi_midtrans"("pesananId", "createdAt");

-- CreateIndex
CREATE INDEX "transaksi_midtrans_status_createdAt_idx" ON "transaksi_midtrans"("status", "createdAt");

-- CreateIndex
CREATE INDEX "pesanan_pelangganId_createdAt_idx" ON "pesanan"("pelangganId", "createdAt");

-- CreateIndex
CREATE INDEX "pesanan_mejaId_status_idx" ON "pesanan"("mejaId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "pesanan_pelangganId_kunciIdempotensi_key" ON "pesanan"("pelangganId", "kunciIdempotensi");

-- AddForeignKey
ALTER TABLE "pesanan" ADD CONSTRAINT "pesanan_mejaId_fkey" FOREIGN KEY ("mejaId") REFERENCES "meja"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pesanan" ADD CONSTRAINT "pesanan_pelangganId_fkey" FOREIGN KEY ("pelangganId") REFERENCES "pelanggan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaksi_midtrans" ADD CONSTRAINT "transaksi_midtrans_pesananId_fkey" FOREIGN KEY ("pesananId") REFERENCES "pesanan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
