import { DataSource } from 'typeorm';
import { Category, Product } from './entities';
import { createDataSource } from './data-source';

// Fixtures for isolated test databases only. Operational initialization creates
// categories, and the owner adds real products and photos through the ERP.
const catalog = [
  ['latte-signature', 'Latte Signature', 'cafe-de-especialidad', 'Suave espresso, leche sedosa y nuestro toque de cacao.', 'latte', 'Especialidad', true, true],
  ['croissant-de-mantequilla', 'Croissant de mantequilla', 'panaderia', 'Hojaldrado artesanal, crujiente y delicadamente dorado.', 'croissant', 'Nuevo', true, true],
  ['cold-brew-special', 'Cold Brew Special', 'bebidas-frias', 'Infusión lenta, notas de chocolate y frescura intensa.', 'cold', 'Especialidad', true, true],
  ['cheesecake-de-frutos-rojos', 'Cheesecake de frutos rojos', 'postres', 'Cremoso, delicado y terminado con frutos del bosque.', 'cake', 'Recomendado', true, true],
  ['espresso-signature', 'Espresso Signature', 'cafe-clasico', 'Intenso y aromático, nuestro café en su forma más pura.', 'espresso', null, true, false],
  ['cappuccino-italiano', 'Cappuccino Italiano', 'cafe-clasico', 'Espuma perfecta y balance delicado.', 'cappuccino', 'Especialidad', true, true],
  ['flat-white', 'Flat White', 'cafe-clasico', 'Cuerpo sedoso y dulzor natural.', 'flat', null, true, false],
  ['mocha-deluxe', 'Mocha Deluxe', 'cafe-de-especialidad', 'Chocolate belga y espresso de origen.', 'mocha', null, false, false],
  ['affogato', 'Affogato', 'cafe-de-especialidad', 'Helado de vainilla bañado en espresso.', 'affogato', null, true, false],
  ['croissant-de-almendras', 'Croissant de almendras', 'pasteleria', 'Crujiente, tostado y suavemente dulce.', 'almond', null, true, false],
  ['pan-de-masa-madre', 'Pan de masa madre', 'panaderia', 'Fermentación lenta y corteza artesanal.', 'bread', null, true, false],
  ['tarta-de-chocolate', 'Tarta de chocolate', 'postres', 'Cacao profundo y textura aterciopelada.', 'chocolate', 'Nuevo', true, false],
] as const;
const categories = [
  ['cafe-de-especialidad', 'Café de especialidad'], ['cafe-clasico', 'Café clásico'], ['panaderia', 'Panadería'], ['bebidas-frias', 'Bebidas frías'], ['postres', 'Postres'], ['pasteleria', 'Pastelería'],
] as const;
export async function seedDatabase(db: DataSource, includeSampleProducts=false) {
  if(includeSampleProducts && !/test/i.test(new URL((db.options as {url:string}).url).pathname))throw new Error('Los productos de ejemplo solo se admiten en una base de pruebas.');
  await db.transaction(async manager => {
    for (const [slug, name] of categories) await manager.createQueryBuilder().insert().into(Category).values({ slug, name }).orIgnore().execute();
    if(!includeSampleProducts)return;
    const categoryMap = new Map((await manager.getRepository(Category).find()).map(category => [category.slug, category.id]));
    for (const [index, [slug, name, category, description, image, label, active, featured]] of catalog.entries()) {
      await manager.createQueryBuilder().insert().into(Product).values({ slug, name, categoryId: categoryMap.get(category)!, description, image, label, active, featured, priceCents: null, displayOrder: index + 1 }).orIgnore().execute();
    }
  });
}
async function main() {
  if (!process.env.DATABASE_URL) throw new Error('Define DATABASE_URL en backend/.env.');
  const db = createDataSource(process.env.DATABASE_URL);
  await db.initialize();
  try { await seedDatabase(db); console.log('Categorías iniciales preparadas; no se insertan productos de ejemplo.'); }
  finally { await db.destroy(); }
}
if (require.main === module) main().catch(error => { console.error(error instanceof Error ? error.message : 'Falló el seed.'); process.exitCode = 1; });
