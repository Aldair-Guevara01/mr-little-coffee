import { MenuProduct } from "@/types";
import Link from "next/link";
import { homeProductSlugs, type CatalogProduct } from "@/lib/catalog";
import { CatalogImage } from "./CatalogImage";
const symbols: Record<string, string> = { latte: "☕", croissant: "🥐", cold: "◒", cake: "🍰", espresso: "☕", cappuccino: "♨", flat: "☕", mocha: "♨", affogato: "◉", almond: "🥐", bread: "◒", chocolate: "◆" };
export function ProductCard({ product }: { product: MenuProduct | CatalogProduct }) {
  const slug = "slug" in product ? product.slug : homeProductSlugs[product.id] ?? product.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const localImage = product.image.startsWith("/") && !product.image.startsWith("//");
  return <article className="productCard"><div className={`productVisual ${localImage ? "" : product.image}`}>{localImage ? <CatalogImage src={product.image} alt={product.name} sizes="(max-width: 760px) 90vw, 25vw" fallback={<span aria-hidden>☕</span>} /> : <span aria-hidden>{symbols[product.image] ?? "☕"}</span>}{product.label && <b>{product.label}</b>}</div><div className="productCopy"><small>{typeof product.category === "string" ? product.category : product.category.name}</small><h3>{product.name}</h3><p>{product.description}</p><Link className="textButton" href={`/menu/${slug}`}>Conocer más <span>→</span></Link></div></article>;
}
