import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateMejaDto {
    @Transform(trim)
    @IsNotEmpty({ message: 'nomor meja wajib diisi' })
    @IsString()
    @MaxLength(20)
    nomor: string;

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
