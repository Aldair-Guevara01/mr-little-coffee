"use client";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { catalogPrice } from "../format";
import { AdminEmpty, AdminStatus, useAdminResource, type AdminProduct, type AdminCategory, type AdminSettings } from "./data";
import { Editor, FormActions, Notice, pageRows, Pagination, slugify, useAdminAction } from "./operations";

function ProductEditor({ item, categories, close, saved }: { item: AdminProduct | null; categories: AdminCategory[]; close: () => void; saved: () => void }) {
  const action = useAdminAction();
  const [name, setName] = useState(item?.name ?? "");
  const [slug, setSlug] = useState(item?.slug ?? "");
  const [photo,setPhoto]=useState<File|null>(null);
  const [preview,setPreview]=useState("");
  const [photoError,setPhotoError]=useState("");
  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview);},[preview]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const price = String(form.get("price"));
    const body = { name, slug, description: form.get("description"), categoryId: form.get("categoryId"), image: item?.image??"", label: String(form.get("label")).trim() || null, priceCents: price === "" ? null : Math.round(Number(price) * 100), displayOrder: Number(form.get("displayOrder")), active: form.has("active"), featured: form.has("featured") };
    if(photo){
      const upload=new FormData();upload.set("product",JSON.stringify(body));upload.set("photo",photo);
      if(await action.run(item?`/admin/products/${item.id}/with-photo`:"/admin/products/with-photo",upload))saved();
      return;
    }
    if(!item?.image){setPhotoError("Selecciona una foto del producto.");return;}
    if (await action.run(item ? `/admin/products/${item.id}` : "/admin/products", body, item ? "PATCH" : "POST")) saved();
  }
  return <Editor title={item ? "Editar producto" : "Nuevo producto"} close={close} busy={action.busy}><form className="erpForm" onSubmit={submit}><fieldset disabled={action.busy}><div className="erpFormGrid">
    <label>Nombre<input required maxLength={150} value={name} onChange={event => { setName(event.target.value); if (!item) setSlug(slugify(event.target.value)); }} /></label>
    <label>Identificador en el enlace<input required maxLength={120} pattern="[a-z0-9]+(-[a-z0-9]+)*" value={slug} onChange={event => setSlug(event.target.value)} /><small>Cambiarlo modifica el enlace público del producto.</small></label>
    <label>Categoría<select name="categoryId" required defaultValue={item?.category.id ?? categories[0]?.id}>{categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
    <label>Precio en USD<input name="price" type="number" min="0" max="21474836.47" step="0.01" defaultValue={item?.priceCents == null ? "" : (item.priceCents / 100).toFixed(2)} /><small>Escribe el precio real; vacío muestra «Precio no disponible» en el sitio.</small></label>
    <div className="erpPhotoField"><label htmlFor="product-photo">Foto del producto</label><input id="product-photo" type="file" accept="image/jpeg,image/png,image/webp" required={!item?.image} aria-describedby="product-photo-help" onChange={event=>{
      const file=event.target.files?.[0];setPhotoError("");action.clearError();
      if(!file){setPhoto(null);setPreview("");return;}
      if(file.size>5*1024*1024||!["image/jpeg","image/png","image/webp"].includes(file.type)){
        setPhoto(null);setPreview("");event.target.value="";setPhotoError("Selecciona una foto JPG, PNG o WebP de hasta 5 MB.");return;
      }
      setPhoto(file);setPreview(URL.createObjectURL(file));
    }} /><small id="product-photo-help">JPG, PNG o WebP, hasta 5 MB. La foto se guarda al guardar el producto.{item&&" Si no eliges otra, se conserva la actual."}</small>{(preview||item?.image.startsWith("/"))&&<Image unoptimized width={280} height={180} className="erpPhotoPreview" src={preview||item?.image||""} alt={`Vista previa de ${name||"la foto del producto"}`} />}{photoError&&<p className="erpError" role="alert">{photoError}</p>}</div>
    <label>Etiqueta<input name="label" maxLength={80} defaultValue={item?.label ?? ""} /><small>«Nuevo» permite aparecer en Novedades.</small></label>
    <label>Orden de presentación<input name="displayOrder" type="number" min="0" max="1000000" step="1" required defaultValue={item?.displayOrder ?? 0} /></label>
    <div className="erpChecks"><label><input name="active" type="checkbox" defaultChecked={item?.active ?? true} /> Visible en el menú</label><label><input name="featured" type="checkbox" defaultChecked={item?.featured ?? false} /> Destacado en Inicio</label><small className="erpMuted">Inicio muestra hasta cuatro destacados, según su orden de presentación.</small></div>
    <label className="erpSpan">Descripción<textarea name="description" required maxLength={3000} rows={4} defaultValue={item?.description ?? ""} /></label>
  </div></fieldset><FormActions {...action} close={close} label={item ? "Guardar producto" : "Crear producto"} /></form></Editor>;
}
function CategoryEditor({ item, close, saved }: { item: AdminCategory | null; close: () => void; saved: () => void }) {
  const action = useAdminAction();
  const [name, setName] = useState(item?.name ?? "");
  const [slug, setSlug] = useState(item?.slug ?? "");
  return <Editor title={item ? "Editar categoría" : "Nueva categoría"} close={close} busy={action.busy}><form className="erpForm" onSubmit={async event => { event.preventDefault(); if (await action.run(item ? `/admin/categories/${item.id}` : "/admin/categories", { name, slug }, item ? "PATCH" : "POST")) saved(); }}><fieldset disabled={action.busy}><label>Nombre<input required maxLength={100} value={name} onChange={event => { setName(event.target.value); if (!item) setSlug(slugify(event.target.value)); }} /></label><label>Identificador de categoría<input required maxLength={80} pattern="[a-z0-9]+(-[a-z0-9]+)*" value={slug} onChange={event => setSlug(event.target.value)} /><small>«novedades» está reservado para el filtro del sitio.</small></label></fieldset><FormActions {...action} close={close} /></form></Editor>;
}
export function AdminMenuTable() {
  const resource = useAdminResource<AdminProduct[]>("/admin/products");
  const categories = useAdminResource<AdminCategory[]>("/admin/categories");
  const settings = useAdminResource<AdminSettings>("/admin/settings");
  const removal = useAdminAction();
  const [search, setSearch] = useState(""), [category, setCategory] = useState(""), [status, setStatus] = useState("all");
  const [page, setPage] = useState(1), [notice, setNotice] = useState("");
  const [editor, setEditor] = useState<{ item: AdminProduct | null } | null>(null);
  const [categoryEditor, setCategoryEditor] = useState<{ item: AdminCategory | null } | null>(null);
  const [remove, setRemove] = useState<AdminCategory | null>(null);
  const items = resource.data?.filter(item => (!category || item.category.id === category) && (status === "all" || item.active === (status === "active")) && `${item.name} ${item.slug}`.toLocaleLowerCase("es").includes(search.trim().toLocaleLowerCase("es"))) ?? [];
  const saved = () => { setEditor(null); setCategoryEditor(null); resource.retry(); categories.retry(); setNotice("Cambios guardados. El menú público utiliza este catálogo."); };
  return <><Notice>{notice}</Notice><div className="adminFilters"><div className="erpActions"><button className="goldButton" disabled={!categories.data?.length || !settings.data} onClick={() => setEditor({ item: null })}>+ Nuevo producto</button><label className="erpFilter">Categoría<select value={category} onChange={event => { setCategory(event.target.value); setPage(1); }}><option value="">Todas</option>{categories.data?.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className="erpFilter">Visibilidad<select value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}><option value="all">Todos</option><option value="active">Activos</option><option value="inactive">Inactivos</option></select></label></div><label className="search"><span className="sr-only">Buscar producto</span><input placeholder="Buscar producto…" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} /></label></div><AdminStatus {...resource} /><AdminStatus {...categories} /><AdminStatus {...settings} />
    {resource.data && (items.length ? <><div className="tableWrap" tabIndex={0} role="region" aria-label="Tabla de registros"><table><thead><tr>{["Producto", "Categoría", "Visibilidad", "Destacado", "Precio", "Acciones"].map(column => <th scope="col" key={column}>{column}</th>)}</tr></thead><tbody>{pageRows(items,page).map(item => <tr key={item.id}><td><b>{item.name}</b><small className="erpSubtext">/{item.slug}</small></td><td>{item.category.name}</td><td><span className={item.active ? "status ok" : "status bad"}>{item.active ? "Activo" : "Inactivo"}</span></td><td>{item.featured ? "Sí" : "No"}</td><td>{catalogPrice(item.priceCents)}</td><td><div className="erpActions"><button className="erpButton" disabled={!categories.data || !settings.data} onClick={() => setEditor({item})} aria-label={`Editar ${item.name}`}>Editar</button>{item.active && <Link className="erpLink" href={`/menu/${item.slug}`}>Ver en el sitio ↗</Link>}</div></td></tr>)}</tbody></table></div><Pagination total={items.length} page={page} setPage={setPage} /></> : <AdminEmpty>No hay productos que coincidan con los filtros.</AdminEmpty>)}
    <details className="erpCategories"><summary>Administrar categorías ({categories.data?.length ?? 0})</summary><div className="erpActions"><button className="erpButton" onClick={() => setCategoryEditor({item:null})}>+ Nueva categoría</button></div>{categories.data?.map(item => <div key={item.id} className="erpCategoryRow"><span><b>{item.name}</b><small> /{item.slug}</small></span><div className="erpActions"><button className="erpButton" onClick={() => setCategoryEditor({item})}>Editar</button><button className="erpButton erpDanger" onClick={() => {removal.clearError();setRemove(item);}}>Eliminar</button></div></div>)}</details>
    {editor && categories.data && settings.data && <ProductEditor item={editor.item} categories={categories.data} close={() => setEditor(null)} saved={saved} />}
    {categoryEditor && <CategoryEditor item={categoryEditor.item} close={() => setCategoryEditor(null)} saved={saved} />}
    {remove && <Editor title="Eliminar categoría" close={() => setRemove(null)} busy={removal.busy}><form className="erpForm" onSubmit={async event => { event.preventDefault(); if (await removal.run(`/admin/categories/${remove.id}/remove`,{})) { setRemove(null); if (category === remove.id) setCategory(""); saved(); } }}><p>Se eliminará «{remove.name}». Solo se permite cuando no contiene productos, incluidos los inactivos.</p><FormActions {...removal} close={() => setRemove(null)} label="Eliminar categoría" /></form></Editor>}
  </>;
}
