# Mr. Little Coffee

Ecommerce y ERP conectados a una API NestJS y PostgreSQL. El panel administra el mismo catálogo, eventos, reservas y clientes que utiliza el sitio público.

## Ejecución local

Requisitos: Node.js 22.13 o posterior, pnpm 9 y PostgreSQL 18 instalado.

```powershell
pnpm install --frozen-lockfile
pnpm site:start
```

Sitio: http://localhost:3000 · ERP: http://localhost:3000/admin · API: http://localhost:4000/api

`pnpm site:stop` detiene los procesos del proyecto. `pnpm admin:setup` permite establecer una cuenta administrativa mediante una contraseña introducida de forma privada en la terminal.

La carpeta `.local` contiene configuración, credenciales, registros y copias locales; está excluida de Git. El inicio no vuelve a insertar datos de ejemplo ni restablece los cambios del ERP.

## Estructura y comprobaciones

- `frontend`: ecommerce Next.js y rutas del ERP.
- `erp`: módulos, componentes y estilos administrativos.
- `backend`: API, reglas de negocio y migraciones de PostgreSQL.
- `pnpm typecheck`, `pnpm lint`, `pnpm test`: comprobaciones estáticas y unitarias.
- `pnpm test:integration`: integración contra una base de pruebas.
- `pnpm test:e2e`: navegador de escritorio y móvil, en un esquema de pruebas aislado.
- `pnpm verify:erp`: comprobación de lectura del sitio local y su API.

Instrucciones: [Guía de ejecución](docs/GUIA_EJECUCION.md). Alcance y decisiones: [Implementación de los sprints 4 y 5](docs/SPRINTS_4_5_IMPLEMENTACION.md). El sprint 6 está publicado y su verificación HTTPS y persistencia se documentan en [la guía de despliegue](docs/DESPLIEGUE_GRATUITO.md). La [arquitectura y evidencia de los sprints 4 a 6](docs/ARQUITECTURA_Y_EVIDENCIAS_SPRINTS_4_6.md) reúne tecnologías, reglas, pruebas y límites para la demostración.
