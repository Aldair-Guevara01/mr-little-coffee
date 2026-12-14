import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsISO8601, IsString, IsUUID, Length, Matches, Max, MaxLength, Min, NotEquals, ValidateIf } from 'class-validator';
import { trim } from './catalog';

export const productImageKeys = ['latte','croissant','cold','cake','espresso','cappuccino','flat','mocha','affogato','almond','bread','chocolate'];
// Existing illustrations or local /images assets work with the ecommerce's existing renderer.
const productImage = /^(?:latte|croissant|cold|cake|espresso|cappuccino|flat|mocha|affogato|almond|bread|chocolate|\/images\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.(?:png|jpg|jpeg|webp|svg))$/;
const localImage = /^\/images\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.(?:png|jpg|jpeg|webp|svg)$/;

export class AdminCategoryDto {
  @ApiProperty() @Transform(trim) @IsString() @Length(1,100) name!: string;
  @ApiProperty() @Transform(trim) @IsString() @MaxLength(80) @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/) @NotEquals('novedades', { message: 'novedades es un filtro reservado del ecommerce.' }) slug!: string;
}
export class AdminProductDto {
  @ApiProperty() @Transform(trim) @IsString() @Length(1,150) name!: string;
  @ApiProperty() @Transform(trim) @IsString() @MaxLength(120) @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/) slug!: string;
  @ApiProperty() @Transform(trim) @IsString() @Length(1,3000) description!: string;
  @ApiProperty() @Transform(trim) @IsString() @MaxLength(300) @Matches(productImage, { message: 'Selecciona una ilustración existente o una ruta local /images/ válida.' }) image!: string;
  @ApiProperty() @IsUUID('4') categoryId!: string;
  @ApiProperty({ nullable: true }) @ValidateIf((_object, value) => value !== null) @Transform(trim) @IsString() @Length(1,80) label!: string | null;
  @ApiProperty() @IsBoolean() featured!: boolean;
  @ApiProperty() @IsBoolean() active!: boolean;
  @ApiProperty({ nullable: true }) @ValidateIf((_object, value) => value !== null) @IsInt() @Min(0) @Max(2147483647) priceCents!: number | null;
  @ApiProperty() @IsInt() @Min(0) @Max(1000000) displayOrder!: number;
}
export class AdminEventDto {
  @ApiProperty() @Transform(trim) @IsString() @Length(1,150) title!: string;
  @ApiProperty() @Transform(trim) @IsString() @Length(1,3000) description!: string;
  @ApiProperty() @IsISO8601({ strict: true }) @Matches(/(?:Z|[+-]\d{2}:\d{2})$/) startsAt!: string;
  @ApiProperty({ nullable: true }) @ValidateIf((_object, value) => value !== null) @IsString() @MaxLength(300) @Matches(localImage) image!: string | null;
  @ApiProperty() @IsBoolean() published!: boolean;
}
export class AdminContactDto {
  @ApiProperty({ enum: ['new','in_progress','resolved'] }) @IsIn(['new','in_progress','resolved']) status!: 'new' | 'in_progress' | 'resolved';
  @ApiProperty() @Transform(trim) @IsString() @MaxLength(2000) internalNote!: string;
}
export class AdminCancellationDto {
  @ApiProperty() @Transform(trim) @IsString() @Length(5,500) reason!: string;
}
export class AdminReportQuery {
  @ApiProperty({ example: '2026-12-01' }) @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) from!: string;
  @ApiProperty({ example: '2026-12-31' }) @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) to!: string;
}
