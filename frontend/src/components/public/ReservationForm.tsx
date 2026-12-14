"use client";
import Link from "next/link";
import { useClock } from "@/hooks/useClock";
import { FormEvent, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { api, ApiError, errorMessage } from "@/lib/api";
import { loginHref } from "@/lib/auth";
import { Availability, BookingCalendar as CalendarData, formatBookingDate, formatReservation, Reservation, ReservationConfig, slotCanBeBooked, validBookingDate } from "@/lib/reservations";
import { BookingCalendar } from "./BookingCalendar";
import { errorStyle, field, label, panel, primary, secondary, successStyle } from "@/components/auth/styles";

export function ReservationForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { user, ready } = useAuth();
  const [config, setConfig] = useState<ReservationConfig | null>(null);
  const [configError, setConfigError] = useState("");
  const [configAttempt, setConfigAttempt] = useState(0);
  const [availabilityResult, setAvailability] = useState<{ date: string; people: number; data: Availability } | null>(null);
  const [settled, setSettled] = useState("");
  const [availabilityFailure, setAvailabilityError] = useState("");
  const [availabilityAttempt, setAvailabilityAttempt] = useState(0);
  const [error, setError] = useState("");
  const [confirmed, setConfirmed] = useState<Reservation | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [serverOffset, setServerOffset] = useState(0);
  const [calendarOpen, setCalendarOpen] = useState(true);
  const [calendarResult, setCalendar] = useState<{ key: string; people: number; revision: number; data: CalendarData | null; error: string } | null>(null);
  const lock = useRef(false);
  const idempotency = useRef<{ selection: string; key: string } | null>(null);
  const requestedPeople = Number(params.get("people") || "2");
  const people = config && (!Number.isInteger(requestedPeople) || requestedPeople < config.minPeople || requestedPeople > config.maxPeople) ? config.minPeople : requestedPeople;
  const calendarKey = `${people}|${config?.revision}|${refresh}`;
  const calendar = calendarResult?.people === people && calendarResult.revision === config?.revision ? calendarResult.data : null;
  const calendarLoading = !!config && calendarResult?.key !== calendarKey;
  const calendarError = calendarResult?.key === calendarKey ? calendarResult.error : "";
  const minDate = calendar?.minDate ?? config?.minDate ?? "";
  const maxDate = calendar?.maxDate ?? config?.maxDate ?? "";
  const requestedDate = params.get("date") || "";
  const requestedDateValid = validBookingDate(requestedDate, minDate, maxDate);
  const date = requestedDateValid ? requestedDate : calendar?.days.find(day => day.available)?.date ?? minDate;
  const selectedTime = requestedDateValid ? params.get("time") || "" : "";
  const validSelection = !!config && !!calendar && !calendarError && validBookingDate(date, minDate, maxDate) && Number.isInteger(people) && people >= config.minPeople && people <= config.maxPeople;
  const selection = date + "|" + people + "|" + selectedTime;
  const [previousSelection, setPreviousSelection] = useState(selection);
  if (previousSelection !== selection) { setPreviousSelection(selection); setConfirmed(null); setError(""); }
  const now = useClock() + serverOffset;
  const availabilityKey = `${date}|${people}|${config?.revision}|${availabilityAttempt}|${refresh}`;
  const loading = validSelection && settled !== availabilityKey;
  const availabilityError = settled === availabilityKey ? availabilityFailure : "";
  // Never confirm a slot returned for a different group while the new request loads.
  const availability = !loading && availabilityResult?.date === date && availabilityResult.people === people ? availabilityResult.data : null;
  const selectedSlot = !calendarLoading && !calendarError && availability && availability.date === date && config ? availability.slots.find((slot) => slot.time === selectedTime && slotCanBeBooked(slot, config.minNoticeMinutes, now)) : undefined;
  const destination = "/reservas?" + new URLSearchParams({ date, people: String(people), ...(selectedTime ? { time: selectedTime } : {}) }).toString();

  useEffect(() => {
    const controller = new AbortController();
    api<ReservationConfig>("/reservations/config", { signal: controller.signal }).then(value => { if (!controller.signal.aborted) { setConfig(value); setConfigError(""); setServerOffset(Date.parse(value.serverNow) - Date.now()); } }).catch((failure: unknown) => { if (!controller.signal.aborted) setConfigError(errorMessage(failure)); });
    return () => controller.abort();
  }, [configAttempt, refresh]);
  useEffect(() => {
    const update = () => { if (document.visibilityState === "visible" && !lock.current) setRefresh(value => value + 1); };
    const timer = window.setInterval(update, 60_000);
    window.addEventListener("focus", update);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", update); };
  }, []);
  const revision = config?.revision;
  useEffect(() => {
    if (revision === undefined) return;
    const controller = new AbortController();
    api<CalendarData>("/reservations/calendar?" + new URLSearchParams({ people: String(people) }), { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) {
        setCalendar({ key: calendarKey, people, revision, data, error: "" });
        if (data.revision !== revision) setConfigAttempt(value => value + 1);
      }
    }).catch((failure: unknown) => { if (!controller.signal.aborted) setCalendar({ key: calendarKey, people, revision, data: null, error: errorMessage(failure) }); });
    return () => controller.abort();
  }, [people, revision, calendarKey]);
  useEffect(() => {
    if (!validSelection || !config) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ date, people: String(people) });
    api<Availability>("/reservations/availability?" + query.toString(), { signal: controller.signal }).then((result) => {
      if (!controller.signal.aborted) { setAvailability({ date, people, data: result }); setAvailabilityError(""); }
    }).catch((failure: unknown) => { if (!controller.signal.aborted) { setAvailability(null); setAvailabilityError(errorMessage(failure)); } }).finally(() => { if (!controller.signal.aborted) setSettled(availabilityKey); });
    return () => controller.abort();
  }, [date, people, config, validSelection, availabilityKey]);

  const choose = (changes: { date?: string; people?: string; time?: string }) => {
    if (submitting) return;
    const next = new URLSearchParams({ date, people: String(people), ...(selectedTime ? { time: selectedTime } : {}) });
    Object.entries(changes).forEach(([key, value]) => { if (value) next.set(key, value); else next.delete(key); });
    if ("date" in changes || "people" in changes) next.delete("time");
    if (next.toString() === destination.slice("/reservas?".length)) return;
    setError(""); setConfirmed(null);
    window.history.replaceState(null, "", "/reservas?" + next.toString());
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (lock.current || confirmed) return;
    setError("");
    if (!selectedSlot || !validSelection || loading) { setError("Elige una franja disponible para tu grupo."); return; }
    if (!ready) return;
    if (!user) { router.push(loginHref(destination)); return; }
    lock.current = true; setSubmitting(true);
    if (!idempotency.current || idempotency.current.selection !== selection) idempotency.current = { selection, key: crypto.randomUUID() };
    try {
      const result = await api<Reservation>("/reservations", {
        method: "POST",
        headers: { "Idempotency-Key": idempotency.current.key },
        body: JSON.stringify({ startsAt: selectedSlot.startsAt, people }),
      });
      setConfirmed(result);
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) { router.push(loginHref(destination)); return; }
      setError(errorMessage(failure));
      if (failure instanceof ApiError && [400, 409].includes(failure.status)) { setAvailabilityAttempt((value) => value + 1); setRefresh(value => value + 1); }
    } finally { lock.current = false; setSubmitting(false); }
  };

  if (confirmed && config) return <section className={panel + " max-w-2xl space-y-5"} aria-labelledby="reservation-result">
    <h2 id="reservation-result" className="text-3xl">{confirmed.status === "confirmed" ? "Tu mesa está reservada" : "Esta reserva fue cancelada"}</h2>
    <p className={confirmed.status === "confirmed" ? successStyle : errorStyle} role="status">{confirmed.status === "confirmed" ? "Reserva confirmada" : "Reserva cancelada"} para {formatReservation(confirmed.startsAt, config.timezone)}, {confirmed.people} {confirmed.people === 1 ? "persona" : "personas"}.</p>
    <p className="text-sm text-[#c8b9a8]">Consulta el detalle y el estado de tu reserva en tu cuenta.</p>
    <div className="flex flex-wrap gap-3">
      <Link className={primary} href={"/perfil/reservas/" + encodeURIComponent(confirmed.id)}>Ver mi reserva</Link>
      <button type="button" className={secondary} onClick={() => { idempotency.current = null; setConfirmed(null); setAvailabilityAttempt((value) => value + 1); choose({ time: "" }); }}>Hacer otra reserva</button>
    </div>
  </section>;

  return <>{user && <div className="mb-6 flex justify-end"><Link className="text-sm text-[#d4ae6e] underline" href="/perfil/reservas">Mis reservas</Link></div>}
    {configError ? <div className="space-y-4"><p className={errorStyle} role="alert">{configError}</p><button className={secondary} onClick={() => { setConfigError(""); setConfigAttempt(value => value + 1); }}>Reintentar</button></div> : !config ? <p role="status">Consultando horarios de reserva…</p> : <form onSubmit={(event) => void submit(event)} className="grid items-start gap-6 lg:grid-cols-[1.5fr_1fr]">
      <section className={panel + " space-y-6"}><div><span className="text-xs tracking-widest text-[#d4ae6e]">01 · FECHA Y PERSONAS</span><h2 className="mt-2 text-3xl">¿Cuándo nos visitas?</h2></div>
        <div className="grid gap-4 sm:grid-cols-2"><div className={label}><label htmlFor="booking-date">Fecha</label><button className={field + " flex min-h-11 w-full items-center justify-between gap-2 text-left"} id="booking-date" type="button" aria-expanded={calendarOpen} aria-controls="booking-calendar" onClick={() => setCalendarOpen(value => !value)} disabled={submitting || !calendar}><span>{date ? formatBookingDate(date) : "Elige una fecha"}</span><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4m8-4v4"/></svg></button></div>
        <label className={label} htmlFor="booking-people">Personas<select className={field} id="booking-people" value={Number.isInteger(people) ? people : ""} onChange={(event) => choose({ people: event.target.value })} disabled={submitting}><option value="" disabled>Elige tu grupo</option>{Array.from({ length: config.maxPeople - config.minPeople + 1 }, (_, index) => config.minPeople + index).map((count) => <option value={count} key={count}>{count} {count === 1 ? "persona" : "personas"}</option>)}</select></label></div>
        {requestedDate && !requestedDateValid && <p className="text-sm leading-6 text-[#d4ae6e]" role="status">La fecha del enlace no está dentro del plazo de reservas. Elige un día del calendario.</p>}
        {people !== requestedPeople && <p className="text-sm text-[#d4ae6e]" role="status">Elige un grupo de {config.minPeople} a {config.maxPeople} personas.</p>}
        {calendarLoading && <p role="status" className="text-sm text-[#c8b9a8]">Consultando días con cupo para tu grupo…</p>}
        {calendarError && <div className="space-y-3"><p className={errorStyle} role="alert">{calendarError}</p><button type="button" className={secondary} onClick={() => setRefresh(value => value + 1)}>Reintentar calendario</button></div>}
        {calendar && calendarOpen && <BookingCalendar date={date} calendar={calendar} disabled={submitting || calendarLoading} onChange={value => { choose({ date: value }); setCalendarOpen(false); }} />}
        {calendar && !calendar.days.some(day => day.available) && <p role="status" className="text-sm leading-6 text-[#c8b9a8]">No hay horarios con cupo para tu grupo durante el plazo de reservas. Puedes consultar con la cafetería desde <Link href="/contacto" className="text-[#d4ae6e] underline">contacto</Link>.</p>}
        <fieldset disabled={submitting || loading} className="m-0 min-w-0 border-0 p-0"><legend className="mb-3 text-base font-semibold">02 · Hora disponible</legend>
          {loading ? <p role="status">Consultando disponibilidad…</p> : availabilityError ? <div className="space-y-3"><p className={errorStyle} role="alert">{availabilityError}</p><button type="button" className={secondary} onClick={() => { setAvailabilityAttempt(value => value + 1); setRefresh(value => value + 1); }}>Reintentar disponibilidad</button></div> : availability && (availability.slots.length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{availability.slots.map((slot) => <button type="button" key={slot.startsAt} disabled={!slotCanBeBooked(slot, config.minNoticeMinutes, now)} aria-pressed={slot.time === selectedTime} onClick={() => choose({ time: slot.time })} className={"min-h-16 rounded border p-3 text-sm disabled:cursor-not-allowed disabled:opacity-40 " + (slot.time === selectedTime ? "border-[#d4ae6e] bg-[#b8893d] font-bold text-[#0d0c0b]" : "border-[#907044] bg-[#0d0c0b] text-[#e5d8c7] hover:bg-[#30241b]")}><span className="block">{slot.time}</span><small className="mt-1 block text-xs">{slotCanBeBooked(slot, config.minNoticeMinutes, now) ? slot.remaining + " cupos" : "No disponible"}</small></button>)}</div> : <p className="text-sm text-[#c8b9a8]" role="status">{availability.message || "Este día está cerrado para reservas. Elige otro día en el calendario."}</p>)}
        </fieldset>
        {availability && !availability.slots.some((slot) => slotCanBeBooked(slot, config.minNoticeMinutes, now)) && availability.slots.length > 0 && <p role="status" className="text-sm text-[#c8b9a8]">No hay franjas disponibles para tu grupo en esta fecha. Elige otro día.</p>}
        <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-xs leading-6 text-[#c8b9a8]">Cada reserva dura {config.slotMinutes} minutos. Horas de {config.timezone.replaceAll("_", " ")}. La disponibilidad se actualiza automáticamente.</p><button type="button" className={secondary} disabled={submitting || loading || calendarLoading} onClick={() => setRefresh(value => value + 1)}>Actualizar disponibilidad</button></div>
      </section>
      <aside className={panel + " space-y-5"}><span className="text-xs tracking-widest text-[#d4ae6e]">TU PRÓXIMA VISITA</span><h2 className="text-3xl">Resumen</h2><dl className="space-y-4 text-sm"><div className="flex justify-between gap-3"><dt className="text-[#c8b9a8]">Fecha</dt><dd className="m-0 text-right">{date ? formatBookingDate(date, true) : "Por elegir"}</dd></div><div className="flex justify-between gap-3"><dt className="text-[#c8b9a8]">Hora</dt><dd className="m-0">{selectedSlot ? selectedTime : "Por elegir"}</dd></div><div className="flex justify-between gap-3"><dt className="text-[#c8b9a8]">Personas</dt><dd className="m-0">{Number.isInteger(people) ? people : "Por elegir"}</dd></div></dl>
        {selectedTime && availability && !selectedSlot && !calendarLoading && <p className="text-sm leading-6 text-[#d4ae6e]" role="status">La hora seleccionada ya no está disponible para tu grupo. Elige otra hora.</p>}
        <p className="text-sm leading-6 text-[#c8b9a8]">Consulta el cupo para tu grupo. Puedes reservar con al menos {config.minNoticeMinutes} minutos de anticipación y hasta {config.maxAdvanceDays} días. La confirmación se realiza al guardar tu reserva.</p>
        <button className={primary + " w-full"} disabled={submitting || loading || !selectedSlot || !validSelection || !ready}>{submitting ? "Confirmando…" : !ready ? "Comprobando sesión…" : user ? "Confirmar reserva" : "Iniciar sesión para confirmar"}</button>
        {ready && !user && <p className="text-xs leading-6 text-[#c8b9a8]">Tu selección se conserva al iniciar sesión. Después podrás revisarla y confirmar.</p>}
        {error && <p className={errorStyle} role="alert">{error}</p>}
      </aside>
    </form>}
  </>;
}
