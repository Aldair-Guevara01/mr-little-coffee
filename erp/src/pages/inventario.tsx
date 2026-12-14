"use client";
import { useRef, useState } from "react";
import { AdminEmpty, AdminStatus, adminDate, useAdminResource } from "../components/data";
import { AdminPage, Editor, FormActions, Notice, Pagination, pageRows, useAdminAction } from "../components/operations";

type Stock = { id: string; name: string; slug: string; active: boolean; category: { name: string }; stockOnHand: number; reorderLevel: number; updatedAt: string | null };
type Movement = { id: string; product: { id: string; name: string }; quantity: number; balanceAfter: number; reason: string; createdAt: string; actor: { name: string } };
type History = { items: Movement[]; total: number; page: number; pageSize: number };

function StockEditor({ product, mode, close, saved }: { product: Stock; mode: "movement" | "minimum"; close: () => void; saved: () => void }) {
  const action = useAdminAction();
  const [direction, setDirection] = useState("entry");
  const [amount, setAmount] = useState("");
  const intent = useRef<{ body: string; key: string } | null>(null);
  const quantity = Number(amount) * (direction === "exit" ? -1 : 1);
  return <Editor title={mode === "movement" ? "Registrar movimiento" : "Definir stock mínimo"} close={close} busy={action.busy}>
    <form className="erpForm" onSubmit={async event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      if (mode === "minimum") {
        if (await action.run(`/admin/inventory/${product.id}`, { reorderLevel: Number(form.get("minimum")) }, "PATCH")) saved();
      } else {
        const body = { quantity, reason: String(form.get("reason")).trim() };
        const signature = JSON.stringify(body);
        if (!intent.current || intent.current.body !== signature) intent.current = { body: signature, key: crypto.randomUUID() };
        if (await action.run(`/admin/inventory/${product.id}/movements`, { ...body, idempotencyKey: intent.current.key })) saved();
      }
    }}>
      <div className="erpInventoryBalance"><span>{product.name}<small className="erpSubtext">Existencias registradas</small></span><strong>{product.stockOnHand} ud.</strong></div>
      <fieldset disabled={action.busy}>{mode === "minimum" ? <><label>Stock mínimo<input name="minimum" type="number" min="0" max="1000000" step="1" defaultValue={product.reorderLevel} required aria-describedby="minimum-help" /></label><small id="minimum-help">Se mostrará una alerta cuando las existencias lleguen a este nivel. Cero desactiva la alerta de reposición.</small></> : <>
        <div className="erpFormGrid"><label>Tipo de movimiento<select value={direction} onChange={event => setDirection(event.target.value)}><option value="entry">Entrada / ajuste positivo</option><option value="exit">Salida / ajuste negativo</option></select></label><label>Cantidad de unidades<input type="number" min="1" max="1000000" step="1" value={amount} onChange={event => setAmount(event.target.value)} required /></label></div>
        <label>Motivo<textarea name="reason" required minLength={5} maxLength={500} rows={3} placeholder="Por ejemplo: recepción de producto o ajuste por conteo físico" /></label>
        <p className="erpMuted">{amount && Number.isInteger(quantity) ? `Saldo estimado: ${product.stockOnHand + quantity} unidades. ` : ""}El saldo definitivo se valida al guardar. Los movimientos se conservan en el historial; una corrección se registra con un movimiento nuevo.</p>
      </>}</fieldset>
      <FormActions busy={action.busy} error={action.error} close={close} label={mode === "movement" ? "Registrar movimiento" : "Guardar mínimo"} />
    </form>
  </Editor>;
}

export default function Inventario() {
  const stock = useAdminResource<Stock[]>("/admin/inventory");
  const [search, setSearch] = useState("");
  const [state, setState] = useState("all");
  const [page, setPage] = useState(1);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyProduct, setHistoryProduct] = useState("");
  const history = useAdminResource<History>(`/admin/inventory/movements?page=${historyPage}&pageSize=10${historyProduct ? `&productId=${historyProduct}` : ""}`);
  const [editor, setEditor] = useState<{ product: Stock; mode: "movement" | "minimum" } | null>(null);
  const [notice, setNotice] = useState("");
  const filtered = (stock.data ?? []).filter(row => `${row.name} ${row.category.name}`.toLocaleLowerCase("es").includes(search.trim().toLocaleLowerCase("es")) && (state === "all" || state === "empty" && row.stockOnHand === 0 || state === "low" && row.reorderLevel > 0 && row.stockOnHand <= row.reorderLevel));
  const status = (row: Stock) => row.stockOnHand === 0 ? <span className="status bad">Sin existencias</span> : row.reorderLevel > 0 && row.stockOnHand <= row.reorderLevel ? <span className="status warning">Reponer</span> : <span className="status ok">Disponible</span>;
  const refresh = () => { stock.retry(); history.retry(); };
  return <AdminPage title="Inventario de productos" eyebrow="OPERACIÓN" description="Registra entradas, salidas y ajustes de existencias con su motivo y responsable." actions={<button className="erpButton" onClick={refresh} disabled={stock.loading || history.loading}>Actualizar</button>}>
    <Notice>{notice}</Notice>
    <p className="erpMuted erpInventoryIntro">Las reservas no descuentan unidades. La visibilidad de cada producto en el sitio se administra desde Menú. Registra el conteo inicial mediante una entrada antes de comenzar a controlar salidas.</p>
    <section className="adminCard" aria-label="Existencias de productos"><div className="adminFilters"><label className="search"><input aria-label="Buscar producto en inventario" placeholder="Buscar producto o categoría" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} /></label><label className="erpFilter">Existencias<select value={state} onChange={event => { setState(event.target.value); setPage(1); }}><option value="all">Todos los productos</option><option value="low">Necesitan reposición</option><option value="empty">Sin existencias</option></select></label></div>
      <AdminStatus {...stock} />{stock.data && (filtered.length ? <><div className="tableWrap" tabIndex={0} role="region" aria-label="Tabla de existencias"><table><thead><tr>{["Producto", "Existencias", "Mínimo", "Estado", "Acciones"].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead><tbody>{pageRows(filtered, page).map(row => <tr key={row.id}><td className="erpTextCell"><b>{row.name}</b><small className="erpSubtext">{row.category.name} · {row.active ? "Visible en menú" : "Oculto del menú"}</small></td><td><b>{row.stockOnHand} ud.</b></td><td>{row.reorderLevel || "Sin mínimo"}</td><td>{status(row)}</td><td><div className="erpActions"><button className="erpButton" aria-label={`Registrar movimiento de ${row.name}`} onClick={() => setEditor({ product: row, mode: "movement" })}>Movimiento</button><button className="erpButton" aria-label={`Definir stock mínimo de ${row.name}`} onClick={() => setEditor({ product: row, mode: "minimum" })}>Mínimo</button></div></td></tr>)}</tbody></table></div><Pagination total={filtered.length} page={page} setPage={setPage} /></> : <AdminEmpty>No hay productos que coincidan con los filtros.</AdminEmpty>)}
    </section>
    <section className="adminCard erpInventoryHistory"><header className="erpSectionHeader"><div><h2>Historial de movimientos</h2><p>Entradas y salidas registradas, desde las más recientes.</p></div><label className="erpFilter">Producto<select value={historyProduct} onChange={event => { setHistoryProduct(event.target.value); setHistoryPage(1); }}><option value="">Todos</option>{stock.data?.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label></header>
      <AdminStatus {...history} />{history.data && (history.data.items.length ? <><div className="tableWrap" tabIndex={0} role="region" aria-label="Historial de inventario"><table><thead><tr>{["Fecha · El Salvador", "Producto", "Movimiento", "Saldo", "Motivo y responsable"].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead><tbody>{history.data.items.map(row => <tr key={row.id}><td>{adminDate(row.createdAt)}</td><td className="erpTextCell">{row.product.name}</td><td className={row.quantity > 0 ? "erpPositive" : "erpNegative"}>{row.quantity > 0 ? "+" : ""}{row.quantity} ud.</td><td>{row.balanceAfter} ud.</td><td className="erpTextCell">{row.reason}<small className="erpSubtext">{row.actor.name}</small></td></tr>)}</tbody></table></div><Pagination total={history.data.total} page={historyPage} setPage={setHistoryPage} /></> : <AdminEmpty>Todavía no hay movimientos para esta selección.</AdminEmpty>)}
    </section>
    {editor && <StockEditor {...editor} close={() => setEditor(null)} saved={() => { setEditor(null); setNotice(editor.mode === "movement" ? "Movimiento registrado y existencias actualizadas." : "Stock mínimo actualizado."); refresh(); }} />}
  </AdminPage>;
}
