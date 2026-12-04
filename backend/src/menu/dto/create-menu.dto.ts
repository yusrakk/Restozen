import { IsNotEmpty, IsString, IsNumber, IsOptional, IsBoolean, IsUrl, MaxLength, Min } from 'class-validator';

export class CreateMenuDto {
    @IsNotEmpty()
    @IsString()
    nama: string;

    @IsOptional()
    @IsString()
    deskripsi?: string;

    @IsNotEmpty()
    @IsNumber()
    @Min(0)
    harga: number;

    // URL gambar menu (opsional). Dipakai pada menu digital pelanggan.
    @IsOptional()
    @IsUrl({ require_protocol: true, require_tld: false, protocols: ['http', 'https'] }, { message: 'gambarUrl harus berupa URL http(s) yang valid' })
    @MaxLength(500)
    gambarUrl?: string;

    // Kategori menu, mis. MAKANAN / MINUMAN (opsional)
    @IsOptional()
    @IsString()
    @MaxLength(50)
    kategori?: string;

    // Ketersediaan menu; menu yang tidak tersedia tidak dapat dipesan pelanggan
    @IsOptional()
    @IsBoolean()
    tersedia?: boolean;
}
