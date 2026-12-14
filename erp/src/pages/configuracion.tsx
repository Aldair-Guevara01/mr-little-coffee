"use client";
import { useState } from "react";
import Link from "next/link";
import { adminDate, AdminEmpty, AdminStatus, useAdminResource, type AdminActivity, type AdminSettings } from "../components/data";
import { AdminPage, Notice } from "../components/operations";
import { BookingSettingsEditor, BookingSettingsSummary } from "../components/BookingSettings";

const labels: Record<string, string> = {
  "product.created": "Producto creado", "product.updated": "Producto actualizado",
  "category.created": "Categoría creada", "category.updated": "Categoría actualizada", "category.removed": "Categoría eliminada",
  "event.created": "Evento creado", "event.updated": "Evento actualizado", "contact.updated": "Seguimiento de contacto",
  "reservation.cancelled": "Reserva cancelada", "inventory.moved": "Movimiento de inventario",
  "inventory.configured": "Stock mínimo actualizado", "booking.updated": "Disponibilidad de reservas actualizada",
};

export default function Configuracion() {
  const settings = useAdminResource<AdminSettings>("/admin/settings");
  const activity = useAdminResource<AdminActivity[]>("/admin/activity");
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState("");
  const rules = settings.data?.booking;
  function saved() {
    setEditing(false);
    setNotice("La disponibilidad de reservas se actualizó correctamente.");
    settings.retry();
    activity.retry();
  }
  function conflict() {
    setEditing(false);
    setNotice("Otra persona actualizó la configuración mientras editabas. Se cargó la versión vigente; revísala antes de volver a editar.");
    settings.retry();
    activity.retry();
  }
  return <AdminPage title="Configuración y actividad" eyebrow="ADMINISTRACIÓN" description="Define los días, horarios y cupos que podrán reservarse en el sitio. Consulta también el registro de cambios administrativos." actions={<Link className="erpButton" href="/perfil/configuracion">Editar mi perfil</Link>}>
    <Notice>{notice}</Notice>
    <section className="adminCard erpBookingCard" id="horarios">
      <header className="erpSectionHeader"><div><h2>Disponibilidad de reservas</h2><p>Horario semanal, cierres y reglas del negocio.</p></div>{!editing && <button type="button" className="goldButton" disabled={!rules || settings.loading} onClick={() => { setEditing(true); setNotice(""); }}>Editar horarios y reglas</button>}</header>
      <AdminStatus {...settings} />
      {rules && (editing ? <BookingSettingsEditor key={rules.revision} rules={rules} saved={saved} cancel={() => setEditing(false)} conflict={conflict} /> : <div className="erpBookingDetails"><BookingSettingsSummary rules={rules} /><p className="erpMuted">Moneda del catálogo: {settings.data?.currency}. Los cambios de disponibilidad quedan registrados en la bitácora y se aplican sin reiniciar el servicio.</p></div>)}
    </section>
    <section className="adminCard"><header className="erpSectionHeader"><div><h2>Bitácora administrativa</h2><p>Los 100 cambios más recientes.</p></div><button className="erpButton" onClick={activity.retry} disabled={activity.loading}>Actualizar</button></header><AdminStatus {...activity} />{activity.data && (activity.data.length ? <div className="tableWrap" tabIndex={0} role="region" aria-label="Tabla de registros"><table><thead><tr>{["Fecha · El Salvador", "Responsable", "Operación", "Referencia"].map(column => <th key={column} scope="col">{column}</th>)}</tr></thead><tbody>{activity.data.map(item => <tr key={item.id}><td>{adminDate(item.createdAt)}</td><td>{item.actor.name}</td><td>{labels[item.action] ?? item.action}{typeof item.details.reason === "string" && <small className="erpSubtext erpTextCell">Motivo: {item.details.reason}</small>}</td><td><span className="erpReference">{item.entityId}</span></td></tr>)}</tbody></table></div> : <AdminEmpty>Los próximos cambios del ERP aparecerán aquí.</AdminEmpty>)}</section>
  </AdminPage>;
}
