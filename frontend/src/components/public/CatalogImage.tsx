"use client";
import Image from "next/image";
import { useState, type ReactNode } from "react";

/** A missing catalog asset never leaves a broken-image icon over the product. */
export function CatalogImage({ src, alt, sizes, fallback }: { src: string; alt: string; sizes: string; fallback: ReactNode }) {
  const [failedSource, setFailedSource] = useState<string | null>(null);
  return failedSource === src ? <>{fallback}</> : <Image src={src} alt={alt} fill sizes={sizes} className="object-cover" onError={() => setFailedSource(src)} />;
}
