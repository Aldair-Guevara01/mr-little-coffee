# Implementación de los sprints 4 y 5

El alcance corresponde al roadmap proporcionado: sprint 4, administración; sprint 5, inventario, reportes, responsive, accesibilidad, pruebas e integración visual. El lanzamiento pertenece al sprint 6 y no se ejecuta en este trabajo. No se crean tareas en Azure DevOps durante esta implementación.

## Módulos conectados

| Módulo | Comportamiento |
| --- | --- |
| Resumen | Indicadores calculados desde los datos persistidos |
| Menú | Categorías, productos, precios opcionales, destacados y publicación |
| Reservas | Consulta, filtros y cancelación coherente con la disponibilidad pública |
| Clientes | Información del cliente y su actividad real |
| Eventos | Edición y publicación compartida con el ecommerce |
| Mensajes | Mensajes enviados desde Contacto y su estado de atención |
| Inventario | Existencias por producto, entradas, salidas, mínimos e historial paginado |
| Reportes | Datos operativos y exportación CSV; sin ingresos ficticios |
| Configuración y actividad | Horarios semanales, fechas especiales, cupos y reglas persistidas con auditoría administrativa |

## Reglas de integridad

- El catálogo público y administrativo comparten productos y categorías. El formulario permite subir fotos reales con vista previa; el servidor valida el contenido y guarda una versión optimizada. PostgreSQL conserva la ruta de la foto.
- El inventario trabaja con productos, según el alcance confirmado. No se deduce consumo a partir de reservas. El propietario introducirá precios y existencias iniciales desde el ERP.
- Los movimientos requieren cantidad entera distinta de cero y motivo. El saldo y la auditoría se actualizan en una misma transacción. Los reintentos con una misma clave no duplican movimientos; cambiar el contenido de un reintento produce conflicto.
- Los bloqueos de base de datos evitan saldos negativos bajo solicitudes simultáneas. El mínimo de reposición es configurable y no altera el saldo.
- Las cuentas antiguas de demostración quedan inhabilitadas y sus sesiones revocadas. Los eventos sembrados de demostración se retiran de la publicación al migrar instalaciones anteriores.
- Cambiar la contraseña requiere la actual, conserva únicamente la nueva sesión y revoca las anteriores. La edición del perfil no puede sustituir roles ni credenciales.

## Persistencia y seguridad

La cuarta migración agrega el inventario y la inhabilitación de cuentas antiguas. La base operativa local se llama `coffee_app`; la base anterior y su copia se conservan. La aplicación utiliza un rol de PostgreSQL sin privilegios de administración del servidor.

La autenticación utiliza sesiones persistidas, cookies y comprobación CSRF. La cuenta solicitada se aprovisiona mediante un mecanismo local privado. Los secretos permanecen fuera de Git.

Se actualizan las dependencias del sitio y la API. La adaptación a Next.js 16 incluye parámetros asíncronos, ESLint independiente y compilación explícita con webpack, siguiendo la [guía oficial](https://nextjs.org/docs/app/guides/upgrading/version-16).

## Interfaz y límites de alcance

El diseño público conserva sus estilos y recursos gráficos. Las mejoras del ERP se aplican con estilos propios: jerarquía tipográfica, espaciado, formularios, tablas desplazables, navegación móvil, estados de carga y mensajes de error. Se elimina el texto de cuentas de demostración.

Los listados administrativos generales utilizan filtrado y paginación en el cliente; el historial de inventario se pagina en el servidor. Antes de operar con grandes volúmenes conviene medir esos listados y trasladar su paginación al servidor. El alcance no incluye pasarela de pago, ventas de caja, recetas, proveedores ni correo saliente.

## Verificación

Las pruebas de integración cubren permisos, sesiones, CSRF, reservas concurrentes, migraciones, inventario concurrente, idempotencia y reversión de transacciones. Las pruebas del navegador utilizan un esquema aislado, escritorio y móvil. Los resultados ejecutados y las capturas se incorporan a `docs/evidence`; no deben confundirse con evidencia de una versión anterior.

### Resultado ejecutado el 10 de diciembre de 2026

**Registro histórico de la primera verificación.** La adaptación posterior a fotos reales retiró los 12 productos ilustrados, agregó carga de imágenes y unificó el mínimo de contraseña en 8 caracteres. El estado posterior del catálogo está en `evidence/catalog-photo-transition.json`; sus verificaciones se registran en `evidence/photo-password-verification.json`.

- Compilación de API, tipos del ERP y compilación optimizada de Next.js: correctas. ESLint sin errores ni advertencias.
- Pruebas unitarias: 55 aprobadas (4 ERP, 43 frontend, 8 API).
- Integración con PostgreSQL y HTTP: 29 aprobadas, ninguna omitida. El contador incluye dos pruebas contenedoras.
- Navegador: 6 recorridos aprobados, 3 en escritorio y 3 en móvil. Incluyen registro, reserva y cancelación, perfil, contacto, inventario, mínimos, exportación CSV, publicación y ocultación de productos, publicación de eventos y seguimiento persistido de mensajes.
- Accesibilidad automatizada del panel de configuración y navegación: ninguna infracción seria o crítica de axe en escritorio o móvil. Esta comprobación tiene ese alcance y no certifica por sí sola todas las pantallas.
- Auditoría de dependencias de producción: 0 vulnerabilidades reportadas en 322 dependencias.
- Base operativa: 4 migraciones, 13 tablas, 6 categorías, 12 productos y la cuenta administrativa solicitada. Sin precios inventados, eventos, reservas, mensajes o movimientos de pruebas.

El resumen comprobable está en [final-verification.json](evidence/final-verification.json), con los resultados del navegador en [e2e-results.json](evidence/e2e-results.json), la comprobación HTTP en [operational-http.json](evidence/operational-http.json) y el estado de PostgreSQL en [operational-database.json](evidence/operational-database.json). Las capturas de escritorio y móvil están en [screenshots](evidence/screenshots); usan cuentas y datos de prueba aislados, no representan datos cargados por el negocio. La evidencia anterior `erp-verification.json` es histórica y queda sustituida por estas verificaciones.

## Adaptación posterior a productos reales

Se registra y conecta en pgAdmin el servidor **Cafeteria - coffee_app**, con la tabla `public.products` abierta para consulta. Se retiran los 12 productos ilustrados de la base operativa después de crear una copia. Las categorías y las cuentas existentes se conservan. La inicialización operativa solo prepara categorías; los productos de ejemplo se admiten explícitamente en bases de pruebas.

El formulario de producto incorpora selección de foto desde el equipo, vista previa y sustitución al editar. Acepta JPG, PNG o WebP de hasta 5 MB. El servidor verifica y decodifica el contenido, limita su tamaño, elimina metadatos y genera un WebP con nombre aleatorio. La operación exige administración y CSRF; si la base rechaza el producto, se elimina el archivo recién creado. La entrega de fotos admite la ubicación privada `.local/uploads/products` mediante rutas públicas limitadas a sus identificadores. Las pruebas reproducen esa ubicación, además de comprobar archivos falsos, formatos no admitidos, límites y permisos.

Registro y cambio de contraseña requieren 8 caracteres como mínimo. El cambio conserva la validación de la contraseña actual, el límite de bytes y la revocación de sesiones anteriores. Cada campo dispone de su propio botón de ojo, con nombre accesible y estado de visibilidad.

La verificación posterior reúne 56 pruebas unitarias, 30 de integración (incluidas dos pruebas contenedoras) y seis escenarios de navegador con resultado final aprobado, en escritorio y móvil. La auditoría de producción reporta cero vulnerabilidades. El resultado consolidado y la procedencia de cada escenario están en [photo-password-verification.json](evidence/photo-password-verification.json). El [informe general de navegador](evidence/e2e-results.json) conserva un fallo inicial de espera de la prueba de contraseña; se corrigió la espera para contemplar las solicitudes separadas de CSRF y escritura, y se repitió el flujo completo en [ambas resoluciones](evidence/e2e-password-results.json). Los esquemas y las fotos temporales de esas ejecuciones se eliminan al terminar.

## Disponibilidad de reservas administrada desde ERP

La quinta migración incorpora `booking_settings`. La configuración del negocio se guarda en PostgreSQL con revisión para detectar ediciones simultáneas. El ERP permite abrir o cerrar cada día semanal, definir hasta cuatro períodos por día y programar cierres u horarios especiales por fecha. También permite modificar cupos, duración, tamaño de grupo y anticipación. La operación y su bitácora se confirman juntas; un error de auditoría revierte el cambio.

El calendario público reemplaza la escritura manual de fechas, que provocaba consultas con años incompletos. Una consulta por rango determina qué días tienen horarios disponibles para el grupo. Se bloquean días cerrados, completos o fuera del plazo; los enlaces antiguos o inválidos reciben una explicación sin enviar fechas erróneas al servidor. Las horas se consultan para la fecha y el grupo vigentes. Los valores usan el reloj y la zona horaria del servidor; la última fecha de anticipación incluye todo el día local.

Las reservas y las cancelaciones toman un bloqueo compartido de configuración; su edición utiliza un bloqueo exclusivo. Se mantienen los bloqueos por cupo y la idempotencia de confirmación. El cambio de horario no puede invalidar reservas confirmadas pendientes o en curso, ni reducir la capacidad por debajo de su ocupación. La duración permanece fija mientras existan reservas activas. Cancelar conserva el historial y libera el cupo una sola vez.

La validación de esta modificación se registra separadamente en `evidence/booking-verification.json`; las pruebas utilizan esquemas aislados y no generan reservas operativas. El lanzamiento y la creación de tareas en Azure siguen pendientes de la solicitud del propietario.

Resultado ejecutado: **62 pruebas unitarias, 31 de integración con PostgreSQL (incluidas dos contenedoras) y 8 recorridos de navegador aprobados**, sin omisiones. Tipos, ESLint y compilaciones de API y sitio optimizado correctos. Axe no encontró infracciones serias o críticas en el calendario ni en el resumen de configuración del ERP, en escritorio y móvil. Se inspeccionaron sus capturas y se comprobó que el esquema y los archivos de prueba se eliminaron. Windows requirió finalizar los dos servidores temporales de QA después del teardown; el informe final confirma ocho casos aprobados y ningún error. Los servicios operativos se conservaron.

La copia previa y la aplicación de la quinta migración constan en [booking-migration.json](evidence/booking-migration.json). Se preservaron las tres cuentas y el producto real existentes al migrar; no se crearon reservas operativas. La base contiene ahora 14 tablas, incluida `booking_settings`. La evidencia completa está en [booking-verification.json](evidence/booking-verification.json) y el informe de navegador en [e2e-booking-results.json](evidence/e2e-booking-results.json).
