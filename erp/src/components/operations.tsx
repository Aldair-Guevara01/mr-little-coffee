"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useErp } from "../integration";

export function AdminPage({ title, eyebrow, description, actions, children }: { title: string; eyebrow: string; description: string; actions?: ReactNode; children: ReactNode }) {
  return <main id="admin-content" className="adminContent" tabIndex={-1}><header className="adminPageTitle"><div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{description}</p></div><div className="erpActions">{actions}</div></header>{children}</main>;
}
export function Editor({ title, children, close, busy = false }: { title: string; children: ReactNode; close: () => void; busy?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => { const dialog = ref.current; dialog?.showModal(); return () => dialog?.close(); }, []);
  return <dialog ref={ref} className="erpDialog" aria-labelledby={id} onCancel={(event) => { event.preventDefault(); if (!busy) close(); }}><header><h2 id={id}>{title}</h2><button type="button" className="erpIconButton" disabled={busy} onClick={close} aria-label="Cerrar formulario">×</button></header>{children}</dialog>;
}
export function useAdminAction() {
  const { request, formatError } = useErp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [errorCode, setErrorCode] = useState<string | undefined>();
  const running = useRef(false);
  async function run(path: string, body: object | FormData, method = "POST") {
    if (running.current) return false;
    running.current = true; setBusy(true); setError(""); setErrorCode(undefined);
    try { await request(path, { method, body: body instanceof FormData ? body : JSON.stringify(body) }); return true; }
    catch (failure) {
      setError(formatError(failure));
      setErrorCode(failure && typeof failure === "object" && "code" in failure && typeof failure.code === "string" ? failure.code : undefined);
      return false;
    }
    finally { running.current = false; setBusy(false); }
  }
  return { run, busy, error, errorCode, clearError: () => { setError(""); setErrorCode(undefined); } };
}
export function FormActions({ busy, error, close, label = "Guardar cambios" }: { busy: boolean; error: string; close: () => void; label?: string }) {
  return <>{error && <p className="erpError" role="alert">{error}</p>}<footer className="erpActions"><button type="button" className="erpButton" onClick={close} disabled={busy}>Cancelar</button><button type="submit" className="goldButton" disabled={busy}>{busy ? "Guardando…" : label}</button></footer></>;
}
export function Notice({ children }: { children: ReactNode }) { return children ? <p className="erpNotice" role="status">{children}</p> : null; }
export function Pagination({ total, page, setPage, size = 10 }: { total: number; page: number; setPage: (page: number) => void; size?: number }) {
  const pages = Math.max(1, Math.ceil(total / size));
  const current = Math.min(page, pages);
  return <div className="erpPagination"><span>{total ? `${(current - 1) * size + 1}–${Math.min(current * size, total)} de ${total}` : "0 registros"}</span><div className="erpActions"><button type="button" className="erpButton" disabled={current <= 1} onClick={() => setPage(current - 1)}>Anterior</button><span>{current} / {pages}</span><button type="button" className="erpButton" disabled={current >= pages} onClick={() => setPage(current + 1)}>Siguiente</button></div></div>;
}
export function pageRows<T>(rows: T[], page: number, size = 10): T[] { return rows.slice((Math.min(page, Math.max(1, Math.ceil(rows.length / size))) - 1) * size, Math.min(page, Math.max(1, Math.ceil(rows.length / size))) * size); }
export function slugify(value: string) { return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }
export function localDateTime(value: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/El_Salvador", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(value));
  const part = (type: string) => parts.find(item => item.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}`;
}
export function reportRangeError(from: string, to: string): string {
  const parse = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
    const timestamp = Date.parse(`${value}T00:00:00Z`);
    return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value ? timestamp : NaN;
  };
  const start = parse(from), end = parse(to);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return "Selecciona una fecha inicial y una fecha final válidas.";
  if (end < start) return "La fecha final debe ser igual o posterior a la fecha inicial.";
  if ((end - start) / 86400000 > 365) return "Consulta un período de hasta 366 días, incluidos el día inicial y el final.";
  return "";
}
export function csvText(rows: (string | number)[][]) {
  return "\uFEFF" + rows.map(row => row.map(value => {
    let text = String(value);
    if (/^[\s\u0000-\u001f]*[=+@-]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
  }).join(",")).join("\r\n");
}
