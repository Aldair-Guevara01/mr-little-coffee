"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useErp } from "../integration";

const nav = [["▦", "Resumen", "/admin"], ["◇", "Reservas", "/admin/reservas"], ["☕", "Menú", "/admin/menu"], ["□", "Inventario", "/admin/inventario"], ["♙", "Clientes", "/admin/clientes"], ["☆", "Eventos", "/admin/eventos"], ["✉", "Contactos", "/admin/contactos"], ["▥", "Reportes", "/admin/reportes"], ["⚙", "Configuración", "/admin/configuracion"]];

export function AdminShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const { logout, user, formatError, logo } = useErp();
  const router = useRouter();
  useEffect(() => {
    const element = dialog.current;
    if (open) element?.showModal();
    else element?.close();
  }, [open]);
  const exit = async () => {
    setBusy(true); setError("");
    try { await logout(); router.replace("/"); }
    catch (failure) { setError(formatError(failure)); }
    finally { setBusy(false); }
  };
  const navigation = <>
    <div className="adminBrand">{logo}<span className="adminPanelLabel">Panel administrativo</span></div>
    <nav aria-label="Administración">{nav.map(([icon, label, href]) => <Link key={href} href={href} onClick={() => setOpen(false)} className={path === href ? "active" : ""} aria-current={path === href ? "page" : undefined}><span aria-hidden="true">{icon}</span>{label}</Link>)}</nav>
    <div className="adminSidebarFooter"><span>Mr. Little Coffee</span><button className="logout" onClick={() => void exit()} disabled={busy}>{busy ? "Cerrando sesión…" : "Cerrar sesión"}<span aria-hidden="true">↪</span></button>{error && <p className="adminLogoutError" role="alert">{error}</p>}</div>
  </>;
  const initials = user?.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toLocaleUpperCase("es") || "A";
  return <div className="adminShell">
    <a className="adminSkipLink" href="#admin-content">Saltar al contenido</a>
    <aside className="adminSidebar">{navigation}</aside>
    <dialog id="admin-mobile-navigation" ref={dialog} className="erpNavDialog" aria-label="Menú de administración" onCancel={() => setOpen(false)} onClick={event => { if (event.target === event.currentTarget) setOpen(false); }}>
      <div className="adminMobileSidebar"><button type="button" className="adminNavClose" onClick={() => setOpen(false)} aria-label="Cerrar menú administrativo">×</button>{navigation}</div>
    </dialog>
    <div className="adminMain"><header className="adminTopbar"><div className="adminTopbarStart"><button type="button" className="adminToggle" onClick={() => setOpen(true)} aria-label="Abrir menú administrativo" aria-controls="admin-mobile-navigation" aria-expanded={open}>☰</button><span className="adminBreadcrumb">Administración <span aria-hidden="true">/</span> <strong>{nav.find(([, , href]) => href === path)?.[1] ?? "Panel"}</strong></span></div><div className="adminTopbarEnd"><Link className="adminVisitSite" href="/">Ver sitio <span aria-hidden="true">↗</span></Link><div className="adminIdentity"><span className="adminAvatar" aria-hidden="true">{initials}</span><div><strong>{user?.name}</strong><span>Administración</span></div></div></div></header>{children}</div>
  </div>;
}
