export type MenuCategory = "Café clásico" | "Café de especialidad" | "Bebidas frías" | "Pastelería" | "Panadería" | "Postres";
export type MenuProduct = { id: number; name: string; category: MenuCategory; description: string; image: string; label?: "Especialidad" | "Nuevo" | "Recomendado"; available: boolean; featured: boolean; ingredients?: string };
