# Publicación de la demostración

El proyecto representa un negocio ficticio. La compilación pública muestra un aviso de demostración y no solicita indexación en buscadores. La revisión local no sustituye la comprobación de la URL HTTPS una vez desplegada.

## Alojamiento seleccionado

Un servicio **Free de Render** ejecuta Next.js y NestJS en el mismo proceso y puerto. El navegador usa `/api` en el mismo origen: las cookies de sesión siguen siendo HttpOnly, Secure y SameSite=Lax. `TRUST_PROXY_HOPS=1` se utiliza exclusivamente detrás del proxy de Render.

Una base **Free de Neon** conserva los registros y las fotos. No se utiliza el PostgreSQL gratuito de Render porque expira a los 30 días. En la nube, `PRODUCT_PHOTO_STORAGE=database` guarda las imágenes WebP en `product_photos`; las carpetas locales temporales del alojamiento no guardan datos persistentes.

Render gratuito se suspende tras 15 minutos sin tráfico y puede tardar aproximadamente un minuto en atender la primera visita. Ambos proveedores imponen cuotas; no ofrecen disponibilidad garantizada en estos planes. Mantener los planes gratuitos evita activar consumo facturable. Consulta las condiciones actuales de [Render](https://render.com/docs/free) y [Neon](https://neon.com/pricing).

## Preparación

1. Conectar las cuentas del propietario de Render y Neon.
2. Crear una base de Neon en el plan gratuito y obtener su conexión TLS.
3. Guardar una copia privada con `pnpm db:backup`. El comando conserva también las fotos locales y excluye sesiones y contadores temporales. Para una base remota, proporcionar `DATABASE_URL` en el entorno; requiere herramientas PostgreSQL instaladas y `POSTGRES_BIN` si no se encuentran automáticamente.
4. Migrar el contenido existente a la base nueva, sin reemplazar una base que ya tenga datos. Importar las fotos locales a `product_photos` antes de activar almacenamiento en base de datos.
5. Compilar con `pnpm build:production` y ejecutar las comprobaciones. El arranque `pnpm start:production` aplica migraciones pendientes y prepara únicamente categorías, conservando productos, usuarios, reservas y contraseñas existentes.

## Configuración de Render

`render.yaml` fija `plan: free` y desactiva despliegues automáticos hasta comprobar la versión. El repositorio debe contener los cambios revisados.

- `DATABASE_URL`: conexión TLS de Neon, como secreto.
- `JWT_SECRET` y `CSRF_SECRET`: secretos nuevos, distintos y aleatorios. La plantilla los genera.
- `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD`: solo se necesitan para crear la primera cuenta cuando no se restaure la cuenta existente. El arranque nunca restablece una cuenta que ya exista. Retirar `ADMIN_PASSWORD` del servicio después de aprovisionarla.
- `CORS_ORIGINS`: el arranque utiliza `RENDER_EXTERNAL_URL` automáticamente. Si se configura otro dominio, indicar su origen HTTPS exacto.
- `NEXT_PUBLIC_API_URL=/api`, `NEXT_PUBLIC_DEMO_MODE=1`, `PRODUCT_PHOTO_STORAGE=database`, `COOKIE_SAME_SITE=lax` y `TRUST_PROXY_HOPS=1`.

Publicar solo después de comprobar en la URL HTTPS: salud de la API, páginas públicas, registro, inicio y cierre de sesión, reserva y cancelación, carga de foto, panel con permisos y persistencia después de reiniciar. Estos pasos usan cuentas y registros identificables de prueba.

Para comprobar localmente el servidor compartido con datos aislados, compilar primero y ejecutar en PowerShell:

```powershell
$env:E2E_SHARED_SERVER = '1'
pnpm test:e2e
Remove-Item Env:E2E_SHARED_SERVER
```

Estas pruebas utilizan exclusivamente `coffee_sprints_test`; no modifican la base operativa.

## Actualizaciones

Los cambios de menú, inventario, eventos y horarios realizados en el panel se guardan directamente en PostgreSQL. Los cambios de código se compilan, verifican y despliegan como una nueva versión. Hacer una copia antes de migraciones; los datos y las fotos permanecen en Neon al reemplazar el código. Una reversión de código no revierte por sí sola una migración de base de datos.

No trasladar `.local`, archivos `.env`, copias de seguridad ni credenciales al repositorio. Las copias privadas se guardan fuera de los directorios públicos.

## Revisión del 16 de diciembre de 2026

La compilación de producción, la comprobación de tipos y el análisis de estilo terminaron correctamente. Pasaron 62 pruebas unitarias, 32 de integración con PostgreSQL y las 8 pruebas de navegador en escritorio y móvil usando el servidor compartido y fotos persistentes. Se verificaron también el arranque real de producción, las cookies Secure/HttpOnly/SameSite, los permisos, los límites por visitante, la persistencia tras reiniciar y la restauración de una copia privada.

Se aplicaron los parches `semver@6.3.2` y `postcss-selector-parser@6.1.5`. La auditoría de dependencias de producción reporta cero vulnerabilidades conocidas. La auditoría que incluye herramientas de desarrollo conserva tres avisos moderados en `minimatch` y `glob`; sus correcciones exigen revisar versiones mayores de esas herramientas. No se declaran corregidos esos avisos.

Las cuentas del propietario están conectadas. Los datos y las fotos se restauraron en un proyecto nuevo de Neon Free y se comprobaron sus conteos, las referencias de fotos y la exclusión de sesiones. El despliegue y la validación en la URL HTTPS real siguen pendientes. Los resultados y límites de la revisión están registrados en [la evidencia de lanzamiento](evidence/launch-validation.json).
