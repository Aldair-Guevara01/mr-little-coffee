# ERP integrado con el ecommerce

> Registro de la primera integración. Para la configuración vigente, el retiro de cuentas de demostración y el inventario, consultar [Sprints 4 y 5](SPRINTS_4_5_IMPLEMENTACION.md) y la [guía de ejecución](GUIA_EJECUCION.md).

Implementación local del 9 de diciembre de 2026. El ERP amplía el panel previo de consulta y utiliza la misma API, sesión y base PostgreSQL que el sitio. El diseño público se conserva; los destacados de Inicio pasan a consultar el catálogo para reflejar las modificaciones administrativas.

## Referencias revisadas

Se contrastó el código existente, `REPORTE_SPRINTS_2_3.md` y la sesión de Azure DevOps abierta en Chrome. La consulta mediante credenciales Git devolvió HTTP 401; la lectura posterior en el navegador sí fue posible. No se editaron elementos de Azure.

| Referencia | Alcance comprobado | Relación con esta entrega |
| --- | --- | --- |
| [HU-S3-02, elemento 92](https://dev.azure.com/MrLittleCoffee/MrLittleCoffee/_workitems/edit/92) | Disponibilidad, reservas propias, idempotencia, cancelación antes del inicio y liberación única de cupo. Sin mesas físicas ni reprogramación. | Se conservan estas reglas y se reutiliza la cancelación en el ERP. |
| [HU-S3-03, elemento 96](https://dev.azure.com/MrLittleCoffee/MrLittleCoffee/_workitems/edit/96) | Primera versión administrativa de consulta, compartiendo sesión; Inventario, Reportes y Configuración pendientes. | Esta entrega amplía ese alcance con operaciones administrativas y reportes. No corresponde marcar las tareas antiguas como si ya incluyeran esta ampliación. |
| Elementos 97, 98 y 99, visibles en Sprint_3 | UX/UI, frontend y backend del ERP de consulta. | Son antecedentes para relacionar las nuevas historias, no identificadores de las nuevas tareas. |

## Módulos finales

| Pantalla | Operaciones disponibles | Relación con el sitio |
| --- | --- | --- |
| Resumen | Conteos reales, estados de reservas, catálogo activo, mensajes nuevos y agenda próxima. | Mismos registros persistidos. |
| Menú | Crear/editar productos y categorías, precio opcional, imagen, etiqueta, orden, destacado y visibilidad; eliminar categorías vacías. | Productos activos en menú y detalle; destacados activos en Inicio; filtro Novedades por etiqueta `Nuevo`. |
| Reservas | Filtros por cliente, fecha y estado; cancelar reservas futuras con motivo. | El perfil del cliente refleja la cancelación y la disponibilidad recupera el cupo. |
| Clientes | Consultar cuentas, roles, teléfono e historial de reservas. | Cuentas del registro público; no se cambian contraseñas, correos ni privilegios desde el panel. |
| Eventos | Crear, editar, publicar y guardar como borrador. | La agenda pública consulta solamente los publicados. |
| Contactos | Leer mensajes y guardar estado y nota interna. | El formulario público crea mensajes nuevos; las notas no salen del ERP. |
| Reportes | Período inclusivo de hasta 366 días, reservas, personas confirmadas, clientes, contactos, eventos y CSV. | Métricas derivadas de las mismas entidades, sin ingresos o ventas inexistentes. |
| Configuración | Reglas efectivas de reservas, moneda, estado del modo demo y los 100 cambios administrativos más recientes. | Consulta la configuración utilizada realmente por la API. |

Se retiraron la navegación y ruta de Inventario y sus componentes vacíos. Reportes y Configuración reemplazan sus pantallas pendientes. No se agregaron pedidos, carrito, pagos, caja, facturas, compras, proveedores, stock, asistencia ni inscripción a eventos porque el ecommerce disponible no implementa esos procesos.

## Reglas que deben mantenerse

1. Toda ruta `/api/admin/*` exige una sesión vigente y rol administrativo leído de PostgreSQL. Se conservan cookies HttpOnly, CSRF y comprobación de origen. El registro público no permite asignar roles.
2. Un producto inactivo permanece guardado y no aparece en la API pública. La baja se realiza desmarcando su visibilidad. Precio `null` significa «Precio no disponible»; cero es un precio válido. Los precios se guardan en centavos de USD.
3. Las categorías se pueden eliminar únicamente si no tienen ningún producto, incluidos los inactivos. `novedades` es un slug reservado. Los slugs son únicos; editarlos modifica los enlaces públicos y debe hacerse conscientemente.
4. Las imágenes admiten las ilustraciones existentes o rutas de archivos ya presentes bajo `/images/`. No existe un cargador de archivos ni se aceptan URLs remotas. Las imágenes de eventos son opcionales.
5. Las reservas solo tienen estados `confirmed` y `cancelled`. La administración también debe cancelar antes del inicio; exige un motivo de 5 a 500 caracteres. Se bloquea primero la franja y después la reserva. Repetir la cancelación no libera cupo ni crea actividad otra vez.
6. Los eventos mantienen el instante con zona horaria. El editor muestra y recibe hora de El Salvador. Pasar a borrador conserva el evento y lo retira de la agenda pública.
7. Los mensajes admiten `new`, `in_progress` y `resolved`; la nota interna tiene hasta 2000 caracteres. Guardar seguimiento no envía correos.
8. El reporte atribuye reservas por `starts_at` y muestra por separado cuántas se crearon por `created_at`. Contactos y nuevos clientes se cuentan por fecha de creación. Los estados se consultan en su estado actual. El catálogo es una instantánea actual, incluso con períodos históricos. Se usa una instantánea transaccional consistente y días en la zona del negocio.
9. No se equiparan reservas confirmadas con asistencia ni con ventas. El CSV escapa comillas, separadores y fórmulas de hoja de cálculo.
10. Las operaciones administrativas y su bitácora confirman o revierten juntas. La bitácora identifica actor, operación, entidad, fecha y detalles limitados; no almacena contraseñas, sesiones ni copias de los mensajes.

## Contratos administrativos

Los formularios envían el objeto editable completo tanto al crear como al guardar con `PATCH`. Las lecturas existentes mantienen sus respuestas de lista. Las listas del ERP tienen búsqueda y paginación visual; la API de administración entrega la colección completa, adecuada al volumen local actual. Para volúmenes grandes se debe añadir paginación de servidor como trabajo independiente.

| Método y ruta, con prefijo `/api/admin` | Uso | Tablas |
| --- | --- | --- |
| `GET /overview` | Resumen actual | `products`, `reservations`, `users`, `events`, `contact_messages` |
| `GET /categories` | Categorías para editar y filtrar | `categories` |
| `POST /categories`, `PATCH /categories/:id` | Crear o editar categoría | `categories`, `admin_activity` |
| `POST /categories/:id/remove` | Eliminar una categoría vacía | `categories`, `admin_activity` |
| `GET /products` | Catálogo completo con inactivos | `products`, `categories` |
| `POST /products`, `PATCH /products/:id` | Guardar producto completo | `products`, `admin_activity` |
| `GET /reservations` | Reservas y datos básicos del cliente | `reservations`, `users` |
| `POST /reservations/:id/cancel` | Cancelar con `{reason}` | `reservations`, `reservation_slots`, `admin_activity` |
| `GET /users`, `GET /users/:id` | Cuentas e historial individual | `users`, `reservations` |
| `GET /events`, `POST /events`, `PATCH /events/:id` | Agenda administrativa | `events`, `admin_activity` |
| `GET /contacts`, `PATCH /contacts/:id` | Mensajes y seguimiento | `contact_messages`, `admin_activity` |
| `GET /reports?from=YYYY-MM-DD&to=YYYY-MM-DD` | Reporte por período | Colecciones operativas, sin tablas de resultados duplicadas |
| `GET /settings` | Configuración efectiva, sin secretos | Configuración del servidor |
| `GET /activity` | Últimas 100 operaciones | `admin_activity`, `users` |

El contrato interactivo está en `http://localhost:4000/api/docs`. Las escrituras devuelven éxito después de persistir; los conflictos no se muestran como guardados.

## PostgreSQL local

Se utiliza la instalación de PostgreSQL 18 ya presente, con el clúster persistente del proyecto en `.local/pg-sprints` y escucha en `127.0.0.1:55432`. La aplicación está configurada en `backend/.env`. No se altera el servicio de PostgreSQL del puerto 5432.

| Dato | Valor |
| --- | --- |
| Base de aplicación | `coffee_sprints_dev` |
| Base de pruebas independiente | `coffee_sprints_test` |
| Usuario local del clúster | `coffee_test` |
| Contraseña local | Conservada en `.local/pg-password`; no se incluye en documentación ni Git. |
| Esquema de aplicación | `public` |
| Migraciones | Inicial, rol administrativo y `ErpOperations1730000002000` |

La migración ERP agrega `status`, `internal_note` y `updated_at` a `contact_messages`, inicializa mensajes previos como nuevos y crea `admin_activity` con referencias e índices. El resto de entidades sigue en `categories`, `products`, `events`, `users`, `sessions`, `reservation_slots`, `reservations` y `request_limits`. `synchronize` permanece deshabilitado.

Antes de aplicar la migración se guardó un respaldo completo en `.local/backups/erp-before-20261209-151403.dump`. El seed solo inserta filas faltantes y conserva las ediciones existentes. Las cuentas `admin / 1234` y `cliente / 1234` son las cuentas de demostración previas; el lanzador las habilita solo para la revisión local.

```powershell
pnpm demo
```

Abre `http://localhost:3000/login` y entra con `admin / 1234`; el destino administrativo es `/admin`. El lanzador aplica migraciones y seed, compila el backend y recarga únicamente su propio proceso API si el compilado cambió. `pnpm demo:stop` detiene los procesos del lanzador; el clúster sigue guardando los datos. La guía de ejecución contiene la opción para detener también PostgreSQL.

## Verificación

La evidencia de esta entrega se conserva en `docs/evidence/erp-verification.json`. Las pruebas de integración crean y eliminan esquemas aislados dentro de `coffee_sprints_test`; no escriben datos de ensayo en la base de aplicación.

Se verifican autorización, CSRF, integridad de la migración, publicaciones públicas, categorías referenciadas, nulabilidad de precios, seguimiento privado, cancelaciones concurrentes, reversión transaccional si falla la bitácora, límites de fechas locales, persistencia al reiniciar y contratos OpenAPI. Las pruebas de interfaz comprueban también que una tarjeta de Inicio con los datos originales produce el mismo HTML al recibir esos mismos valores desde PostgreSQL.

Resultados de la ejecución de esta entrega: 3 pruebas ERP, 39 frontend, 6 unitarias backend y 27 resultados de integración, sin fallos ni omisiones. TypeScript, lint, compilación integrada y comprobación del diff completados. Permanece la advertencia previa de Next sobre la imagen de la mascota en Inicio; se conservó ese elemento del diseño.

Se revisaron visualmente en Chrome de escritorio el acceso administrativo, el catálogo, el editor de producto y los reportes. No se completó la revisión interactiva móvil; los estilos adaptables permanecen y el nuevo formulario dispone de una columna en pantallas pequeñas. No se presenta esta revisión como una comparación visual exhaustiva de todas las rutas.

`pnpm verify:erp` repite las comprobaciones HTTP y de consistencia contra la demo local ya iniciada. Ese comando no reemplaza `pnpm test`, `pnpm test:integration`, `pnpm lint` ni `pnpm build`.

## Base para nuevas tareas de Azure DevOps

Estos códigos son propuestas locales, no IDs creados en Azure. Las nuevas tareas deben registrarse como ampliación del ERP de consulta, relacionando el antecedente 96, y conservar los antecedentes 92 y 95 para las reglas de reservas.

| Código propuesto | Historia o tarea | Criterio de aceptación verificable |
| --- | --- | --- |
| HU-ERP-01 | Administrar catálogo público | Crear/editar producto y categoría; desactivar producto lo retira del menú; Inicio refleja los destacados y sus enlaces sin rediseño. |
| T-ERP-01-FE | Formularios, filtros y estados de catálogo | Edición completa, validaciones, errores recuperables, búsqueda y paginación visual. |
| T-ERP-01-BE | Persistencia y validación de catálogo | Slugs únicos, precios en centavos o null, referencias válidas y baja segura de categorías. |
| HU-ERP-02 | Gestionar reservas de clientes | Cancelación futura con motivo; perfil refleja estado y cupo se libera exactamente una vez. |
| T-ERP-02-BE | Reutilizar cancelación transaccional | Concurrencia administrador/cliente, orden de bloqueos y rollback de capacidad probados. |
| HU-ERP-03 | Consultar clientes e historial | Búsqueda por datos de cuenta y detalle de reservas sin exponer credenciales. |
| HU-ERP-04 | Administrar agenda | Crear, modificar, publicar y pasar a borrador con el mismo instante de fecha. |
| HU-ERP-05 | Dar seguimiento a contactos | Tres estados y nota interna persistida, sin exposición pública ni envío implícito de correo. |
| HU-ERP-06 | Obtener reportes operativos | Fechas inclusivas, separación entre creación e inicio de reserva, resumen y CSV seguro. |
| HU-ERP-07 | Consultar configuración y actividad | Reglas idénticas al backend y últimas 100 acciones con responsable y fecha. |
| T-ERP-DB | Evolucionar PostgreSQL sin pérdida de datos | Migración aditiva, valores por defecto, índices, FK, respaldo y ejecución local comprobados. |
| T-ERP-QA | Verificar integración y conservar diseño | Pruebas de permisos/persistencia/concurrencia; revisión visual; registrar resultados y límites de comprobación. |
| T-ERP-CLEAN | Retirar módulos sin proceso asociado | Inventario deja de aparecer y su ruta ya no existe; Reportes y Configuración tienen funciones reales. |

Para cada historia pueden separarse tareas UX/UI, frontend, backend y QA siguiendo el formato que ya utiliza el proyecto. El reparto, puntos, fechas e iteración quedan a criterio del equipo; no se inventaron asignaciones ni se modificaron estados en Azure.
