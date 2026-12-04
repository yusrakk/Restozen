import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class UpdateMejaDto {
    @IsOptional()
    @Transform(trim)
    @IsNotEmpty({ message: 'nomor meja tidak boleh kosong' })
    @IsString()
    @MaxLength(20)
    nomor?: string;

    @IsOptional()
    @Transform(trim)
    @IsString()
    @MaxLength(60)
    nama?: string;

    @IsOptional()
    @IsInt()
    @Min(1)
    @Max(100)
    kapasitas?: number;

    @IsOptional()
    @IsBoolean()
    aktif?: boolean;
}
