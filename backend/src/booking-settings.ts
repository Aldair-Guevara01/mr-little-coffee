import { BadRequestException, ConflictException, Inject, Injectable } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsInt, IsString, Matches, Max, Min, ValidateNested } from 'class-validator';
import { DateTime } from 'luxon';
import { DataSource, EntityManager } from 'typeorm';
import { AppConfig, CONFIG } from './config';
import { audit } from './database/audit';

export type BookingPeriod = { start: string; end: string };
export type WeeklySchedule = { weekday: number; periods: BookingPeriod[] }[];
export type DateOverride = { date: string; periods: BookingPeriod[] };
export type BookingSettings = Omit<AppConfig['booking'], 'openingHour' | 'closingHour'> & {
  openingHour: number; closingHour: number; weeklySchedule: WeeklySchedule; dateOverrides: DateOverride[]; revision: number;
};
export const BOOKING_SETTINGS_ID = '00000000-0000-4000-8000-000000000001';
// Every operation takes this lock before touching slots. Configuration changes
// therefore cannot race a booking or cancellation validated under old rules.
export const BOOKING_LOCK = 'mlc:booking-settings';
export const lockBooking = (manager: EntityManager, shared = false) => manager.query(shared ? 'SELECT pg_advisory_xact_lock_shared(hashtextextended($1, 0))' : 'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [BOOKING_LOCK]);

class BookingPeriodDto {
  @ApiProperty({ example: '07:00' }) @IsString() @Matches(/^(?:[01]\d|2[0-3]):[0-5]\d$/) start!: string;
  @ApiProperty({ example: '21:00' }) @IsString() @Matches(/^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/) end!: string;
}
class BookingWeekdayDto {
  @ApiProperty({ minimum: 1, maximum: 7, description: 'Lunes=1; domingo=7.' }) @IsInt() @Min(1) @Max(7) weekday!: number;
  @ApiProperty({ type: [BookingPeriodDto] }) @IsArray() @ArrayMaxSize(4) @ValidateNested({ each: true }) @Type(() => BookingPeriodDto) periods!: BookingPeriodDto[];
}
class BookingDateOverrideDto {
  @ApiProperty({ example: '2026-12-25' }) @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) date!: string;
  @ApiProperty({ type: [BookingPeriodDto], description: 'Lista vacía para cerrar ese día.' }) @IsArray() @ArrayMaxSize(4) @ValidateNested({ each: true }) @Type(() => BookingPeriodDto) periods!: BookingPeriodDto[];
}
export class BookingSettingsDto {
  @ApiProperty({ minimum: 15, maximum: 240 }) @IsInt() @Min(15) @Max(240) slotMinutes!: number;
  @ApiProperty({ minimum: 1, maximum: 1000 }) @IsInt() @Min(1) @Max(1000) capacity!: number;
  @ApiProperty({ minimum: 1, maximum: 1000 }) @IsInt() @Min(1) @Max(1000) minPeople!: number;
  @ApiProperty({ minimum: 1, maximum: 1000 }) @IsInt() @Min(1) @Max(1000) maxPeople!: number;
  @ApiProperty({ minimum: 0, maximum: 1440 }) @IsInt() @Min(0) @Max(1440) minNoticeMinutes!: number;
  @ApiProperty({ minimum: 1, maximum: 365 }) @IsInt() @Min(1) @Max(365) maxAdvanceDays!: number;
  @ApiProperty({ type: [BookingWeekdayDto] }) @IsArray() @ArrayMinSize(7) @ArrayMaxSize(7) @ValidateNested({ each: true }) @Type(() => BookingWeekdayDto) weeklySchedule!: BookingWeekdayDto[];
  @ApiProperty({ type: [BookingDateOverrideDto] }) @IsArray() @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => BookingDateOverrideDto) dateOverrides!: BookingDateOverrideDto[];
  @ApiProperty({ minimum: 0 }) @IsInt() @Min(0) @Max(2147483646) revision!: number;
}

const minuteOfDay = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const timeOfDay = (hour: number) => `${String(hour).padStart(2, '0')}:00`;
export function defaultBookingSettings(booking: AppConfig['booking']): BookingSettings {
  return { ...booking, revision: 0, weeklySchedule: Array.from({ length: 7 }, (_, index) => ({ weekday: index + 1, periods: [{ start: timeOfDay(booking.openingHour), end: timeOfDay(booking.closingHour) }] })), dateOverrides: [] };
}
export function dateLimits(settings: BookingSettings, now = DateTime.now().setZone(settings.timezone)) {
  return { minDate: now.toISODate()!, maxDate: now.startOf('day').plus({ days: settings.maxAdvanceDays }).toISODate()! };
}
export function settingsView(settings: BookingSettings, now = DateTime.now().setZone(settings.timezone)) {
  return { ...settings, serverNow: now.toUTC().toISO()!, ...dateLimits(settings, now) };
}

export function validateBookingSettings(dto: BookingSettingsDto, timezone: string, previous?: BookingSettings, now = DateTime.now().setZone(timezone)) {
  if (dto.minPeople > dto.maxPeople || dto.maxPeople > dto.capacity) throw new BadRequestException('El tamaño mínimo del grupo no puede superar el máximo y el máximo no puede superar la capacidad.');
  if (dto.minNoticeMinutes > dto.maxAdvanceDays * 1440) throw new BadRequestException('La anticipación mínima supera el periodo disponible para reservar.');
  if (new Set(dto.weeklySchedule.map(day => day.weekday)).size !== 7) throw new BadRequestException('Incluye cada día de la semana una sola vez, de lunes a domingo.');
  if (new Set(dto.dateOverrides.map(day => day.date)).size !== dto.dateOverrides.length) throw new BadRequestException('Hay fechas especiales repetidas.');
  const validatePeriods = (periods: BookingPeriod[], label: string) => {
    const sorted = [...periods].sort((a, b) => a.start.localeCompare(b.start));
    let previousEnd = -1;
    for (const period of sorted) {
      const start = minuteOfDay(period.start), end = minuteOfDay(period.end);
      if (end <= start) throw new BadRequestException(`La hora de cierre debe ser posterior a la apertura (${label}).`);
      if (start < previousEnd) throw new BadRequestException(`Los horarios no pueden superponerse (${label}).`);
      if ((end - start) % dto.slotMinutes !== 0) throw new BadRequestException(`Cada periodo debe contener franjas completas de ${dto.slotMinutes} minutos (${label}).`);
      previousEnd = end;
    }
    return sorted.map(({ start, end }) => ({ start, end }));
  };
  const lastAllowed = now.startOf('day').plus({ days: 365 });
  const existingDates = new Set(previous?.dateOverrides.map(day => day.date) ?? []);
  const dateOverrides = dto.dateOverrides.map(day => {
    const date = DateTime.fromISO(day.date, { zone: timezone }).startOf('day');
    if (!date.isValid || date.toISODate() !== day.date || date > lastAllowed || (date < now.startOf('day') && !existingDates.has(day.date))) throw new BadRequestException('Las fechas especiales nuevas deben ser fechas válidas entre hoy y los próximos 365 días.');
    return { date: day.date, periods: validatePeriods(day.periods, day.date) };
  }).sort((a, b) => a.date.localeCompare(b.date));
  const weeklySchedule = dto.weeklySchedule.map(day => ({ weekday: day.weekday, periods: validatePeriods(day.periods, `día ${day.weekday}`) })).sort((a, b) => a.weekday - b.weekday);
  const times = weeklySchedule.flatMap(day => day.periods);
  return { timezone, slotMinutes: dto.slotMinutes, capacity: dto.capacity, minPeople: dto.minPeople, maxPeople: dto.maxPeople, minNoticeMinutes: dto.minNoticeMinutes, maxAdvanceDays: dto.maxAdvanceDays, weeklySchedule, dateOverrides,
    openingHour: times.length ? Math.min(...times.map(period => minuteOfDay(period.start))) / 60 : 0,
    closingHour: times.length ? Math.max(...times.map(period => minuteOfDay(period.end))) / 60 : 0,
    revision: dto.revision + 1 } satisfies BookingSettings;
}

export class BookingRules {
  readonly config: BookingSettings;
  constructor(config: AppConfig['booking'] | BookingSettings) { this.config = 'weeklySchedule' in config ? config : defaultBookingSettings(config); }
  people(people: number) {
    if (!Number.isInteger(people) || people < this.config.minPeople || people > this.config.maxPeople) throw new BadRequestException(`El grupo debe tener entre ${this.config.minPeople} y ${this.config.maxPeople} personas.`);
  }
  parse(value: string) {
    if (!/(?:Z|[+-]\d{2}:\d{2})$/.test(value)) throw new BadRequestException('La fecha debe incluir zona horaria.');
    const date = DateTime.fromISO(value, { setZone: true }).setZone(this.config.timezone);
    if (!date.isValid) throw new BadRequestException('Selecciona una fecha válida.');
    return date;
  }
  periods(day: DateTime): BookingPeriod[] {
    return this.config.dateOverrides.find(override => override.date === day.toISODate())?.periods ?? this.config.weeklySchedule.find(row => row.weekday === day.weekday)?.periods ?? [];
  }
  starts(day: DateTime): DateTime[] {
    const slots: DateTime[] = [];
    for (const period of this.periods(day)) {
      for (let minute = minuteOfDay(period.start); minute + this.config.slotMinutes <= minuteOfDay(period.end); minute += this.config.slotMinutes) {
        const date = day.startOf('day').plus({ minutes: minute });
        // A time skipped by DST must never be offered under a different label.
        if (date.hour * 60 + date.minute === minute) slots.push(date);
      }
    }
    return slots;
  }
  withinSchedule(date: DateTime) {
    const local = date.setZone(this.config.timezone);
    const minute = local.hour * 60 + local.minute;
    return local.isValid && local.second === 0 && local.millisecond === 0 && this.periods(local).some(period => {
      const start = minuteOfDay(period.start), end = minuteOfDay(period.end);
      return minute >= start && minute + this.config.slotMinutes <= end && (minute - start) % this.config.slotMinutes === 0;
    });
  }
  isBookable(date: DateTime, now = DateTime.now().setZone(this.config.timezone)) {
    return this.withinSchedule(date) && this.withinWindow(date, now);
  }
  withinWindow(date: DateTime, now = DateTime.now().setZone(this.config.timezone)) {
    const { minDate, maxDate } = dateLimits(this.config, now);
    const localDate = date.toISODate();
    return date.isValid && !!localDate && localDate >= minDate && localDate <= maxDate && date.toMillis() >= now.plus({ minutes: this.config.minNoticeMinutes }).toMillis();
  }
  validate(date: DateTime, people: number) {
    this.people(people);
    if (!this.isBookable(date)) throw new BadRequestException('Este horario ya no está disponible. Selecciona una fecha y una hora del calendario.');
  }
  day(value: string, now = DateTime.now().setZone(this.config.timezone)) {
    const date = DateTime.fromISO(value, { zone: this.config.timezone }).startOf('day');
    const { minDate, maxDate } = dateLimits(this.config, now);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !date.isValid || date.toISODate() !== value) throw new BadRequestException('Selecciona una fecha válida en el calendario.');
    if (value < minDate || value > maxDate) throw new BadRequestException(`Puedes reservar del ${DateTime.fromISO(minDate).toFormat('dd/MM/yyyy')} al ${DateTime.fromISO(maxDate).toFormat('dd/MM/yyyy')}.`);
    return date;
  }
}

@Injectable()
export class BookingSettingsService {
  constructor(@Inject(DataSource) private readonly db: DataSource, @Inject(CONFIG) private readonly app: AppConfig) {}
  async read(manager: EntityManager = this.db.manager): Promise<BookingSettings> {
    const rows: { settings: BookingSettings; revision: number }[] = await manager.query('SELECT settings, revision FROM booking_settings WHERE id=$1', [BOOKING_SETTINGS_ID]);
    if (!rows.length) {
      await manager.query('INSERT INTO booking_settings(id,settings,revision) VALUES($1,$2,0) ON CONFLICT(id) DO NOTHING', [BOOKING_SETTINGS_ID, defaultBookingSettings(this.app.booking)]);
      return this.read(manager);
    }
    return { ...rows[0].settings, timezone: this.app.booking.timezone, revision: rows[0].revision };
  }
  async view() { return settingsView(await this.read()); }
  async update(actorId: string, dto: BookingSettingsDto) {
    return this.db.transaction(async manager => {
      await lockBooking(manager);
      const previous = await this.read(manager);
      if (previous.revision !== dto.revision) throw new ConflictException({ message: 'Otro administrador modificó los horarios. Recarga la configuración antes de guardar.', code: 'BOOKING_REVISION_CONFLICT' });
      const next = validateBookingSettings(dto, this.app.booking.timezone, previous);
      const rules = new BookingRules(next);
      const future: { starts_at: Date; people: number }[] = await manager.query("SELECT starts_at,people FROM reservations WHERE status='confirmed' AND starts_at + ($1 * interval '1 minute') > now() ORDER BY starts_at", [previous.slotMinutes]);
      if (future.length && previous.slotMinutes !== next.slotMinutes) throw new ConflictException('Hay reservas futuras confirmadas. Conserva la duración de las franjas hasta atenderlas o cancelarlas desde Reservas.');
      for (const reservation of future) {
        const date = DateTime.fromJSDate(reservation.starts_at, { zone: next.timezone });
        if (!rules.withinSchedule(date)) throw new ConflictException(`El cambio dejaría fuera de horario una reserva confirmada del ${date.toFormat('dd/MM/yyyy HH:mm')}. Mantén ese horario o gestiona la reserva antes de cambiarlo.`);
        if (reservation.people < next.minPeople || reservation.people > next.maxPeople) throw new ConflictException('Los límites del grupo excluirían una reserva futura confirmada. Conserva los límites o gestiona primero esa reserva.');
      }
      const [overCapacity] = await manager.query("SELECT starts_at FROM reservation_slots WHERE starts_at + ($2 * interval '1 minute') > now() AND booked>$1 LIMIT 1", [next.capacity, previous.slotMinutes]);
      if (overCapacity) throw new ConflictException('La capacidad es menor que las personas ya confirmadas en una franja futura. Conserva una capacidad suficiente.');
      await manager.query('INSERT INTO booking_settings(id,settings,revision) VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET settings=EXCLUDED.settings,revision=EXCLUDED.revision,updated_at=now()', [BOOKING_SETTINGS_ID, next, next.revision]);
      await manager.query("UPDATE reservation_slots SET capacity=$1 WHERE starts_at + ($2 * interval '1 minute') > now()", [next.capacity, previous.slotMinutes]);
      const fields = Object.keys(next).filter(key => key !== 'revision' && JSON.stringify(next[key as keyof BookingSettings]) !== JSON.stringify(previous[key as keyof BookingSettings]));
      await audit(manager, actorId, 'booking.updated', 'booking', BOOKING_SETTINGS_ID, { revision: next.revision, fields });
      return settingsView(next);
    });
  }
}
