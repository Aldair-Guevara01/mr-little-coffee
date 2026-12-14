import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DateTime } from 'luxon';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { loadConfig } from '../src/config';
import { CatalogQuery, ContactDto } from '../src/catalog';
import { ChangePasswordDto, LoginDto, ProfileDto, RegisterDto } from '../src/auth';
import { BookingRules } from '../src/reservations';
import { BookingSettingsDto, defaultBookingSettings, validateBookingSettings } from '../src/booking-settings';
import { CsrfService } from '../src/security';
import { adminInput } from '../src/database/provision-admin';

const env = { DATABASE_URL: 'postgresql://test:test@localhost/test', JWT_SECRET: 'a'.repeat(48), CSRF_SECRET: 'b'.repeat(48) };
const config = loadConfig(env);
const rules = new BookingRules(config.booking);
const now = DateTime.fromISO('2026-11-02T09:00:00-06:00').setZone(config.booking.timezone);

test('configuration validates secrets, origins, cross-site cookie, timezone and provisional rules', () => {
  assert.equal(config.booking.capacity, 20);
  assert.throws(() => loadConfig({ ...env, JWT_SECRET: 'short' }));
  assert.throws(() => loadConfig({ ...env, CORS_ORIGINS: '*' }));
  assert.throws(() => loadConfig({ ...env, BUSINESS_TIMEZONE: 'Invalid' }));
  assert.throws(() => loadConfig({ ...env, COOKIE_SAME_SITE: 'none' }));
  assert.throws(() => loadConfig({ ...env, MAX_PEOPLE: '21' }));
  assert.throws(() => loadConfig({ ...env, OPENING_HOUR: '22' }));
  assert.equal("demoAccountsEnabled" in config, false);
});
test('booking alignment, business timezone, closing, notice and advance boundaries', () => {
  assert.equal(rules.parse('2026-11-02T16:00:00Z').hour, 10);
  assert.equal(rules.isBookable(rules.parse('2026-11-02T10:00:00-06:00'), now), true);
  for (const date of ['2026-11-02T09:00:00-06:00', '2026-11-02T10:30:00-06:00', '2026-11-02T21:00:00-06:00', '2026-11-02T06:00:00-06:00', '2026-11-02T10:00:01-06:00', '2026-12-03T10:00:00-06:00']) assert.equal(rules.isBookable(rules.parse(date), now), false, date);
  assert.equal(rules.isBookable(rules.parse('2026-11-02T20:00:00-06:00'), now), true);
  assert.throws(() => rules.parse('2026-11-02T10:00:00'));
  assert.throws(() => rules.people(7));
  assert.throws(() => rules.people(0));
  assert.throws(() => rules.people(1.5));
});
test('weekly hours, split periods, explicit closures and inclusive final local day agree', () => {
  const settings = defaultBookingSettings(config.booking);
  settings.weeklySchedule[0].periods = [{ start: '09:00', end: '12:00' }, { start: '15:00', end: '18:00' }];
  settings.dateOverrides = [{ date: '2026-11-03', periods: [] }, { date: '2026-11-04', periods: [{ start: '18:00', end: '21:00' }] }];
  const weekly = new BookingRules(settings);
  assert.deepEqual(weekly.starts(DateTime.fromISO('2026-11-02', { zone: settings.timezone })).map(day => day.toFormat('HH:mm')), ['09:00', '10:00', '11:00', '15:00', '16:00', '17:00']);
  assert.equal(weekly.isBookable(weekly.parse('2026-11-02T13:00:00-06:00'), now), false);
  assert.equal(weekly.starts(DateTime.fromISO('2026-11-03', { zone: settings.timezone })).length, 0);
  assert.equal(weekly.isBookable(weekly.parse('2026-11-04T18:00:00-06:00'), now), true);
  assert.equal(weekly.isBookable(weekly.parse('2026-11-04T10:00:00-06:00'), now), false);
  assert.equal(weekly.isBookable(weekly.parse('2026-12-02T20:00:00-06:00'), now), true, 'final day must include its evening hours, beyond the current time of day');
  assert.throws(() => weekly.day('0077-12-10', now));
  assert.throws(() => weekly.day('2026-02-30', now));
  assert.equal(weekly.day('2026-12-02', now).toISODate(), '2026-12-02');
});
test('booking settings reject malformed schedules and preserve complete slot boundaries', async () => {
  const { timezone, openingHour, closingHour, ...input } = defaultBookingSettings(config.booking);
  assert.ok(timezone); assert.ok(openingHour < closingHour);
  const good = plainToInstance(BookingSettingsDto, input);
  assert.equal((await validate(good)).length, 0);
  assert.equal(validateBookingSettings(good, config.booking.timezone, undefined, now).revision, 1);
  for (const change of [{ slotMinutes: 14 }, { capacity: 0 }, { maxAdvanceDays: 366 }, { minNoticeMinutes: -1 }, { weeklySchedule: input.weeklySchedule.slice(1) }, { dateOverrides: [{ date: '2026-12-01', periods: [{ start: '25:00', end: '26:00' }] }] }]) assert.ok((await validate(plainToInstance(BookingSettingsDto, { ...input, ...change }))).length > 0);
  for (const change of [
    { minPeople: 7 }, { capacity: 5 }, { weeklySchedule: input.weeklySchedule.map(day => ({ ...day, weekday: 1 })) },
    { dateOverrides: [{ date: '2026-02-30', periods: [] }] },
    { dateOverrides: [{ date: '2026-12-01', periods: [] }, { date: '2026-12-01', periods: [] }] },
    { weeklySchedule: input.weeklySchedule.map(day => ({ ...day, periods: [{ start: '09:00', end: '08:00' }] })) },
    { weeklySchedule: input.weeklySchedule.map(day => ({ ...day, periods: [{ start: '09:00', end: '12:00' }, { start: '11:00', end: '14:00' }] })) },
    { weeklySchedule: input.weeklySchedule.map(day => ({ ...day, periods: [{ start: '09:00', end: '12:30' }] })) },
  ]) assert.throws(() => validateBookingSettings(plainToInstance(BookingSettingsDto, { ...input, ...change }), config.booking.timezone, undefined, now));
});
test('catalog pagination DTO rejects invalid parameters and caps page size', async () => {
  for (const value of [{ page: 0 }, { page: 1.5 }, { pageSize: 51 }, { sort: 'price' }, { category: '../x' }]) assert.ok((await validate(plainToInstance(CatalogQuery, value))).length > 0);
  assert.equal((await validate(plainToInstance(CatalogQuery, { page: '2', pageSize: '9', sort: 'az' }))).length, 0);
});
test('contact DTO normalizes input and rejects short messages', async () => {
  const dto = plainToInstance(ContactDto, { name: ' Ana ', email: ' ANA@example.com ', message: 'Mensaje de prueba válido.' });
  assert.equal(dto.name, 'Ana'); assert.equal(dto.email, 'ana@example.com');
  assert.equal((await validate(dto)).length, 0);
  assert.ok((await validate(plainToInstance(ContactDto, { ...dto, message: 'hola' }))).length > 0);
});
test('password UTF-8 byte cap prevents bcrypt truncation and profile rejects null name', async () => {
  assert.ok((await validate(plainToInstance(RegisterDto, { name: 'Ana', email: 'ana@example.com', password: 'á'.repeat(40) }))).length > 0);
  assert.ok((await validate(plainToInstance(ProfileDto, { name: null }))).length > 0);
  assert.equal((await validate(plainToInstance(ProfileDto, { phone: null }))).length, 0);
  assert.ok((await validate(plainToInstance(RegisterDto, { name: 'Ana', email: 'ana@example.com', password: '1234' }))).length > 0);
  assert.ok((await validate(plainToInstance(RegisterDto, { name: 'Ana', email: 'admin', password: 'password1234' }))).length > 0);
  assert.equal((await validate(plainToInstance(LoginDto, { email: ' ANA@example.com ', password: 'a-password' }))).length, 0);
  for (const email of ['admin', 'cliente']) assert.ok((await validate(plainToInstance(LoginDto, { email, password: '1234' }))).length > 0);
  assert.ok((await validate(plainToInstance(LoginDto, { email: 'invented-alias', password: '1234' }))).length > 0);
});
test('CSRF rejects forged or malformed signatures', () => {
  const service = new CsrfService(config);
  assert.equal(service.valid(undefined), false);
  assert.equal(service.valid('nonce.123.forged'), false);
  assert.equal(service.valid('malformed'), false);
});
test('password change rejects UTF-8 truncation for both current and new credentials', async () => {
  const valid = {currentPassword:'á'.repeat(36),newPassword:'Strong-personal-secret-275!'};
  assert.equal((await validate(plainToInstance(ChangePasswordDto,valid))).length,0);
  assert.ok((await validate(plainToInstance(ChangePasswordDto,{...valid,currentPassword:'á'.repeat(36)+'x'}))).length>0);
  assert.ok((await validate(plainToInstance(ChangePasswordDto,{...valid,newPassword:'á'.repeat(37)}))).length>0);
  assert.equal((await validate(plainToInstance(ChangePasswordDto,{...valid,newPassword:'Cafeter8'}))).length,0);
  assert.ok((await validate(plainToInstance(ChangePasswordDto,{...valid,newPassword:'Cafete7'}))).length>0);
});
test('administrative provisioning rejects shared identities and weak credentials', () => {
  const valid = {ADMIN_NAME:'Operador',ADMIN_EMAIL:'operator@example.com',ADMIN_PASSWORD:'Secure-unique-coffee-279!'};
  assert.equal(adminInput(valid).email,'operator@example.com');
  for(const change of [{ADMIN_PASSWORD:'1234'},{ADMIN_PASSWORD:'alllowercasepassword'},{ADMIN_EMAIL:'admin'},{ADMIN_EMAIL:'admin@demo.mrlittlecoffee.invalid'},{ADMIN_REPLACE:'yes'}])assert.throws(()=>adminInput({...valid,...change}));
});
