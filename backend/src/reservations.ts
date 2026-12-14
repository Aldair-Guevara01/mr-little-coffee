import { BadRequestException, Body, ConflictException, Controller, Get, Headers, HttpCode, Inject, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiHeader, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsISO8601, IsString, Matches, Max, Min, isUUID } from 'class-validator';
import { DateTime } from 'luxon';
import { DataSource } from 'typeorm';
import { AuthRequest, authenticated, SessionGuard } from './auth';
import { AppConfig, CONFIG } from './config';
import { Reservation, ReservationSlot } from './database/entities';
import { Limit } from './security';
import { audit } from './database/audit';
import { BookingRules, BookingSettings, BookingSettingsService, dateLimits, lockBooking } from './booking-settings';
export { BookingRules } from './booking-settings';

export class AvailabilityQuery {
  @ApiProperty({ example: '2026-11-10' }) @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) date!: string;
  @ApiProperty({ default: 2, minimum: 1 }) @Type(() => Number) @IsInt() @Min(1) @Max(1000) people = 2;
}
export class CalendarQuery {
  @ApiProperty({ default: 2, minimum: 1 }) @Type(() => Number) @IsInt() @Min(1) @Max(1000) people = 2;
}
export class ReservationDto {
  @ApiProperty({ example: '2026-11-10T15:00:00.000Z' }) @IsISO8601({ strict: true }) @Matches(/(?:Z|[+-]\d{2}:\d{2})$/) startsAt!: string;
  @ApiProperty({ minimum: 1, maximum: 6 }) @IsInt() @Min(1) @Max(1000) people!: number;
}
export function reservationView({ id, startsAt, people, status, createdAt }: Reservation) { return { id, startsAt, people, status, createdAt }; }
@Injectable()
export class ReservationsService {
  constructor(@Inject(DataSource) private readonly db: DataSource, @Inject(CONFIG) readonly config: AppConfig, readonly settings: BookingSettingsService) {}
  private daySlots(settings: BookingSettings, day: DateTime, people: number, indexed: Map<number, ReservationSlot>, now: DateTime) {
    const rules = new BookingRules(settings);
    return rules.starts(day).map(date => {
      const saved = indexed.get(date.toMillis());
      const remaining = saved ? Math.max(0, saved.capacity - saved.booked) : settings.capacity;
      return { startsAt: date.toJSDate().toISOString(), time: date.toFormat('HH:mm'), available: rules.withinWindow(date, now) && remaining >= people, remaining };
    });
  }
  async availability(query: AvailabilityQuery) {
    const settings = await this.settings.read(), rules = new BookingRules(settings);
    rules.people(query.people);
    const now = DateTime.now().setZone(settings.timezone);
    const day = rules.day(query.date, now);
    const existing = await this.db.getRepository(ReservationSlot).createQueryBuilder('slot').where('slot.startsAt >= :start AND slot.startsAt < :end', { start: day.toJSDate(), end: day.plus({ days: 1 }).toJSDate() }).getMany();
    const indexed = new Map(existing.map(slot => [slot.startsAt.getTime(), slot]));
    const slots = this.daySlots(settings, day, query.people, indexed, now);
    const open = rules.periods(day).length > 0;
    return { date: query.date, timezone: settings.timezone, slots, open, revision: settings.revision, serverNow: now.toUTC().toISO(), message: !open ? 'Este día no recibimos reservas. Selecciona otro día disponible.' : !slots.some(slot => slot.available) ? 'No quedan horarios disponibles para este grupo en la fecha seleccionada.' : null };
  }
  async calendar(query: CalendarQuery) {
    const settings = await this.settings.read(), rules = new BookingRules(settings);
    rules.people(query.people);
    const now = DateTime.now().setZone(settings.timezone), { minDate, maxDate } = dateLimits(settings, now);
    const first = DateTime.fromISO(minDate, { zone: settings.timezone });
    const last = DateTime.fromISO(maxDate, { zone: settings.timezone });
    // One range query for the whole calendar, rather than a request per day.
    const existing = await this.db.getRepository(ReservationSlot).createQueryBuilder('slot').where('slot.startsAt >= :start AND slot.startsAt < :end', { start: first.toJSDate(), end: last.plus({ days: 1 }).toJSDate() }).getMany();
    const indexed = new Map(existing.map(slot => [slot.startsAt.getTime(), slot]));
    const days = [];
    for (let day = first; day <= last; day = day.plus({ days: 1 })) {
      const slots = this.daySlots(settings, day, query.people, indexed, now);
      const availableSlots = slots.filter(slot => slot.available).length;
      days.push({ date: day.toISODate()!, open: rules.periods(day).length > 0, available: availableSlots > 0, availableSlots });
    }
    return { timezone: settings.timezone, minDate, maxDate, serverNow: now.toUTC().toISO(), days, revision: settings.revision };
  }
  async create(userId: string, dto: ReservationDto, key: string | undefined) {
    if (!key || !isUUID(key, '4')) throw new BadRequestException('Envía Idempotency-Key con un UUID v4.');
    return this.db.transaction(async manager => {
      await lockBooking(manager, true);
      const settings = await this.settings.read(manager), rules = new BookingRules(settings);
      const date = rules.parse(dto.startsAt);
      // Serializes reuse of the same user/key, including requests for different slots.
      await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`${userId}:${key}`]);
      const repo = manager.getRepository(Reservation);
      const existing = await repo.findOneBy({ userId, idempotencyKey: key });
      if (existing) {
        if (existing.startsAt.getTime() !== date.toMillis() || existing.people !== dto.people) throw new ConflictException('La clave de idempotencia ya se usó con otros datos.');
        return reservationView(existing);
      }
      rules.validate(date, dto.people);
      await manager.query('INSERT INTO reservation_slots(starts_at, capacity, booked) VALUES ($1, $2, 0) ON CONFLICT (starts_at) DO NOTHING', [date.toJSDate(), settings.capacity]);
      const slot = await manager.getRepository(ReservationSlot).findOneOrFail({ where: { startsAt: date.toJSDate() }, lock: { mode: 'pessimistic_write' } });
      if (await repo.existsBy({ userId, startsAt: date.toJSDate(), status: 'confirmed' })) throw new ConflictException('Ya tienes una reserva confirmada en esta franja.');
      if (slot.booked + dto.people > slot.capacity) throw new ConflictException('No hay cupo suficiente. Elige otra franja.');
      slot.booked += dto.people;
      await manager.getRepository(ReservationSlot).save(slot);
      const reservation = await repo.save(repo.create({ userId, startsAt: date.toJSDate(), people: dto.people, status: 'confirmed', idempotencyKey: key, cancelledAt: null }));
      return reservationView(reservation);
    });
  }
  async list(userId: string) {
    return (await this.db.getRepository(Reservation).find({ where: { userId }, order: { startsAt: 'DESC', id: 'ASC' } })).map(reservationView);
  }
  async detail(userId: string, id: string) {
    const row = await this.db.getRepository(Reservation).findOneBy({ userId, id });
    if (!row) throw new NotFoundException('Reserva no encontrada.');
    return reservationView(row);
  }
  async cancel(userId: string, id: string, administrator?: { id: string; reason: string }) {
    return this.db.transaction(async manager => {
      await lockBooking(manager, true);
      const repo = manager.getRepository(Reservation);
      const initial = await repo.findOneBy({ userId, id });
      if (!initial) throw new NotFoundException('Reserva no encontrada.');
      // Every mutation locks slot first, then reservation: consistent lock order.
      const slot = await manager.getRepository(ReservationSlot).findOneOrFail({ where: { startsAt: initial.startsAt }, lock: { mode: 'pessimistic_write' } });
      const reservation = await repo.findOneOrFail({ where: { userId, id }, lock: { mode: 'pessimistic_write' } });
      if (reservation.status === 'cancelled') return reservationView(reservation);
      if (reservation.startsAt.getTime() <= Date.now()) throw new ConflictException('Solo puedes cancelar una reserva antes de su inicio.');
      reservation.status = 'cancelled'; reservation.cancelledAt = new Date();
      slot.booked -= reservation.people;
      await manager.getRepository(ReservationSlot).save(slot);
      if (administrator) await audit(manager, administrator.id, 'reservation.cancelled', 'reservation', id, { reason: administrator.reason, people: reservation.people, startsAt: reservation.startsAt.toISOString() });
      return reservationView(await repo.save(reservation));
    });
  }
}
@ApiTags('Reservas')
@Controller('reservations')
export class ReservationsController {
  constructor(private readonly reservations: ReservationsService) {}
  @Get('config') config() { return this.reservations.settings.view(); }
  @Get('calendar') calendar(@Query() query: CalendarQuery) { return this.reservations.calendar(query); }
  @Get('availability') availability(@Query() query: AvailabilityQuery) { return this.reservations.availability(query); }
  @Get() @ApiCookieAuth() @UseGuards(SessionGuard)
  list(@Req() request: AuthRequest) { return this.reservations.list(authenticated(request).user.id); }
  @Post() @ApiCookieAuth() @UseGuards(SessionGuard) @Limit('reserve', 60, 3600)
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'UUID v4 nuevo por intención; reutilizar al reintentar la misma solicitud.' })
  create(@Req() request: AuthRequest, @Body() dto: ReservationDto, @Headers('idempotency-key') key?: string) { return this.reservations.create(authenticated(request).user.id, dto, key); }
  @Get(':id') @ApiCookieAuth() @UseGuards(SessionGuard)
  detail(@Req() request: AuthRequest, @Param('id', new ParseUUIDPipe({ version: '4' })) id: string) { return this.reservations.detail(authenticated(request).user.id, id); }
  @Post(':id/cancel') @HttpCode(200) @ApiCookieAuth() @UseGuards(SessionGuard) @Limit('cancel', 60, 3600)
  cancel(@Req() request: AuthRequest, @Param('id', new ParseUUIDPipe({ version: '4' })) id: string) { return this.reservations.cancel(authenticated(request).user.id, id); }
}
@Module({ controllers: [ReservationsController], providers: [ReservationsService, BookingSettingsService], exports: [ReservationsService, BookingSettingsService] })
export class ReservationsModule {}
