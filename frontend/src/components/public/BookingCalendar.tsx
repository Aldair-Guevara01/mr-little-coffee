"use client";
import { useState } from "react";
import { BookingCalendar as CalendarData, formatBookingDate } from "@/lib/reservations";
import { secondary } from "@/components/auth/styles";

const monthShift = (month: string, amount: number) => {
  const date = new Date(month + "-01T12:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + amount);
  return date.toISOString().slice(0, 7);
};

export function BookingCalendar({ date, calendar, disabled, onChange }: { date: string; calendar: CalendarData; disabled: boolean; onChange: (date: string) => void }) {
  const [month, setMonth] = useState(date.slice(0, 7));
  const [previousDate, setPreviousDate] = useState(date);
  if (previousDate !== date) { setPreviousDate(date); setMonth(date.slice(0, 7)); }
  const first = new Date(month + "-01T12:00:00Z");
  const offset = (first.getUTCDay() + 6) % 7;
  const count = new Date(first.getUTCFullYear(), first.getUTCMonth() + 1, 0).getDate();
  const indexed = new Map(calendar.days.map(day => [day.date, day]));
  const monthLabel = new Intl.DateTimeFormat("es-SV", { timeZone: "UTC", month: "long", year: "numeric" }).format(first);
  return <div id="booking-calendar" className="rounded border border-[#907044] bg-[#0d0c0b] p-3 sm:p-4" aria-label="Calendario de reservas">
    <div className="mb-3 flex items-center justify-between gap-2">
      <button type="button" className={secondary + " !min-h-11 !px-3"} aria-label="Mes anterior" disabled={disabled || month <= calendar.minDate.slice(0, 7)} onClick={() => setMonth(monthShift(month, -1))}>‹</button>
      <p className="text-center text-sm font-semibold capitalize text-[#f2e5ce]" aria-live="polite">{monthLabel}</p>
      <button type="button" className={secondary + " !min-h-11 !px-3"} aria-label="Mes siguiente" disabled={disabled || month >= calendar.maxDate.slice(0, 7)} onClick={() => setMonth(monthShift(month, 1))}>›</button>
    </div>
    <div className="grid grid-cols-7 gap-1 text-center text-xs text-[#c8b9a8]" aria-hidden="true">{["L", "M", "X", "J", "V", "S", "D"].map((label, i) => <span className="py-2" key={i}>{label}</span>)}</div>
    <div className="grid grid-cols-7 gap-1">
      {Array.from({ length: offset }, (_, i) => <span key={"blank" + i} />)}
      {Array.from({ length: count }, (_, i) => {
        const value = month + "-" + String(i + 1).padStart(2, "0");
        const day = indexed.get(value);
        const reason = !day ? "Fuera del plazo" : !day.open ? "Cerrado" : !day.available ? "Sin horarios disponibles" : "Disponible";
        return <button key={value} type="button" aria-label={`Elegir ${value}: ${formatBookingDate(value)}, ${reason.toLowerCase()}`} title={reason} aria-pressed={date === value} disabled={disabled || !day?.available} onClick={() => onChange(value)} className={"min-h-11 min-w-0 rounded border text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d4ae6e] disabled:cursor-not-allowed disabled:border-transparent disabled:text-[#6f6559] " + (date === value ? "border-[#d4ae6e] bg-[#d4ae6e] font-bold text-[#0d0c0b]" : "border-[#59452d] text-[#f2e5ce] enabled:hover:bg-[#30241b]")}>{i + 1}</button>;
      })}
    </div>
    <p className="mt-3 text-xs leading-5 text-[#c8b9a8]">Solo puedes elegir días con horarios disponibles para tu grupo. Los días atenuados están cerrados, completos o fuera del plazo.</p>
  </div>;
}
