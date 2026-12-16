import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DateTime } from 'luxon';
import { DataSource, EntityManager, QueryFailedError } from 'typeorm';
import { AppConfig, CONFIG } from './config';
import { AdminCategoryDto, AdminContactDto, AdminEventDto, AdminProductDto, AdminReportQuery } from './admin-dto';
import { audit } from './database/audit';
import { Category, CoffeeEvent, ContactMessage, Product } from './database/entities';
import { requirePublicImage } from './assets';

@Injectable()
export class AdminOperations {
  constructor(@Inject(DataSource) private readonly db: DataSource, @Inject(CONFIG) private readonly config: AppConfig) {}
  private async transaction<T>(operation: (manager: EntityManager) => Promise<T>): Promise<T> {
    try { return await this.db.transaction(operation); }
    catch (error) {
      if (error instanceof QueryFailedError && (error.driverError as { code?: string }).code === '23505') throw new ConflictException('Ya existe un registro con ese identificador. Cambia el slug.');
      throw error;
    }
  }
  async category(actorId: string, dto: AdminCategoryDto, id?: string) {
    return this.transaction(async manager => {
      const repo = manager.getRepository(Category);
      const row = id ? await repo.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } }) : repo.create();
      if (!row) throw new NotFoundException('Categoría no encontrada.');
      const result = await repo.save(Object.assign(row, dto));
      await audit(manager, actorId, id ? 'category.updated' : 'category.created', 'category', result.id, { name: result.name });
      return result;
    });
  }
  async removeCategory(actorId: string, id: string) {
    return this.transaction(async manager => {
      const repo = manager.getRepository(Category);
      const row = await repo.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!row) throw new NotFoundException('Categoría no encontrada.');
      if (await manager.getRepository(Product).existsBy({ categoryId: id })) throw new ConflictException('La categoría contiene productos. Reasígnalos antes de eliminarla.');
      await repo.delete(id);
      await audit(manager, actorId, 'category.removed', 'category', id, { name: row.name });
      return { message: 'Categoría eliminada.' };
    });
  }
  async product(actorId: string, dto: AdminProductDto, id?: string) {
    await requirePublicImage(dto.image,this.db);
    return this.transaction(async manager => {
      // Category removal takes this same lock, protecting validation against concurrent deletion.
      if (!await manager.getRepository(Category).findOne({ where: { id: dto.categoryId }, lock: { mode: 'pessimistic_read' } })) throw new NotFoundException('Categoría no encontrada.');
      const repo = manager.getRepository(Product);
      const row = id ? await repo.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } }) : repo.create();
      if (!row) throw new NotFoundException('Producto no encontrado.');
      const fields = Object.keys(dto).filter(key => row[key as keyof Product] !== dto[key as keyof AdminProductDto]);
      const result = await repo.save(Object.assign(row, dto));
      await audit(manager, actorId, id ? 'product.updated' : 'product.created', 'product', result.id, { name: result.name, fields });
      return { id: result.id };
    });
  }
  async event(actorId: string, dto: AdminEventDto, id?: string) {
    await requirePublicImage(dto.image,this.db);
    return this.transaction(async manager => {
      const repo = manager.getRepository(CoffeeEvent);
      const row = id ? await repo.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } }) : repo.create({ seedKey: null });
      if (!row) throw new NotFoundException('Evento no encontrado.');
      const result = await repo.save(Object.assign(row, dto, { startsAt: new Date(dto.startsAt) }));
      await audit(manager, actorId, id ? 'event.updated' : 'event.created', 'event', result.id, { title: result.title, published: result.published });
      return { id: result.id };
    });
  }
  async contact(actorId: string, id: string, dto: AdminContactDto) {
    return this.transaction(async manager => {
      const repo = manager.getRepository(ContactMessage);
      const row = await repo.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!row) throw new NotFoundException('Mensaje no encontrado.');
      const previousStatus = row.status;
      const result = await repo.save(Object.assign(row, dto, { updatedAt: new Date() }));
      await audit(manager, actorId, 'contact.updated', 'contact', id, { previousStatus, status: dto.status });
      return { id: result.id, status: result.status, internalNote: result.internalNote, updatedAt: result.updatedAt };
    });
  }
  async report(query: AdminReportQuery) {
    const timezone = this.config.booking.timezone;
    const from = DateTime.fromISO(query.from, { zone: timezone }).startOf('day');
    const to = DateTime.fromISO(query.to, { zone: timezone }).startOf('day');
    if (!from.isValid || !to.isValid || from.toISODate() !== query.from || to.toISODate() !== query.to || to < from || to.diff(from, 'days').days > 365) throw new BadRequestException('Selecciona fechas válidas y ordenadas, con un máximo de 366 días.');
    const parameters = [from.toJSDate(), to.plus({ days: 1 }).toJSDate()];
    return this.db.transaction('REPEATABLE READ', async manager => {
      const [reservations] = await manager.query(`SELECT count(*)::int AS total, count(*) FILTER (WHERE status='confirmed')::int AS confirmed,
        count(*) FILTER (WHERE status='cancelled')::int AS cancelled, coalesce(sum(people) FILTER (WHERE status='confirmed'),0)::int AS "confirmedPeople"
        FROM reservations WHERE starts_at >= $1 AND starts_at < $2`, parameters);
      const [created] = await manager.query('SELECT count(*)::int AS total FROM reservations WHERE created_at >= $1 AND created_at < $2', parameters);
      const daily: { date: string; confirmed: number; cancelled: number; confirmedPeople: number }[] = await manager.query(`SELECT to_char(starts_at AT TIME ZONE $3, 'YYYY-MM-DD') AS date,
        count(*) FILTER (WHERE status='confirmed')::int AS confirmed, count(*) FILTER (WHERE status='cancelled')::int AS cancelled,
        coalesce(sum(people) FILTER (WHERE status='confirmed'),0)::int AS "confirmedPeople"
        FROM reservations WHERE starts_at >= $1 AND starts_at < $2 GROUP BY 1 ORDER BY 1`, [...parameters, timezone]);
      const [contacts] = await manager.query(`SELECT count(*)::int AS total, count(*) FILTER (WHERE status='new')::int AS new,
        count(*) FILTER (WHERE status='in_progress')::int AS "inProgress", count(*) FILTER (WHERE status='resolved')::int AS resolved
        FROM contact_messages WHERE created_at >= $1 AND created_at < $2`, parameters);
      const [customers] = await manager.query("SELECT count(*)::int AS registered FROM users WHERE role='customer' AND created_at >= $1 AND created_at < $2", parameters);
      const [events] = await manager.query('SELECT count(*)::int AS total, count(*) FILTER (WHERE published)::int AS published FROM events WHERE starts_at >= $1 AND starts_at < $2', parameters);
      const [catalog] = await manager.query('SELECT count(*)::int AS total, count(*) FILTER (WHERE active)::int AS active FROM products');
      const indexed = new Map(daily.map(row => [row.date, row]));
      const days = [];
      for (let day = from; day <= to; day = day.plus({ days: 1 })) days.push(indexed.get(day.toISODate()!) ?? { date: day.toISODate()!, confirmed: 0, cancelled: 0, confirmedPeople: 0 });
      return { from: query.from, to: query.to, timezone, generatedAt: new Date(), reservations: { ...reservations, created: created.total }, contacts, customers, events, catalog, days };
    });
  }
}
