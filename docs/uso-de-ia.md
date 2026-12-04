# Uso de IA en el proyecto

Este documento recoge **cómo** se usó la IA, **qué se cambió** respecto a lo que proponían la IA, el
enunciado o el vídeo del curso, y **cómo se verificó** cada paso.

- **Herramienta:** Claude Code (modelo Claude Opus 5.5).
- **Reparto del trabajo:** la IA analizó el enunciado, propuso las decisiones y escribió el código, los
  tests y la documentación. El alumno decidió el alcance y la arquitectura en cada punto de decisión
  (URLs prefirmadas frente a subida por la API, `docker-compose` propio frente a la infraestructura
  compartida, proveedores de despliegue), revisó las propuestas y aprobó cada paso antes del siguiente.
- **Trazabilidad:** los commits generados con IA llevan `Co-Authored-By: Claude`; el autor es el alumno.

## 1. Forma de trabajo: decidir antes de generar

En lugar de pedir «haz el gestor de documentos», la sesión siguió este orden:

1. Leer el README del curso y la rúbrica, y planificar **desde el principio** tests, CI, ADRs, despliegue
   y esta sección.
2. Resolver primero las preguntas que cambian el diseño: dónde estaba el repositorio (fork en el GitLab
   del curso), qué S3 usar en local (RustFS, por indicación del curso) y si habría despliegue público
   (sí, sin cuentas previas).
3. Comprobar el entorno real antes de escribir nada: versiones de Docker y Node, y **puertos ocupados**.
   Así se descubrió un `mongod` nativo de Windows en el 27017, que habría chocado con un MongoDB en Docker.

## 2. Del prompt del curso al `docker-compose.yml` usado

El vídeo del curso (_70 Micro infra Docker_) generaba la infraestructura con Claude Haiku 4.5 y permisos
sin confirmación (`bypass permissions`), con este prompt:

```text
definir un docker compose en la red cc. Los servicios que va a tener seran postgres, mongodb 27018,
traefik 81, 444, mailhog 1027 , redis 6679, rustfs en los port 10000, 10001. Usa un .env para la
variables de entorno.
```

Revisión crítica antes de usarlo:

| Problema del prompt                                                   | Consecuencia                                  | Qué se hizo                                       |
| --------------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------- |
| Pide 6 servicios; el proyecto usa 2                                   | Ruido y recursos para nada                    | Solo `mongodb` y `rustfs`                         |
| Puertos ambiguos (¿host o contenedor? ¿«mailhog 1027» es SMTP o web?) | La IA interpreta a su manera                  | Se explicita `host:contenedor`                    |
| Sin volúmenes                                                         | Los datos se pierden al recrear el contenedor | Volúmenes con nombre (verificado con `down`/`up`) |
| Sin versiones (`latest`)                                              | El entorno cambia sin avisar                  | `mongo:8.2.12`, `rustfs/rustfs:1.0.7`             |
| Sin healthchecks                                                      | La app arranca antes que la BD                | Healthchecks + `docker compose up -d --wait`      |
| No crea el bucket ni el CORS                                          | Las URLs prefirmadas fallan en el navegador   | _Bootstrap_ de RustFS montado desde `infra/`      |
| Sin `.env.example`                                                    | Credenciales sin documentar o en el repo      | `.env.example` comentado, `.env` en `.gitignore`  |

Se **mantuvieron** las convenciones útiles: red `cc`, MongoDB en el 27018 (resuelve el choque con el
`mongod` nativo) y RustFS en el 10000/10001. Detalle en el [ADR 0005](adr/0005-infraestructura-local-docker.md).

## 3. Prompt del proyecto y reglas para agentes (`PROMPT.md`, `AGENTS.md`)

El vídeo del curso arranca el proyecto con un prompt de cinco líneas y lo mejora con una skill propia
(`micropromp`), que añade reglas de arquitectura, código, tests y git. En este proyecto:

- [`PROMPT.md`](../PROMPT.md) recoge el prompt del vídeo, sus problemas y una versión mejorada con la
  estructura de la skill. **Se escribió al final**, consolidando las decisiones tomadas en el diálogo;
  no fue la entrada única del proyecto.
- [`AGENTS.md`](../AGENTS.md) mantiene el bloque que genera Next.js 16 («This is NOT the Next.js you
  know…») y añade las reglas permanentes del proyecto. [`CLAUDE.md`](../CLAUDE.md) solo contiene
  `@AGENTS.md`, para que Claude Code cargue las mismas reglas que cualquier otro agente.
- La comparación con el prompt del vídeo detectó una funcionalidad que faltaba: los **metadatos
  clave/valor**. Se añadieron con su ADR ([0008](adr/0008-metadatos-personalizados.md)) y sus tests.

Reglas de la skill `micropromp` y qué se hizo con ellas:

| Regla de la skill                                         | En este proyecto                                                                               |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| MongoDB con driver nativo; acceso por un singleton        | ✅ `lib/mongodb.ts` (el enunciado lo llama así, no `lib/db.ts`)                                |
| MongoDB «instalado en el ordenador»                       | ⚠️ En Docker (27018): lo pide el compose del curso y el 27017 lo ocupa un `mongod` nativo      |
| AWS S3 con RustFS en Docker; crear el bucket si no existe | ✅ Bucket y CORS creados por el _bootstrap_ de RustFS                                          |
| MailHog para el correo                                    | — La app no envía correos                                                                      |
| Next.js con TypeScript; `proxy` en lugar de `middleware`  | ✅ Sin `middleware.ts` (no hace falta `proxy.ts`)                                              |
| Contexto global para el estado                            | — Sin usuarios no hay estado global; el estado vive en `DocumentManager`                       |
| `{ error }` con el código HTTP adecuado; sin `any`        | ✅ `lib/errors.ts` + `withErrorHandling`; TypeScript estricto                                  |
| Server Components leen MongoDB; Client Components, la API | ⚠️ El listado es interactivo (búsqueda, filtros), así que lo carga un Client Component vía API |
| Playwright para e2e                                       | ✅ `tests/ui` (además de los e2e de API contra RustFS)                                         |
| Jest para unitarios                                       | ⚠️ Vitest: funciona con TypeScript y ESM sin configuración extra; misma API (`describe`/`it`)  |
| TDD (tests antes que el código)                           | ⚠️ No en todo: los tests se escribieron junto a cada módulo, no siempre antes                  |
| CI que ejecute los tests                                  | ✅ `.gitlab-ci.yml`                                                                            |
| Ramas por funcionalidad y merge a `main`                  | Pendiente: se aplicará al subir el proyecto                                                    |

## 4. Propuestas rechazadas o corregidas

| #   | Propuesta (de la IA, el enunciado o el curso)                                 | Problema detectado                                                                                                                                                                                                                                | Corrección                                                                 | Verificación                                                                                                                        |
| --- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Subir el fichero a través de la API Route (enunciado)                         | Vercel limita a 4,5 MB por petición                                                                                                                                                                                                               | URLs prefirmadas + confirmación ([ADR 0001](adr/0001-urls-prefirmadas.md)) | [Benchmark](benchmark.md): 95 B por la API frente a 25 MB                                                                           |
| 2   | `S3_ENDPOINT=http://localhost:9001` (README del curso)                        | En RustFS el 9001 es la consola, no la API S3                                                                                                                                                                                                     | API en el 10000, consola en el 10001                                       | `curl` a ambos puertos; la consola está en `/rustfs/console/`                                                                       |
| 3   | CORS en formato JSON de AWS (`CORSRules`), primer borrador de la IA           | RustFS rechazó el arranque: su CLI espera otro JSON                                                                                                                                                                                               | XML estándar de S3 dentro de `documents.json`                              | Preflight con `curl`: 200 para `localhost:3000`, 403 para otro origen                                                               |
| 4   | Fechas con zona horaria fija `Europe/Madrid` (borrador de la IA)              | El alumno no está en Madrid: las horas salían desplazadas                                                                                                                                                                                         | Zona horaria del navegador                                                 | Captura de la interfaz                                                                                                              |
| 5   | `withErrorHandling` con `try/catch` genérico (borrador de la IA)              | Capturaba la señal interna de Next.js al prerenderizar `/api/tags` y la registraba como «Error inesperado»                                                                                                                                        | `unstable_rethrow(error)` antes de convertir el error                      | `npm run build` sin el aviso; tests en verde                                                                                        |
| 6   | Funciones `reset…ForTests` en `config`, `s3` y `repository`                   | Código muerto: ningún test las usaba                                                                                                                                                                                                              | Eliminadas                                                                 | Cobertura sin líneas huérfanas                                                                                                      |
| 7   | Prettier sobre todo el repositorio                                            | Reformateaba el bloque `cc:que-se-valora` del README, gestionado por el curso                                                                                                                                                                     | `README.md` en `.prettierignore`                                           | `git diff` del README vacío                                                                                                         |
| 8   | Firmar solo la URL, sin el tamaño                                             | Se podría subir un fichero distinto del validado                                                                                                                                                                                                  | Se firman `Content-Type` y `Content-Length`                                | E2E: RustFS responde 403 con otro tipo u otro tamaño                                                                                |
| 9   | Checksums CRC32 por defecto del SDK v3                                        | El navegador no los envía; varios proveedores los rechazan                                                                                                                                                                                        | `requestChecksumCalculation: "WHEN_REQUIRED"`                              | Test: la URL firmada no contiene `x-amz-checksum`                                                                                   |
| 10  | Test de interfaz: localizar la tarjeta por su título                          | Al pulsar «Editar» el título desaparece y el test fallaba                                                                                                                                                                                         | Localizar el formulario de edición                                         | El recorrido completo pasa                                                                                                          |
| 11  | MongoDB sin usuario y puertos en todas las interfaces (borrador de la IA)     | El alumno lo comparó con el vídeo del curso: cualquiera en la misma Wi-Fi podía conectarse sin contraseña                                                                                                                                         | Usuario administrador en MongoDB y puertos solo en `127.0.0.1`             | Sin credenciales: «requires authentication»; desde la IP de la red local no responde                                                |
| 12  | Filas de metadatos con `flex-1` dentro de un `<fieldset>` (borrador de la IA) | El test de Playwright no podía pulsar «×»: el `<fieldset>` no se estrecha (`min-inline-size: min-content`) y la lista tapaba el botón                                                                                                             | `min-w-0` en el `<fieldset>` y `w-0 min-w-0 flex-1` en los campos          | Captura del fallo; el test de interfaz pasa                                                                                         |
| 13  | Confirmar el borrado con `window.confirm` (borrador de la IA)                 | El alumno, probando a mano en Chrome, pulsaba «Eliminar» y no pasaba nada: el navegador puede bloquear las ventanas nativas sin avisar (y `confirm()` devuelve `false`). El test de Playwright no lo veía porque aceptaba la ventana por programa | Confirmación dentro de la tarjeta («Sí, eliminar» / «Cancelar»)            | La API de borrado respondía 204; el test de interfaz ahora prueba cancelar y confirmar, y falla si aparece cualquier ventana nativa |

## 5. Verificación

Nada se dio por bueno sin comprobarlo:

- **Tipos, lint y formato:** `npm run typecheck`, `npm run lint`, `npm run format:check`.
- **94 tests en CI** (unitarios + integración con MongoDB real y S3 simulado), ~98 % de cobertura.
- **11 tests e2e** contra RustFS y MongoDB reales (`npm run test:e2e`).
- **Recorrido en un navegador real** con Playwright (`npm run test:ui`, en `tests/ui`): subir con
  metadatos, rechazo de un `.exe` (415) y de un metadato sin valor, búsqueda, filtros por tipo,
  etiqueta y metadato, edición, descarga con el nombre original y borrado, sin errores de consola
  inesperados. Al principio era un script fuera del repositorio; se incorporó como test versionado.
- **API con `curl`:** los ejemplos del README son respuestas reales.
- **Persistencia:** `docker compose down` + `up` conserva metadatos y ficheros.
- **Build sin `.env`**, como en la CI.
