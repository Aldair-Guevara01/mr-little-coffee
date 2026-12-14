import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, IsUUID, Length, Max, Min, NotEquals } from 'class-validator';
import { DataSource, EntityManager } from 'typeorm';
import { trim } from './catalog';
import { audit } from './database/audit';
import { InventoryBalance, InventoryMovement, Product } from './database/entities';

export class InventoryMovementDto {
  @ApiProperty({ minimum: -1000000, maximum: 1000000, description: 'Unidades de entrada positivas o salida negativas; cero no está permitido.' }) @IsInt() @Min(-1000000) @Max(1000000) @NotEquals(0) quantity!: number;
  @ApiProperty({ minLength: 5, maxLength: 500 }) @Transform(trim) @IsString() @Length(5,500) reason!: string;
  @ApiProperty({ format: 'uuid', description: 'UUID v4 nuevo por intención; reutilizar al reintentar.' }) @IsUUID('4') idempotencyKey!: string;
}
export class InventorySettingsDto {
  @ApiProperty({ minimum: 0, maximum: 1000000 }) @IsInt() @Min(0) @Max(1000000) reorderLevel!: number;
}
export class InventoryHistoryQuery {
  @ApiPropertyOptional({ default: 1 }) @Type(() => Number) @IsInt() @Min(1) @Max(100000) page = 1;
  @ApiPropertyOptional({ default: 20, maximum: 100 }) @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize = 20;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID('4') productId?: string;
}
@Injectable()
export class InventoryService {
  constructor(@Inject(DataSource) private readonly db: DataSource) {}
  async list() {
    const rows = await this.db.getRepository(Product).createQueryBuilder('product').innerJoinAndSelect('product.category','category')
      .leftJoinAndMapOne('product.balance',InventoryBalance,'balance','balance.productId = product.id').orderBy('product.name','ASC').addOrderBy('product.id','ASC').getMany();
    return rows.map(product => {
      const balance = (product as Product & { balance?: InventoryBalance }).balance;
      return { id:product.id,slug:product.slug,name:product.name,active:product.active,category:product.category,stockOnHand:balance?.stockOnHand ?? 0,reorderLevel:balance?.reorderLevel ?? 0,updatedAt:balance?.updatedAt ?? null };
    });
  }
  private async balance(manager: EntityManager, productId: string) {
    if (!await manager.getRepository(Product).existsBy({id:productId})) throw new NotFoundException('Producto no encontrado.');
    await manager.createQueryBuilder().insert().into(InventoryBalance).values({productId,stockOnHand:0,reorderLevel:0}).orIgnore().execute();
    return manager.getRepository(InventoryBalance).findOneOrFail({where:{productId},lock:{mode:'pessimistic_write'}});
  }
  async configure(actorId: string, productId: string, dto: InventorySettingsDto) {
    return this.db.transaction(async manager => {
      const row = await this.balance(manager,productId);
      const previous = row.reorderLevel;
      row.reorderLevel = dto.reorderLevel; row.updatedAt = new Date();
      await manager.getRepository(InventoryBalance).save(row);
      await audit(manager,actorId,'inventory.configured','product',productId,{previousReorderLevel:previous,reorderLevel:row.reorderLevel});
      return {productId,stockOnHand:row.stockOnHand,reorderLevel:row.reorderLevel,updatedAt:row.updatedAt};
    });
  }
  private view(row: InventoryMovement) {
    return {id:row.id,productId:row.productId,product:{id:row.product.id,name:row.product.name},quantity:row.quantity,balanceAfter:row.balanceAfter,reason:row.reason,createdAt:row.createdAt,actor:{id:row.actor.id,name:row.actor.name}};
  }
  async move(actorId: string, productId: string, dto: InventoryMovementDto) {
    return this.db.transaction(async manager => {
      await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`inventory:${actorId}:${dto.idempotencyKey}`]);
      const repo = manager.getRepository(InventoryMovement);
      const existing = await repo.findOne({where:{actorId,idempotencyKey:dto.idempotencyKey},relations:{product:true,actor:true}});
      if (existing) {
        if (existing.productId !== productId || existing.quantity !== dto.quantity || existing.reason !== dto.reason) throw new ConflictException('La clave de reintento ya se usó con otro movimiento.');
        return this.view(existing);
      }
      const balance = await this.balance(manager,productId);
      const next = balance.stockOnHand + dto.quantity;
      if (next < 0) throw new ConflictException('La salida supera las existencias disponibles. Actualiza el inventario y revisa la cantidad.');
      if (next > 1000000000) throw new ConflictException('El saldo supera el máximo admitido de unidades.');
      balance.stockOnHand = next; balance.updatedAt = new Date();
      await manager.getRepository(InventoryBalance).save(balance);
      const movement = await repo.save(repo.create({productId,actorId,...dto,balanceAfter:next}));
      await audit(manager,actorId,'inventory.moved','product',productId,{movementId:movement.id,quantity:dto.quantity,balanceAfter:next,reason:dto.reason});
      return this.view(await repo.findOneOrFail({where:{id:movement.id},relations:{product:true,actor:true}}));
    });
  }
  async history(query: InventoryHistoryQuery) {
    const [rows,total] = await this.db.getRepository(InventoryMovement).findAndCount({where:query.productId ? {productId:query.productId} : {},relations:{product:true,actor:true},order:{createdAt:'DESC',id:'DESC'},skip:(query.page-1)*query.pageSize,take:query.pageSize});
    return {items:rows.map(row=>this.view(row)),total,page:query.page,pageSize:query.pageSize};
  }
}
