"use client";
import { useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/api";
import type { CatalogPage } from "@/lib/catalog";
import { ProductCard } from "./ProductCard";

export function HomeFeatured() {
  const [data, setData] = useState<CatalogPage | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    api<CatalogPage>("/products?pageSize=4&sort=featured", { signal: controller.signal }).then(value => {
      if (!controller.signal.aborted) setData(value);
    }).catch((failure: unknown) => { if (!controller.signal.aborted) setError(errorMessage(failure)); });
    return () => controller.abort();
  }, [revision]);
  if (error) return <div className="col-span-full"><p role="alert">{error}</p><button className="outlineButton" onClick={() => { setError(""); setData(null); setRevision(value => value + 1); }}>Reintentar</button></div>;
  if (!data) return <p className="col-span-full" role="status">Cargando productos destacados…</p>;
  const items = data.items.filter(product => product.featured);
  if (!items.length) return <p className="col-span-full">Consulta nuestra selección en el menú completo.</p>;
  return <>{items.map(product => <ProductCard key={product.id} product={product} />)}</>;
}
