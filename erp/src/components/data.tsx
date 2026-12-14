"use client";

import { useEffect, useState } from "react";
import { useErp, type ErpUser } from "../integration";

export type AdminProduct = {
  id: string;
  name: string;
  slug: string;
  description: string;
  image: string;
  label: string | null;
  category: AdminCategory;
  featured: boolean;
  priceCents: number | null;
  active: boolean;
  displayOrder: number;
};
export type AdminReservation = {
  id: string;
  startsAt: string;
  people: number;
  status: "confirmed" | "cancelled";
  createdAt: string;
  cancelledAt: string | null;
  user: Pick<ErpUser, "id" | "name" | "email">;
};
export type AdminUser = ErpUser & { createdAt: string };
export type AdminEvent = { id: string; title: string; description: string; startsAt: string; image: string | null; published: boolean };
export type AdminCategory = { id: string; name: string; slug: string };
export type AdminContact = { id: string; name: string; email: string; subject: string | null; message: string; createdAt: string; status: 'new' | 'in_progress' | 'resolved'; internalNote: string; updatedAt: string };
export type BookingPeriod = { start: string; end: string };
export type BookingWeekday = { weekday: number; periods: BookingPeriod[] };
export type BookingDateOverride = { date: string; periods: BookingPeriod[] };
export type AdminBookingSettings = {
  timezone: string; openingHour: number; closingHour: number; slotMinutes: number; capacity: number;
  minPeople: number; maxPeople: number; minNoticeMinutes: number; maxAdvanceDays: number;
  weeklySchedule: BookingWeekday[]; dateOverrides: BookingDateOverride[]; revision: number;
  serverNow: string; minDate: string; maxDate: string;
};
export type AdminSettings = { booking: AdminBookingSettings; currency: string; productImageKeys: string[] };
export type AdminActivity = { id: string; actor: { id: string; name: string }; action: string; entityType: string; entityId: string; details: Record<string, unknown>; createdAt: string };
export type AdminReport = { from: string; to: string; timezone: string; generatedAt: string; reservations: { total: number; confirmed: number; cancelled: number; confirmedPeople: number; created: number }; contacts: { total: number; new: number; inProgress: number; resolved: number }; customers: { registered: number }; events: { total: number; published: number }; catalog: { total: number; active: number }; days: { date: string; confirmed: number; cancelled: number; confirmedPeople: number }[] };
export type AdminOverview = {
  products: { total: number; active: number };
  reservations: { total: number; confirmed: number; cancelled: number; upcoming: number };
  users: { total: number; customers: number; admins: number };
  events: { total: number; published: number };
  contacts: { total: number; pending: number };
};

export function useAdminResource<T>(path: string) {
  const { request, formatError } = useErp();
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ path: string; revision: number; data: T | null; error: string } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    request<T>(path, { signal: controller.signal }).then((value) => {
      if (!controller.signal.aborted) setResult({ path, revision, data: value, error: "" });
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted) setResult({ path, revision, data: null, error: formatError(failure) });
    });
    return () => controller.abort();
  }, [path, revision, request, formatError]);
  const current = result?.path === path && result.revision === revision ? result : null;
  return { data: current?.data ?? null, loading: current === null, error: current?.error ?? "", retry: () => setRevision((value) => value + 1) };
}

/** Update time-sensitive actions while the panel remains open. */
export function useAdminClock() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

export function AdminStatus({ loading, error, retry }: { loading: boolean; error: string; retry: () => void }) {
  if (loading) return <p className="erpLoading" role="status">Cargando datos…</p>;
  if (error) return <div className="erpResourceError"><p className="erpError" role="alert">{error}</p><button className="erpButton" onClick={retry}>Reintentar</button></div>;
  return null;
}

export function AdminEmpty({ children = "Todavía no hay registros." }: { children?: React.ReactNode }) {
  return <p className="erpEmpty" role="status">{children}</p>;
}

export function adminDate(value: string): string {
  return new Intl.DateTimeFormat("es-SV", { timeZone: "America/El_Salvador", dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}
