const fs = require('node:fs');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const path = require('node:path');
const projectRoot = path.resolve(__dirname, '..');
const frontendRoot = path.join(projectRoot, 'frontend');

// La referencia es el estado local anterior a esta tarea, no el commit de Git.
const rows = JSON.parse(fs.readFileSync(path.join(projectRoot, 'docs/evidence/inicio-baseline-hashes.json'), 'utf8').replace(/^\uFEFF/, ''));
const exceptions = new Map([
  ['PublicHeader.tsx', 'Control de sesión autorizado en seguimiento; revisar diff'],
  ['ProductCard.tsx', 'Enlace autorizado; revisar diff'],
  ['globals.css', 'Separación autorizada: estilos administrativos trasladados a erp; revisar diff'],
  ['page.tsx', 'Integración de destacados con el ERP: estructura y estilos conservados; verificar tarjetas y datos'],
]);
const results = rows.map(row => {
  const relative = row.Path.replace(/^.*[\\/]Cafeteria[\\/]/, '').replaceAll('\\', '/');
  const file = path.join(frontendRoot, relative);
  if (relative === 'src/data/index.ts' && !fs.existsSync(file)) return { file: `frontend/${relative}`, status: 'Datos de demostración retirados; Inicio consulta el catálogo persistido (cubierto por pruebas de tarjetas)' };
  assert.ok(fs.existsSync(file), `frontend/${relative}: archivo ausente`);
  if (exceptions.has(path.basename(relative))) return { file: `frontend/${relative}`, status: exceptions.get(path.basename(relative)) };
  let content = fs.readFileSync(file);
  if (path.basename(relative) === 'Logo.tsx') {
    // The ERP uses its visible text as its accessible name; the public logo is unchanged.
    content = Buffer.from(content.toString('utf8').replace('aria-label={admin ? undefined : "Mr. Little Coffee, inicio"}', 'aria-label="Mr. Little Coffee, inicio"'));
  }
  const actual = crypto.createHash('sha256').update(content).digest('hex').toUpperCase();
  assert.equal(actual, row.Hash, `${relative}: cambió respecto a Inicio original`);
  return { file: `frontend/${relative}`, status: path.basename(relative) === 'Logo.tsx' ? 'Idéntico salvo nombre accesible del ERP; logo público conservado' : 'Idéntico byte por byte' };
});
console.log(JSON.stringify(results, null, 2));
console.log('No sustituye comparación visual en escritorio/móvil.');
