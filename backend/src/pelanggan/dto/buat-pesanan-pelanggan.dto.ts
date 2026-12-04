import { Transform, Type } from 'class-transformer';
import {
    ArrayMaxSize,
    ArrayMinSize,
    IsArray,
    IsInt,
    IsNotEmpty,
    IsOptional,
    IsString,
    Max,
    MaxLength,
    Min,
    MinLength,
    ValidateNested,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class ItemPesananPelangganDto {
    @IsString()
    @IsNotEmpty()
    @MaxLength(100)
    productId: string;

    @IsInt({ message: 'quantity harus bilangan bulat' })
    @Min(1)
    @Max(50)
    quantity: number;
}

/**
 * Sengaja TIDAK ada field harga/total/status/meja-id: semuanya ditentukan backend.
 * Request yang membawa field tak dikenal ditolak (forbidNonWhitelisted).
 */
export class BuatPesananPelangganDto {
    @IsString()
    @IsNotEmpty()
    @MaxLength(100)
    tokenMeja: string;

    @IsArray()
    @ArrayMinSize(1)
    @ArrayMaxSize(30)
    @ValidateNested({ each: true })
    @Type(() => ItemPesananPelangganDto)
    items: ItemPesananPelangganDto[];

    @IsOptional()
    @Transform(trim)
    @IsString()
    @MaxLength(300)
    catatan?: string;

    @IsOptional()
    @Transform(trim)
    @IsString()
    @MaxLength(60)
    namaPelanggan?: string;

    /** Alternatif header `Idempotency-Key`: kunci unik per percobaan checkout (mencegah pesanan ganda). */
    @IsOptional()
    @IsString()
    @MinLength(8)
    @MaxLength(100)
    kunciIdempotensi?: string;
}
