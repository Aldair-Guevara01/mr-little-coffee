# Evaluación de calidad con Azure DevOps y SonarQube

## Estado de esta preparación

Los archivos `azure-pipelines.yml` y `sonar-project.properties` están preparados
para SonarQube Server con la extensión oficial de Azure DevOps 8.x. Azure confirma
la extensión 8.2.4 y el agente `Agente-MrLittleCoffe` online y habilitado en el pool
`Default`. El pipeline `MrLittleCoffee - Calidad SonarQube` tiene el identificador
1 y utiliza el YAML del repositorio. El acceso a la conexión y a la cola está
autorizado para ese pipeline. La ejecución 3 terminó correctamente el 3 de
noviembre de 2026: tipos, lint, pruebas, compilación, análisis y publicación
del informe aprobados. El servidor respondió con la versión 26.10.0.133078.
El quality gate devolvió `OK` y el procesamiento del análisis terminó en `SUCCESS`.

Repositorio de destino confirmado:
[MrLittleCoffee en Azure Repos](https://dev.azure.com/MrLittleCoffee/MrLittleCoffee/_git/MrLittleCoffee), rama `main`.

[Pipeline de calidad](https://dev.azure.com/MrLittleCoffee/MrLittleCoffee/_build?definitionId=1).

Si la instalación es SonarQube Cloud, debe adaptarse a sus tareas y conexión;
no son intercambiables con las tareas de SonarQube Server.

## Tecnologías del proyecto

| Área | Tecnologías verificadas en el repositorio |
| --- | --- |
| Sitio y ERP | React 18.3.1, Next.js 14.2.35, TypeScript 5.5.3 y Tailwind CSS 3.4.4 |
| Formularios | React Hook Form 7.54.2 y Zod 3.24.2 |
| API | Node.js, NestJS 11.1.8 y Express 5.1.0 |
| Persistencia | PostgreSQL y TypeORM 0.3.27, con migraciones y seed |
| Autenticación | JWT, cookies HttpOnly, bcrypt y protección CSRF |
| Pruebas | Node test runner, TypeScript y Supertest |
| Dependencias | Workspace pnpm 9.4.0: frontend, backend y ERP |

El pipeline usa Node.js 24 y el lockfile raíz. Las pruebas unitarias y la
compilación no requieren iniciar la API ni preparar una base de datos del
laboratorio. La integración con PostgreSQL es una comprobación separada.

## Código completo en Azure Repos

El repositorio debe contener las tres carpetas de código, sus configuraciones,
`pnpm-lock.yaml`, `pnpm-workspace.yaml`, scripts, ejemplos de variables y los
archivos del análisis. Debe conservarse la rama e historial existentes al
actualizar el remoto de Azure; no se necesita forzar un push.

Los archivos `.env` reales, `.local`, bases de datos, tokens, dependencias y
compilados están excluidos por `.gitignore`. Los ejemplos de entorno contienen
marcadores; las credenciales de ejecución se configuran fuera del código. Las
cuentas demo de desarrollo están documentadas y deshabilitadas por defecto;
producción rechaza activar ese modo.

## Datos necesarios del laboratorio

1. Azure Repos ya identificado: organización, proyecto y repositorio
   `MrLittleCoffee`, rama `main`.
2. SonarQube está en `http://localhost:9000` de la computadora del compañero.
   La clave confirmada es
   `MrLittleCoffee_MrLittleCoffee_ea09a177-1ff3-4aeb-9f54-fdf905cf693a`.
   La versión detectada es 26.10.0.133078. Ese localhost sirve desde el agente
   que se ejecuta en la misma computadora.
3. Pool `Default`, agente `Agente-MrLittleCoffe`, versión 5.281.1. El YAML exige
   ese agente para que localhost corresponda a la computadora del compañero.
4. Extensión oficial SonarQube Server 8.2.4 instalada. La conexión existente es
   `SonarQube-MrLittleCoffee`, con URL `http://localhost:9000` confirmada en Azure.
   La conexión está autorizada para este pipeline.

El token debe introducirse únicamente en la conexión de servicio de Azure.
No debe pegarse en chats, YAML, archivos de propiedades o comandos versionados.
Conviene limitar esa conexión al pipeline que va a utilizarla.

Si SonarQube funciona en `localhost`, el agente debe ejecutarse en esa máquina
o utilizar una dirección del servidor accesible desde su propia red. Un agente
Microsoft hospedado es otra máquina. No se deben abrir puertos públicamente ni
desactivar la validación TLS para resolver esa diferencia.

El agente debe tener su propia carpeta de trabajo, separada de la carpeta de
desarrollo y de `.local`. Java/JRE y el aprovisionamiento del scanner deben ser
compatibles con la versión real de SonarQube; no se deduce compatibilidad solo
por tener Java instalado.

## Ejecutar Azure Pipelines

1. Abrir Pipelines, crear o seleccionar el pipeline del repositorio y escoger
   el archivo `azure-pipelines.yml` de la raíz.
2. Ejecutarlo en `main` con los valores de `agentPoolName`, `agentName`,
   `sonarServiceConnection` y `sonarProjectKey`. Los valores por defecto ya
   corresponden a los recursos detectados en Azure; deben revisarse si cambia
   la computadora que aloja SonarQube.
3. Autorizar el uso de la conexión y el pool según los permisos del proyecto.
4. Revisar instalación, tipos, lint, pruebas, compilación, análisis y publicación.
5. Abrir el análisis del proyecto importado y comprobar la revisión Git, la
   fecha y la tarea de procesamiento completada.

El pipeline es manual hasta comprobar la integración. No incluye despliegues.
El quality gate se espera expresamente; si falla, el job conserva ese fallo.
Debe distinguirse una evaluación recibida con gate fallido de un fallo técnico
que impidió subir o procesar el análisis.

## Resultado verificado del laboratorio

[Ejecución 3 y artefacto sonar-quality](https://dev.azure.com/MrLittleCoffee/MrLittleCoffee/_build/results?buildId=3).
El [informe JSON original](calidad/sonar-run-3.json) contiene la evidencia exportada
por el agente. Se comprobó que el análisis
`8de8cb7a-fece-491c-a359-f675d515ef57` corresponde exactamente al commit
`cec1e583994cf18e305f2de66fd8baeaf8e827c6`.

| Métrica | Resultado observado |
| --- | --- |
| Quality gate | OK; condición `new_violations`: 0, umbral mayor que 0 |
| Bugs (`bugs`) | 4 |
| Vulnerabilidades (`vulnerabilities`) | 0 |
| Code smells (`code_smells`) | 1 |
| Deuda técnica (`sqale_index`) | 2 minutos |
| Fiabilidad (`reliability_rating`) | C (valor 3) |
| Seguridad (`security_rating`) | A (valor 1) |
| Mantenibilidad (`sqale_rating`) | A (valor 1) |
| Security hotspots | 0 |
| Duplicación de líneas | 0 % |
| Cobertura informada por SonarQube | 0 %; 1143 líneas por cubrir |
| Tamaño analizado | 102 archivos; 3451 líneas de código |

La clasificación MQR informa 5 problemas de fiabilidad, 0 de seguridad y 1 de
mantenibilidad. Sus categorías no son equivalentes al contador clásico de bugs;
el JSON conserva ambas familias. La cobertura de 0 % refleja la ausencia de
LCOV importado; las pruebas del pipeline sí se ejecutaron y aprobaron.
El gate aprobado aplica las condiciones configuradas y no elimina los hallazgos
que aparecen en la tabla.

El dashboard está en la computadora que aloja SonarQube:
`http://localhost:9000/dashboard?id=MrLittleCoffee_MrLittleCoffee_ea09a177-1ff3-4aeb-9f54-fdf905cf693a`.

## Métricas reales para el informe

Registrar el enlace del run, commit analizado, fecha, versión de SonarQube,
quality profile/gate y sus umbrales. Del análisis completado, recoger errores
de fiabilidad, vulnerabilidades, hotspots y su revisión, mantenibilidad,
deuda técnica/esfuerzo de remediación, duplicación y cobertura cuando exista.
Los nombres de las categorías dependen de la versión y el modo de SonarQube.

El pipeline publica el artefacto descargable `sonar-quality` con un informe JSON.
El colector se ejecuta en el agente, consulta las API de SonarQube en modo lectura
y conserva el identificador del análisis y la revisión Git. Antes de incluir
medidas, comprueba que el procesamiento terminó y que corresponden al mismo
análisis; las métricas ausentes se mantienen como no disponibles.
Si la conexión no permite consultar las medidas o no se completó el análisis,
el JSON registra ese estado y no presenta resultados como si fueran exitosos.
El resultado original del quality gate se conserva.

Todavía no hay un informe LCOV validado para estas pruebas. La configuración
no inventa cobertura ni elimina código para mejorar el porcentaje. Si el
laboratorio exige cobertura, habrá que generar un informe real sobre las
fuentes y comprobar sus rutas antes de añadirlo al scanner.

Que una compilación y las pruebas pasen no certifica ausencia de hallazgos
de seguridad o deuda técnica; esos resultados se obtienen del análisis real.

## Documentación oficial consultada

- [Tareas de SonarQube Server para Azure Pipelines](https://docs.sonarsource.com/sonarqube-server/analyzing-source-code/ci-integration/azure-pipelines/sonarqube-tasks)
- [Extensión oficial y versiones](https://docs.sonarsource.com/sonarqube-server/analyzing-source-code/scanners/sonarqube-extension-for-azure-devops)
- [Agentes hospedados de Microsoft](https://learn.microsoft.com/en-us/azure/devops/pipelines/agents/hosted?view=azure-devops)
- [Alcance del análisis](https://docs.sonarsource.com/sonarqube-server/project-administration/adjusting-analysis/setting-analysis-scope/setting-initial-scope)
- [Cobertura JavaScript/TypeScript](https://docs.sonarsource.com/sonarqube-server/analyzing-source-code/test-coverage/javascript-typescript-test-coverage)
