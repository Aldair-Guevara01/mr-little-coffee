# Guía de ejecución local

## Inicio y persistencia

Desde la raíz del repositorio, ejecutar `pnpm site:start`. El script prepara PostgreSQL, compila la API y el sitio, aplica las migraciones pendientes e inicia http://localhost:3000 y http://localhost:4000/api. El frontend utiliza una compilación optimizada guardada en `.next-local`.

El clúster propio del proyecto utiliza el puerto 55432. No sustituye el servicio de PostgreSQL que utiliza el puerto 5432. La base operativa `coffee_app` tiene un usuario de aplicación sin privilegios de superusuario, creación de roles o creación de bases.

La base anterior `coffee_sprints_dev` permanece archivada. También se conserva una copia previa en `.local/backups/before-operational-20261209.dump`. El catálogo de ilustración se retiró por solicitud del propietario, con otra copia previa registrada en `docs/evidence/catalog-photo-transition.json`. Las instalaciones nuevas preparan categorías, sin productos de ejemplo. Los reinicios no vuelven a sembrar productos.

`pnpm site:stop` detiene únicamente los procesos identificados por los archivos locales del proyecto. Para arrancar una compilación existente: `powershell -ExecutionPolicy Bypass -File scripts/start-local.ps1 -SkipBuild`.

## Acceso administrativo

Correo solicitado: `adminmrcoffe7@gmail.com`. La contraseña del sitio es independiente de Gmail. El acceso inicial se conserva exclusivamente en `.local/administrator-access.json`, excluido de Git. Después de iniciar sesión, se puede cambiar la contraseña desde Mi perfil; el cambio cierra las otras sesiones.

Para crear otra cuenta administrativa: `pnpm admin:setup`. Para restablecer expresamente una cuenta existente, ejecutar `powershell -ExecutionPolicy Bypass -File scripts/setup-admin.ps1 -Replace`. La terminal solicita la contraseña de forma privada. No se incluyen contraseñas administrativas en el código ni se admiten los antiguos accesos compartidos de demostración.

## Datos iniciales

En pgAdmin está registrada la conexión **Cafeteria - coffee_app**, en `127.0.0.1:55432`, con la base operativa `coffee_app`. Las tablas se encuentran en `Schemas → public → Tables`. Para consultar una tabla: clic derecho → `View/Edit Data → All Rows`; volver a ejecutar la consulta para ver cambios posteriores. La conexión utiliza un archivo de contraseña privado en `.local/pgadmin.pgpass`.

Los precios y el conteo físico inicial serán introducidos por el propietario desde el ERP. Un precio sin definir se mantiene como tal; no se convierte en una venta de importe cero. En Inventario, registrar una entrada con el conteo inicial y un motivo identificable. Se admiten entradas, salidas, mínimos y ajustes mediante movimientos; no se permiten existencias negativas.

Desde `Menú → Nuevo producto` se selecciona una foto JPG, PNG o WebP del equipo, de hasta 5 MB y 25 megapíxeles, sin animación. Se muestra una vista previa; la foto y el producto se guardan juntos al confirmar. La API decodifica el archivo, corrige su orientación, reduce su dimensión máxima a 1600 píxeles y lo convierte a WebP sin metadatos. Los archivos persisten en `.local/uploads/products`, y PostgreSQL guarda su ruta en `products.image`. Al respaldar el sistema se deben copiar tanto la base de datos como esa carpeta. Editar un producto permite conservar o sustituir su foto.

Registro y cambio de contraseña requieren un mínimo de 8 caracteres, con un máximo de 72 bytes UTF-8. El cambio de contraseña incluye un botón de ojo independiente para cada campo y sigue solicitando la contraseña actual; conserva la nueva sesión y cierra las anteriores.

Las reservas corresponden a personas y franjas horarias. No descuentan productos. La visibilidad de los productos se gestiona desde Menú. El sistema no inventa ventas, cobros ni ingresos a partir de reservas o movimientos de inventario.

## Días y horarios de reserva

En **ERP → Configuración → Editar horarios y reglas** se define el horario de lunes a domingo. Cada día puede cerrarse o dividirse en hasta cuatro períodos, por ejemplo 09:00–12:00 y 15:00–18:00. El cierre debe ser posterior a la apertura; los períodos no pueden superponerse y deben contener franjas completas de la duración elegida. El último inicio de reserva termina al cierre. Las horas utilizan formato de 24 horas; `24:00` permite cerrar a medianoche.

En **Fechas especiales** se puede cerrar un feriado o sustituir el horario de una fecha concreta. La excepción reemplaza todo el horario semanal de ese día. También se editan duración, personas por horario, tamaño del grupo y anticipación. **Guardar disponibilidad** persiste los cambios en `public.booking_settings` de `coffee_app`, los registra en la bitácora y los aplica sin reiniciar. Los valores del archivo de entorno solo inicializan la configuración cuando todavía no existe una guardada.

El ERP rechaza un cambio que deje fuera de horario una reserva confirmada, reduzca el cupo por debajo de la ocupación o cambie la duración mientras haya reservas confirmadas pendientes o en curso. La cancelación se gestiona desde Reservas con motivo y libera el cupo. Si dos administradores editan a la vez, se carga la versión vigente y se solicita revisar el cambio.

El ecommerce ofrece un calendario que habilita únicamente fechas con cupo para el número de personas elegido. No se escriben años manualmente. Los horarios y el resumen usan la fecha local del negocio; el día final del plazo incluye sus horarios de la tarde. La disponibilidad se actualiza cada minuto, al volver a la pestaña o con **Actualizar disponibilidad**, y se valida otra vez al confirmar.

## Validación

Las pruebas de integración requieren una base cuyo nombre identifique su uso de pruebas. Las pruebas del navegador crean un esquema temporal en `coffee_sprints_test`, una API en 4100 y un sitio en 3100. Las solicitudes del navegador se encaminan a esa API aislada; no escriben en la base operativa. El esquema se elimina al terminar.

```powershell
pnpm typecheck
pnpm lint
pnpm test
pnpm test:integration
pnpm test:e2e
pnpm verify:erp
```

Las comprobaciones generan evidencia en `docs/evidence`. Consultar el registro de implementación para conocer las verificaciones efectivamente ejecutadas.

## Lanzamiento posterior

Esta ejecución es local mediante HTTP. El despliegue del sprint 6 debe configurar HTTPS, dominio, secretos propios, copias automáticas, restauración comprobada y el entorno de producción de la API. La existencia de un correo Gmail no configura un servicio de envío de correos: los mensajes de contacto se reciben y gestionan dentro del ERP.
