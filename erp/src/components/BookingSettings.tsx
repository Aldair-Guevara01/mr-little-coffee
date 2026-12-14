"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { AdminBookingSettings, BookingDateOverride, BookingPeriod, BookingWeekday } from "./data";
import { useAdminAction } from "./operations";

const days = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const numberFields = [
  { key: "slotMinutes", label: "Duración de cada reserva (minutos)", min: 15, max: 240, help: "Cada período debe contener un número exacto de reservas de esta duración." },
  { key: "capacity", label: "Personas por horario", min: 1, max: 1000, help: "Cupo total compartido por todas las reservas de un mismo horario." },
  { key: "minPeople", label: "Mínimo de personas por reserva", min: 1, max: 1000 },
  { key: "maxPeople", label: "Máximo de personas por reserva", min: 1, max: 1000 },
  { key: "minNoticeMinutes", label: "Anticipación mínima (minutos)", min: 0, max: 1440, help: "Tiempo necesario entre la confirmación y el inicio de la reserva." },
  { key: "maxAdvanceDays", label: "Anticipación máxima (días)", min: 1, max: 365, help: "Hasta cuántos días después de hoy se puede reservar." },
] as const;
type NumberKey = typeof numberFields[number]["key"];
type BookingDraft = Pick<AdminBookingSettings, NumberKey | "revision" | "weeklySchedule" | "dateOverrides">;

function draftFrom(rules: AdminBookingSettings): BookingDraft {
  return {
    revision: rules.revision, slotMinutes: rules.slotMinutes, capacity: rules.capacity,
    minPeople: rules.minPeople, maxPeople: rules.maxPeople, minNoticeMinutes: rules.minNoticeMinutes,
    maxAdvanceDays: rules.maxAdvanceDays,
    weeklySchedule: rules.weeklySchedule.map(day => ({ ...day, periods: day.periods.map(period => ({ ...period })) })),
    dateOverrides: rules.dateOverrides.map(day => ({ ...day, periods: day.periods.map(period => ({ ...period })) })),
  };
}

function periodError(periods: BookingPeriod[], duration: number, label: string): string {
  let previousEnd = -1;
  for (const period of [...periods].sort((a, b) => a.start.localeCompare(b.start))) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(period.start) || !/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/.test(period.end)) return `${label}: escribe las horas en formato de 24 horas, por ejemplo 07:00 y 21:00.`;
    const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
    const start = minutes(period.start), end = minutes(period.end);
    if (end <= start) return `${label}: la hora final debe ser posterior a la inicial, dentro del mismo día.`;
    if (start < previousEnd) return `${label}: los períodos no pueden superponerse.`;
    if ((end - start) % duration !== 0) return `${label}: la duración del período debe ser múltiplo de ${duration} minutos.`;
    previousEnd = end;
  }
  return "";
}

function draftError(draft: BookingDraft): string {
  for (const field of numberFields) if (!Number.isInteger(draft[field.key]) || draft[field.key] < field.min || draft[field.key] > field.max) return `${field.label}: introduce un número entero entre ${field.min} y ${field.max}.`;
  if (draft.minPeople > draft.maxPeople) return "El mínimo de personas no puede superar el máximo por reserva.";
  if (draft.maxPeople > draft.capacity) return "El máximo de personas por reserva no puede superar el cupo total del horario.";
  for (const day of draft.weeklySchedule) {
    const error = periodError(day.periods, draft.slotMinutes, days[day.weekday - 1]);
    if (error) return error;
  }
  const dates = new Set<string>();
  for (const day of draft.dateOverrides) {
    const parsed = new Date(`${day.date}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day.date) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day.date) return "Selecciona una fecha válida en cada excepción.";
    if (dates.has(day.date)) return "Solo puede existir una excepción para cada fecha.";
    dates.add(day.date);
    const error = periodError(day.periods, draft.slotMinutes, day.date);
    if (error) return error;
  }
  return "";
}

function PeriodFields({ label, periods, change }: { label: string; periods: BookingPeriod[]; change: (periods: BookingPeriod[]) => void }) {
  return <div className="erpBookingPeriods">
    {!periods.length && <p className="erpMuted erpBookingClosed">Cerrado · No se ofrecerán reservas.</p>}
    {periods.map((period, index) => <div className="erpBookingPeriod" key={index}>
      <label>Desde<span className="sr-only"> · {label} · período {index + 1}</span><input type="time" required value={period.start} step={60} onChange={event => change(periods.map((item, position) => position === index ? { ...item, start: event.target.value } : item))} /></label>
      <label>Hasta<span className="sr-only"> · {label} · período {index + 1}</span><input type="text" required inputMode="text" placeholder="21:00" pattern="(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)" title="Hora en formato de 24 horas: HH:MM. Para medianoche, escribe 24:00." value={period.end} onChange={event => change(periods.map((item, position) => position === index ? { ...item, end: event.target.value } : item))} /></label>
      <button type="button" className="erpButton erpDanger" aria-label={`Quitar período ${index + 1} · ${label}`} onClick={() => change(periods.filter((_, position) => position !== index))}>Quitar período</button>
    </div>)}
    {periods.length > 0 && <button type="button" className="erpButton" disabled={periods.length >= 4} onClick={() => change([...periods, { start: "", end: "" }])}>+ Añadir período<span className="sr-only"> · {label}</span></button>}
  </div>;
}

export function BookingSettingsSummary({ rules }: { rules: AdminBookingSettings }) {
  return <>
    <p className="erpMuted">Horarios de {rules.timezone}. Cada reserva ocupa {rules.slotMinutes} minutos. El último inicio disponible debe terminar antes del cierre.</p>
    <dl className="erpBookingSummary">{[...rules.weeklySchedule].sort((a, b) => a.weekday - b.weekday).map(day => <div key={day.weekday}><dt>{days[day.weekday - 1]}</dt><dd>{day.periods.length ? day.periods.map(period => `${period.start} a ${period.end}`).join(" · ") : "Cerrado"}</dd></div>)}</dl>
    <dl className="erpRules">{[["Personas por horario", `${rules.capacity} personas`], ["Personas por reserva", `${rules.minPeople} a ${rules.maxPeople}`], ["Anticipación mínima", `${rules.minNoticeMinutes} minutos`], ["Anticipación máxima", `${rules.maxAdvanceDays} días`]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    {rules.dateOverrides.length > 0 && <details className="erpBookingExceptions"><summary>Fechas especiales ({rules.dateOverrides.length})</summary><dl className="erpBookingSummary">{[...rules.dateOverrides].sort((a, b) => a.date.localeCompare(b.date)).map(day => <div key={day.date}><dt>{new Intl.DateTimeFormat("es-SV", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${day.date}T12:00:00Z`))}</dt><dd>{day.periods.length ? day.periods.map(period => `${period.start} a ${period.end}`).join(" · ") : "Cerrado"}</dd></div>)}</dl></details>}
  </>;
}

export function BookingSettingsEditor({ rules, saved, cancel, conflict }: { rules: AdminBookingSettings; saved: () => void; cancel: () => void; conflict: () => void }) {
  const [draft, setDraft] = useState(() => draftFrom(rules));
  const [validation, setValidation] = useState("");
  const action = useAdminAction();
  const handledConflict = useRef(false);
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (action.errorCode === "BOOKING_REVISION_CONFLICT" && !handledConflict.current) {
      handledConflict.current = true;
      conflict();
    }
  }, [action.errorCode, conflict]);
  useEffect(() => { if (validation || action.error) errorRef.current?.focus(); }, [validation, action.error]);
  function updateDay(weekday: number, periods: BookingPeriod[]) {
    setDraft(value => ({ ...value, weeklySchedule: value.weeklySchedule.map(day => day.weekday === weekday ? { ...day, periods } : day) }));
  }
  function updateOverride(index: number, patch: Partial<BookingDateOverride>) {
    setDraft(value => ({ ...value, dateOverrides: value.dateOverrides.map((day, position) => position === index ? { ...day, ...patch } : day) }));
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (action.busy) return;
    const error = draftError(draft);
    setValidation(error);
    if (error) return;
    const sortPeriods = (periods: BookingPeriod[]) => [...periods].sort((a, b) => a.start.localeCompare(b.start));
    const payload = { ...draft, weeklySchedule: draft.weeklySchedule.map(day => ({ ...day, periods: sortPeriods(day.periods) })), dateOverrides: draft.dateOverrides.map(day => ({ ...day, periods: sortPeriods(day.periods) })).sort((a, b) => a.date.localeCompare(b.date)) };
    if (await action.run("/admin/settings/booking", payload, "PATCH")) saved();
  }
  const maxOverrideDate = new Date(`${rules.minDate}T00:00:00Z`);
  maxOverrideDate.setUTCDate(maxOverrideDate.getUTCDate() + 365);
  return <form className="erpForm erpBookingForm" aria-label="Configuración de reservas" onSubmit={submit}>
    <p className="erpMuted">Los cambios se aplican al guardar y se reflejan en la disponibilidad del sitio. Las reservas confirmadas se conservan: si un cambio las afecta, el sistema explicará el conflicto antes de guardar.</p>
    <fieldset disabled={action.busy}>
      <section aria-labelledby="booking-weekly-title"><h3 id="booking-weekly-title">Horario semanal</h3><p className="erpMuted">Activa los días disponibles. Puedes dividir un día en hasta cuatro períodos, por ejemplo antes y después del almuerzo. Usa horas de 24 horas; para cerrar a medianoche, escribe 24:00.</p>
        <div className="erpBookingDays">{[...draft.weeklySchedule].sort((a, b) => a.weekday - b.weekday).map((day: BookingWeekday) => <fieldset className="erpBookingDay" key={day.weekday}><legend>{days[day.weekday - 1]}</legend><label className="erpCheck"><input type="checkbox" checked={day.periods.length > 0} onChange={event => updateDay(day.weekday, event.target.checked ? [{ start: "07:00", end: "21:00" }] : [])} />Abierto el {days[day.weekday - 1].toLowerCase()}</label><PeriodFields label={days[day.weekday - 1].toLowerCase()} periods={day.periods} change={periods => updateDay(day.weekday, periods)} /></fieldset>)}</div>
      </section>
      <section aria-labelledby="booking-exceptions-title" className="erpBookingSection"><h3 id="booking-exceptions-title">Fechas especiales</h3><p className="erpMuted">Una excepción reemplaza todo el horario semanal de esa fecha. Déjala cerrada para feriados o activa un horario especial. Puedes programar hasta 100 fechas dentro de los próximos 365 días.</p>
        {draft.dateOverrides.length === 0 && <p className="erpMuted">No hay excepciones: se aplica el horario semanal.</p>}
        {draft.dateOverrides.map((day, index) => <fieldset className="erpBookingDay erpBookingOverride" key={index}><legend>Excepción {index + 1}</legend><label>Fecha de excepción {index + 1}<input type="date" required min={day.date && day.date < rules.minDate ? day.date : rules.minDate} max={maxOverrideDate.toISOString().slice(0, 10)} value={day.date} onChange={event => updateOverride(index, { date: event.target.value })} /></label><label className="erpCheck"><input type="checkbox" checked={day.periods.length > 0} onChange={event => updateOverride(index, { periods: event.target.checked ? [{ start: "07:00", end: "21:00" }] : [] })} />Abierto el día de excepción {index + 1}</label><PeriodFields label={`excepción ${index + 1}`} periods={day.periods} change={periods => updateOverride(index, { periods })} /><button type="button" className="erpButton erpDanger erpBookingRemove" onClick={() => setDraft(value => ({ ...value, dateOverrides: value.dateOverrides.filter((_, position) => position !== index) }))}>Eliminar excepción {index + 1}</button></fieldset>)}
        <button type="button" className="erpButton" disabled={draft.dateOverrides.length >= 100} onClick={() => setDraft(value => ({ ...value, dateOverrides: [...value.dateOverrides, { date: "", periods: [] }] }))}>+ Añadir excepción</button>
      </section>
      <section aria-labelledby="booking-rules-title" className="erpBookingSection"><h3 id="booking-rules-title">Duración, cupos y anticipación</h3><div className="erpFormGrid">{numberFields.map(field => <label key={field.key}>{field.label}<input type="number" inputMode="numeric" required min={field.min} max={field.max} step={1} value={Number.isFinite(draft[field.key]) ? draft[field.key] : ""} onChange={event => setDraft(value => ({ ...value, [field.key]: event.target.valueAsNumber }))} />{"help" in field && <small>{field.help}</small>}</label>)}</div></section>
    </fieldset>
    {(validation || action.error) && <p ref={errorRef} tabIndex={-1} className="erpError" role="alert">{validation || action.error}</p>}
    <footer className="erpActions"><button type="button" className="erpButton" disabled={action.busy} onClick={cancel}>Cancelar edición</button><button type="submit" className="goldButton" disabled={action.busy}>{action.busy ? "Guardando disponibilidad…" : "Guardar disponibilidad"}</button></footer>
  </form>;
}
