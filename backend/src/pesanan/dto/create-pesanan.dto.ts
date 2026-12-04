import { IsNotEmpty, IsNumber, IsOptional, IsString, ArrayMinSize, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { CreateOrderItemDto } from './create-order-item.dto';

export class CreatePesananDto {
  @IsNotEmpty()
  @IsNumber()
  waiterId: number;

  @IsOptional()
  @IsNumber()
  kokiId?: number;

  // Opsional: menghubungkan pesanan Waiter dengan sebuah meja
  @IsOptional()
  @IsString()
  mejaId?: string;

  @IsNotEmpty()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemDto)
  items: CreateOrderItemDto[];
}