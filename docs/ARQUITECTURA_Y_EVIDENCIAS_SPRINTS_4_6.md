# Arquitectura y evidencias de los sprints 4 a 6

Registro del 16 de diciembre de 2026 para la demostración académica Mr. Little Coffee. Este documento continúa los sprints anteriores y relaciona el roadmap con código y comprobaciones conservadas en GitHub. Los nuevos sprints no incluyen diseño ni prototipos en Figma: la interfaz se implementó directamente en código.

## Roadmap y desglose

| Sprint | Período planificado de 2026 | Objetivo | Historias de usuario | Tareas |
| --- | --- | --- | --- | --- |
| Sprint_4 | 5–23 de octubre | Administrar | Resumen y menú; reservas y clientes; eventos y contactos | 6: tres Frontend y tres Backend |
| Sprint_5 | 26 de octubre–13 de noviembre | Optimizar | Inventario; reportes; calidad, responsive y accesibilidad | 6: tres Frontend y tres Backend |
| Sprint_6 | 16 de noviembre–18 de diciembre | Lanzar | Validación final; publicación persistente; documentación y preparación de demostración | 6: tres Frontend y tres Backend |

La jerarquía continúa como Épica → Feature → User Story → Task, con referencias `E-03`, `F-S4` a `F-S6`, `HU-S4-01` a `HU-S6-03` y `T-S4-01` a `T-S6-06`. Cada sprint reinicia su numeración de historias y tareas, como los sprints 2 y 3. Las áreas Frontend y Backend se conservan; no se agregan tareas UX/UI de Figma.

Las fechas representan el plan suministrado. La creación y resolución en Azure DevOps conserva la fecha real del registro; no se retroceden fechas de actividad, se inventan horas ni se atribuyen responsables. Las tareas se registran en el estado personalizado **Resuelto**, solicitado por el propietario. La documentación y la demostración están preparadas; no se acredita una presentación formal realizada ni aceptación de la docente. El alcance del sprint 4 evolucionó desde un panel planificado con datos simulados hacia operaciones persistidas y pruebas aisladas.

## Arquitectura implementada

```mermaid
flowchart TD
    U[Navegador: sitio público y panel /admin] --> R[Render Free: HTTPS]
    R --> N[Un proceso Node.js 22 y un puerto]
    N --> F[Next.js: frontend y paquete ERP]
    N --> A[NestJS: API REST /api]
    F --> A
    A --> O[TypeORM: reglas, transacciones y migraciones]
    O --> P[Neon Free: PostgreSQL 18 por TLS]
    P --> D[Catálogo, cuentas, sesiones, reservas e inventario]
    P --> I[product_photos: fotografías WebP en bytea]
```

El repositorio es un monorepo de pnpm con tres paquetes. `frontend/` implementa el ecommerce y las rutas de integración administrativa. `erp/` exporta páginas, componentes y estilos administrativos, montados en `/admin`; no es un servicio independiente. `backend/` contiene contratos HTTP, autenticación, reglas de negocio, consultas y persistencia. Los componentes consumen la API; el navegador no recibe la conexión ni la contraseña de PostgreSQL.

En producción, `scripts/start-production.cjs` aplica migraciones, conserva la cuenta administrativa restaurada y arranca Next.js y NestJS con un único listener. `/api` corresponde a NestJS; las demás rutas se atienden con Next.js. El mismo origen evita separar las cookies entre dos dominios. Las imágenes se validan y sirven por rutas públicas limitadas a identificadores válidos; en la nube sus bytes se almacenan en PostgreSQL porque el disco de Render Free es temporal.

El entorno local conserva su propia base y usa `localhost:3000` para el sitio y el puerto 4000 para la API. No existe sincronización automática con la base publicada de Neon. Para que una nueva alta aparezca a todos los visitantes se utiliza [el panel público](https://mr-little-coffee.onrender.com/admin).

## Tecnologías y pruebas verificables

| Área | Tecnología utilizada | Evidencia en el repositorio |
| --- | --- | --- |
| Lenguaje y organización | TypeScript, Node.js, pnpm workspaces y Git | [package.json](../package.json), [pnpm-workspace.yaml](../pnpm-workspace.yaml), [lockfile](../pnpm-lock.yaml) |
| Sitio y ERP | Next.js 16.5.1, React 19.3.1, React DOM y componentes ERP propios | [frontend/package.json](../frontend/package.json), [erp/package.json](../erp/package.json) |
| Interfaz | CSS, Tailwind CSS, tipografía y recursos de la marca; implementación directa en código | [estilos públicos](../frontend/src/app/globals.css), [estilos ERP](../erp/src/styles/admin.css), [configuración Tailwind](../frontend/tailwind.config.ts) |
| Formularios | React Hook Form, Zod y resolvers | [LoginForm](../frontend/src/components/public/LoginForm.tsx), [contratos de autenticación](../frontend/src/lib/auth-validation.ts) |
| API | NestJS 11.2.12, Express 5.3.0, DTO, class-validator, class-transformer y Swagger/OpenAPI | [backend/package.json](../backend/package.json), [app.ts](../backend/src/app.ts), [openapi.ts](../backend/src/openapi.ts) |
| Persistencia | PostgreSQL 18, TypeORM 0.3.31, driver pg, entidades y seis migraciones | [data-source.ts](../backend/src/database/data-source.ts), [entidades](../backend/src/database/entities.ts), [migraciones](../backend/src/database/migrations) |
| Seguridad | bcryptjs, jsonwebtoken, sesiones persistidas y revocables, cookies HttpOnly/Secure/SameSite, CSRF, Helmet y límites por visitante | [auth.ts](../backend/src/auth.ts), [security.ts](../backend/src/security.ts), [config.ts](../backend/src/config.ts) |
| Fechas y fotos | Luxon con America/El_Salvador; Sharp, UUID y WebP | [reservations.ts](../backend/src/reservations.ts), [booking-settings.ts](../backend/src/booking-settings.ts), [product-photos.ts](../backend/src/product-photos.ts) |
| Calidad | TypeScript, ESLint, Node test runner, Supertest y PostgreSQL aislado | [pruebas backend](../backend/test), [pruebas frontend](../frontend/tests), [scripts de pruebas](../scripts/test-integration.cjs) |
| Navegador y accesibilidad | Playwright y axe-core; escritorio y móvil | [tests/e2e](../tests/e2e), [resultados de lanzamiento](evidence/launch-e2e-results.json), [capturas](evidence/screenshots) |
| CI y análisis | Azure Pipelines, agente existente y SonarQube Server; pipeline manual con Node.js 24 | [azure-pipelines.yml](../azure-pipelines.yml), [sonar-project.properties](../sonar-project.properties), [guía de SonarQube](GUIA_SONARQUBE_AZURE.md) |
| Publicación | Render Free, Neon Free, TLS/HTTPS, variables privadas y health check | [render.yaml](../render.yaml), [arranque de producción](../scripts/start-production.cjs), [guía de publicación](DESPLIEGUE_GRATUITO.md) |

Las versiones exactas restantes están fijadas en los manifiestos y el lockfile. No se atribuye una ejecución nueva del pipeline ni un nuevo quality gate de SonarQube durante el registro de estos sprints. Una configuración de CI no constituye por sí sola un resultado de análisis ni una medida de cobertura.

## Reglas de negocio e integridad

- La sesión distingue `admin` y `customer`; cambiar la URL o el perfil no concede permisos administrativos. No se guardan tokens de sesión en localStorage.
- El catálogo público muestra únicamente productos activos. En cada entorno, el ERP y el ecommerce consultan los mismos registros de categorías, productos y eventos.
- Las reservas validan propietario, fecha, zona, horario, anticipación, personas y cupo. Las transacciones, los bloqueos y las claves de idempotencia evitan duplicaciones y sobreaforo. Cancelar libera el cupo una sola vez.
- El inventario se controla por producto. Un movimiento exige cantidad y motivo; el saldo, el movimiento y la auditoría se guardan en una transacción. No se deduce inventario a partir de reservas ni se permiten saldos negativos.
- Los reportes son operativos y exportables como CSV. No se inventan ingresos ni ventas: no hay pasarela de pago, caja, recetas ni proveedores implementados.
- Sharp verifica el contenido de las fotos, restringe formatos, tamaño y megapíxeles y produce WebP. El almacenamiento persistente de producción está en `product_photos`.
- Las copias privadas excluyen sesiones y contadores temporales. `.local`, `.env`, contraseñas, tokens y cadenas de conexión no se publican como evidencia.

## Evidencia ejecutada y límites

La [evidencia de lanzamiento](evidence/launch-validation.json) registra compilación de producción, typecheck y lint correctos, **62 pruebas unitarias**, **32 de integración** y **8 de navegador** aprobadas. Conserva también verificaciones HTTPS de páginas, archivos compilados, cuenta administrativa restaurada, registro de cliente, permisos, reserva y cancelación, carga de foto, CSRF e inicio y cierre de sesión.

El segundo despliegue verificó la persistencia de una cuenta QA, una reserva cancelada, un producto QA inactivo y los bytes de su foto. En Chrome se observaron inicio y menú, registro autorizado, perfil después de recargar, acceso y cierre de sesión. Las capturas y escenarios locales usan datos identificados de prueba. No se publican las credenciales de esas cuentas en este informe.

La auditoría de dependencias de producción registra cero vulnerabilidades conocidas; la de herramientas de desarrollo conserva **tres avisos moderados**. La accesibilidad automatizada corresponde a los componentes y recorridos cubiertos. No se certifica toda la aplicación, no se realizó una prueba de carga y no se garantiza ausencia de errores futuros.

El sitio público está en [mr-little-coffee.onrender.com](https://mr-little-coffee.onrender.com). Render Free puede suspenderse por inactividad y ambos planes tienen cuotas y carecen de SLA de disponibilidad gratuito. Los datos y fotos se conservan en Neon al sustituir el código; una reversión del código no revierte automáticamente una migración.

## Versiones de referencia en GitHub

- [c26b509: integración ERP, reservas y catálogo](https://github.com/Aldair-Guevara01/mr-little-coffee/commit/c26b509).
- [d0f4475: preparación para Render y Neon](https://github.com/Aldair-Guevara01/mr-little-coffee/commit/d0f4475).
- [9762b2e: evidencia HTTPS y persistencia verificada](https://github.com/Aldair-Guevara01/mr-little-coffee/commit/9762b2e).

Los comentarios de Azure DevOps enlazan archivos en una revisión concreta de GitHub, además de este documento. Así se distingue la evidencia de implementación de los estados administrativos del tablero.

## Registro verificado en Azure DevOps

Se crearon la [épica E-03, ID 100](https://dev.azure.com/MrLittleCoffee/MrLittleCoffee/_workitems/edit/100), tres features, nueve historias y dieciocho tareas. Las dieciocho tareas quedaron en **Resuelto**; la épica, las features y las historias usan el estado **Resolved** disponible para esos tipos. Se comprobó la jerarquía, el área, las fechas de cada iteración, los vínculos de evidencia y un comentario técnico por cada uno de los 31 elementos.

- [Sprint 4: F-S4, ID 101](https://dev.azure.com/MrLittleCoffee/MrLittleCoffee/_workitems/edit/101).
- [Sprint 5: F-S5, ID 102](https://dev.azure.com/MrLittleCoffee/MrLittleCoffee/_workitems/edit/102).
- [Sprint 6: F-S6, ID 103](https://dev.azure.com/MrLittleCoffee/MrLittleCoffee/_workitems/edit/103).

Los 55 elementos anteriores conservaron sus revisiones. El [registro de verificación](evidence/azure-sprints-4-6.json) contiene identificadores, estados, períodos y enlaces; no contiene credenciales, tokens ni datos de las cuentas del negocio.
