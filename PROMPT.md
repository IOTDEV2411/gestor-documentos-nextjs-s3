# Prompt del proyecto

Este fichero recoge el prompt inicial del curso y su versión mejorada para este proyecto.

> **Nota honesta:** el proyecto no se generó pegando un único prompt. Se construyó en una sesión de
> diálogo con Claude Code: primero se resolvieron las preguntas que cambian el diseño y después se
> implementó paso a paso, con aprobación del alumno en cada decisión (ver
> [`docs/uso-de-ia.md`](docs/uso-de-ia.md)). El **prompt mejorado** se escribió al final y consolida
> esas decisiones con la estructura de la skill `micropromp` del curso: sirve como especificación y
> para reconstruir el proyecto desde cero. Las reglas permanentes para agentes están en
> [`AGENTS.md`](AGENTS.md).

## 1. Prompt inicial (vídeo del curso «100 Documents Mongo RustFS Next.js»)

```text
hacer una web profesional para subir ficheros a rustfs que es un storage compatible con aws s3.
en s3 se guardaran los documentos en el bucket ia-documents.
grabaremos en mongdb metadatos clave/valor.
tambien tags asociados al contenidos.
no queremos autenticacion.
```

### Problemas de este prompt

| Problema                                                       | Riesgo                                                                   |
| -------------------------------------------------------------- | ------------------------------------------------------------------------ |
| No dice cómo llega el fichero a S3                             | La IA lo sube a través de la API: falla en Vercel (límite de 4,5 MB)     |
| Ni puertos, ni versiones, ni dónde corren MongoDB y RustFS     | Choques de puertos (había un `mongod` nativo en el 27017)                |
| «metadatos clave/valor» sin límites ni forma de buscarlos      | Claves arbitrarias como nombres de campo en MongoDB (inyección, índices) |
| No pide validación, códigos de error ni estados de la interfaz | 500 silenciosos y pantallas en blanco                                    |
| No pide tests, CI, documentación ni despliegue                 | Lo que no se pide no se hace (y la rúbrica lo evalúa)                    |
| El bucket `ia-documents` no coincide con el enunciado          | Se usa `documents`, el del enunciado y su `.env` de ejemplo              |

## 2. Prompt mejorado

```markdown
Construye un gestor documental web profesional: subir ficheros con sus metadatos, listarlos,
buscarlos, filtrarlos, editar los metadatos, descargarlos y borrarlos (fichero + metadatos).
Sin autenticación. Interfaz y mensajes en español.

## Arquitectura

- Next.js 16 (App Router) + TypeScript estricto + Tailwind CSS 4, partiendo de la plantilla de
  create-next-app. Lee node_modules/next/dist/docs/ antes de usar una API de Next.js.
- Capas: Route Handlers (app/api) → servicio (lib/documents/service.ts) → repositorio MongoDB
  (lib/documents/repository.ts) y almacén S3 (lib/s3.ts). Sin lógica en los Route Handlers.
- Los ficheros NO pasan por la API (la app se desplegará en Vercel, límite 4,5 MB por petición):
  1. POST /api/documents valida metadatos, tipo (lista blanca) y tamaño (máx. 25 MB), guarda el
     documento con status "pending" y devuelve una URL PUT prefirmada que firme Content-Type y
     Content-Length.
  2. El navegador sube el fichero directamente a S3 con esa URL (barra de progreso).
  3. POST /api/documents/:id/confirm comprueba con HeadObject que el objeto existe y mide lo
     anunciado, y pasa a "ready". Los "pending" no se listan; los de más de 1 h se limpian.
  - Descarga: GET /api/documents/:id/download → 302 a una URL GET prefirmada de 60 s con
    Content-Disposition (nombre original, también con tildes).
  - Borrado: primero S3, después MongoDB.

## Base de datos

- MongoDB con el driver nativo, conexión singleton en lib/mongodb.ts (nunca otro MongoClient).
- Documento: name, description, tags (minúsculas, sin duplicados), metadata, originalFilename,
  contentType, category, size, s3Key, status, createdAt, updatedAt.
- Metadatos personalizados clave/valor: la API los recibe como objeto { clave: valor } y se guardan
  como lista [{ key, value }] (patrón atributo) con índice { "metadata.key": 1, "metadata.value": 1 }.
  Máximo 20; claves de hasta 40 caracteres (letra o número inicial; letras, números, espacio, _ - .),
  normalizadas a minúsculas y sin repetir; valores de 1 a 200 caracteres.
- Búsqueda de texto literal (regex escapada) en nombre, descripción, fichero, etiquetas y valores de
  metadatos. Filtros: categoría, etiqueta, metadato (metaKey y metaValue exacto). Orden y paginación.

## Storage

- @aws-sdk/client-s3 + @aws-sdk/s3-request-presigner, forcePathStyle, checksums WHEN_REQUIRED.
- Local: RustFS en Docker, bucket "documents" con CORS para el origen de la app, creados al arrancar.
- Producción: Backblaze B2; solo cambian las variables de entorno.

## Infraestructura local (docker-compose.yml en la red cc)

- mongodb (mongo:8.2.12) en 127.0.0.1:27018 con usuario administrador; rustfs (rustfs/rustfs:1.0.7)
  en 127.0.0.1:10000 (API) y 10001 (consola). Versiones fijas, volúmenes con nombre, healthchecks.
- Credenciales en .env (en .gitignore) y .env.example documentado.

## API y errores

- Validación con zod. Errores { error, details? } con su código: 400, 404, 409, 413, 415, 502 y 503.
  Nunca un 500 silencioso. Endpoints: GET/POST /api/documents, GET/PATCH/DELETE /api/documents/:id,
  POST /api/documents/:id/confirm, GET /api/documents/:id/download, GET /api/tags.

## Interfaz

- Una página: formulario de subida (fichero, nombre, descripción, etiquetas, metadatos clave/valor,
  progreso) y listado con buscador, filtros, orden, paginación, edición en línea y borrado con
  confirmación. Estados explícitos de carga, error con «Reintentar», vacío y «sin resultados».
- Fondo claro, un color de acento, adaptable a móvil.

## Calidad

- Vitest: unitarios + integración (Route Handlers reales, MongoDB real, S3 simulado con
  aws-sdk-client-mock), cobertura ≥ 80 %; e2e de la API contra RustFS real; Playwright para la
  interfaz. ESLint + Prettier. GitLab CI (runner shell con tags [cloudrun], sin Docker: MongoDB
  temporal con mongodb-memory-server) que ejecute formato, lint, tests con cobertura y build.

## Documentación

- README con problema, diagrama de arquitectura (mermaid), instalación, variables, API con ejemplos
  curl reales (incluidos errores), tests, decisiones, uso de IA, despliegue y limitaciones.
- ADRs en docs/adr/, benchmark que justifique las URLs prefirmadas con números, docs/uso-de-ia.md.

## Forma de trabajar

- Antes de escribir código, pregunta lo que cambie el diseño (dónde está el repo, qué S3, si hay
  despliegue) y comprueba el entorno (versiones, puertos ocupados).
- Verifica cada paso con comandos reales; no des nada por bueno sin probarlo.
- No hagas commit ni push sin que te lo pida.
```

## 3. Qué cambió del prompt inicial al mejorado

- **Arquitectura explícita** (capas y URLs prefirmadas) en lugar de dejarla a la IA.
- **«Metadatos clave/valor» concretados:** formato en la API, forma de guardarlos, índices y límites.
- **Infraestructura** con puertos, versiones y credenciales (ver el prompt del compose en
  `docs/uso-de-ia.md`).
- **Errores, estados de la interfaz, tests, CI y documentación** pedidos de forma explícita.
- **Forma de trabajar:** preguntar antes de decidir, verificar cada paso y no hacer commit sin permiso.
