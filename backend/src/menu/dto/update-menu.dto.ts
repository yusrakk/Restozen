import { IsOptional, IsString, IsNumber, IsBoolean, IsUrl, MaxLength, Min } from 'class-validator';

export class UpdateMenuDto {
    @IsOptional()
    @IsString()
    nama?: string;

    @IsOptional()
    @IsString()
    deskripsi?: string;

    @IsOptional()
    @IsNumber()
    @Min(0)
    harga?: number;

    // Kirim null / string kosong tidak didukung; kirim URL baru untuk mengganti gambar
    @IsOptional()
    @IsUrl({ require_protocol: true, require_tld: false, protocols: ['http', 'https'] }, { message: 'gambarUrl harus berupa URL http(s) yang valid' })
    @MaxLength(500)
    gambarUrl?: string;

    @IsOptional()
    @IsString()
    @MaxLength(50)
    kategori?: string;

    @IsOptional()
    @IsBoolean()
    tersedia?: boolean;
}
