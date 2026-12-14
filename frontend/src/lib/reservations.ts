export type ReservationConfig = {
  timezone: string;
  openingHour: number;
  closingHour: number;
  slotMinutes: number;
  capacity: number;
  minPeople: number;
  maxPeople: number;
  minNoticeMinutes: number;
  maxAdvanceDays: number;
  weeklySchedule: { weekday: number; periods: BookingPeriod[] }[];
  dateOverrides: { date: string; periods: BookingPeriod[] }[];
  revision: number;
  serverNow: string;
  minDate: string;
  maxDate: string;
};
export type BookingPeriod = { start: string; end: string };
export type BookingCalendar = { timezone: string; minDate: string; maxDate: string; revision: number; days: { date: string; open: boolean; available: boolean; availableSlots: number }[] };
export type AvailabilitySlot = { startsAt: string; time: string; available: boolean; remaining: number };
export type Availability = { date: string; timezone: string; slots: AvailabilitySlot[]; message?: string | null };
export type Reservation = { id: string; startsAt: string; people: number; status: "confirmed" | "cancelled"; createdAt: string };

/** Availability can expire while the visitor keeps the page open. */
export function slotCanBeBooked(slot: AvailabilitySlot, minNoticeMinutes: number, now: number): boolean {
  return slot.available && new Date(slot.startsAt).getTime() >= now + minNoticeMinutes * 60_000;
}

export function businessDate(timezone: string, date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value || "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/** Reject partial years, impossible dates and stale links before requesting slots. */
export function validBookingDate(value: string, minDate: string, maxDate: string): boolean {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T12:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value && value >= minDate && value <= maxDate;
}

export function formatBookingDate(value: string, long = false): string {
  return new Intl.DateTimeFormat("es-SV", { timeZone: "UTC", weekday: long ? "long" : undefined, day: "numeric", month: "long", year: "numeric" }).format(new Date(value + "T12:00:00Z"));
}

export function formatReservation(instant: string, timezone: string): string {
  return new Intl.DateTimeFormat("es-SV", { timeZone: timezone, dateStyle: "full", timeStyle: "short" }).format(new Date(instant));
}
