<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Gestor de documentos — reglas del proyecto para agentes de IA

Reglas para cualquier agente (Claude Code, Codex, Copilot…) que trabaje en este repositorio. Parten de
la skill `micropromp` del curso, adaptadas a lo que este proyecto hace de verdad. El _porqué_ de cada
decisión está en `docs/adr/`; la especificación completa, en `PROMPT.md`.

## Qué es

Web para subir ficheros a un almacenamiento compatible con S3 (RustFS en local) con sus metadatos en
MongoDB: nombre, descripción, etiquetas y metadatos personalizados clave/valor. Permite listar, buscar,
filtrar, editar metadatos, descargar y borrar. **Sin autenticación** (decisión del enunciado).

## Arquitectura

- Next.js 16 (App Router) con TypeScript estricto. Una sola app: interfaz + API (Route Handlers).
- Capas con dependencias en un solo sentido (ADR 0003):
  `app/api/**` (HTTP) → `lib/documents/service.ts` (lógica) → `lib/documents/repository.ts` (MongoDB) y
  `lib/s3.ts` (S3). Los Route Handlers no contienen lógica; el servicio no sabe nada de HTTP.
- Los ficheros **no pasan por la API**: subida y descarga con URLs prefirmadas (ADR 0001), en dos fases
  `pending` → `ready` con `POST /api/documents/:id/confirm` (ADR 0002).
- Nada de `middleware.ts` (en Next.js 16 es `proxy.ts`, y este proyecto no lo necesita).

## Base de datos

- MongoDB con el **driver nativo**, sin ORM. Base `documents`, colección `documents`.
- Todo acceso pasa por el singleton de `lib/mongodb.ts` (`getDb()`): **nunca** crear un `MongoClient` en
  otro sitio (ADR 0007).
- En local, MongoDB corre en Docker (`docker-compose.yml`, puerto **27018**, con usuario y contraseña de
  `.env`). El 27017 lo ocupa un `mongod` nativo del equipo: no usarlo.
- Metadatos personalizados con el patrón atributo: `metadata: [{ key, value }]` e índice
  `{ "metadata.key": 1, "metadata.value": 1 }` (ADR 0008).

## Almacenamiento (S3)

- SDK oficial `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`, a través de `lib/s3.ts`.
- Local: RustFS en Docker (API en el **10000**, consola en el 10001 `/rustfs/console/`). El bucket
  `documents` y su CORS los crea el _bootstrap_ de RustFS (`infra/rustfs/bootstrap/`); el CORS es XML
  de S3 aunque el fichero se llame `documents.json`.
- Producción: Backblaze B2 (u otro S3); solo cambian las variables de entorno (ADR 0004).
- Las URLs de subida firman `Content-Type` y `Content-Length`. Checksums del SDK en `WHEN_REQUIRED`.

## Frontend

- Server Component en `app/page.tsx`; la interactividad (subida, búsqueda, filtros, edición) en Client
  Components de `components/`, que llaman a la API **solo** a través de `lib/api-client.ts`.
- `lib/types.ts`, `lib/format.ts` y `lib/documents/validation-limits.ts` se comparten con el navegador:
  no pueden importar nada de servidor (MongoDB, S3, zod).
- Tailwind CSS 4; fondo claro, un solo color de acento (indigo), diseño adaptable a móvil.
- Toda vista con datos maneja **carga, error (con «Reintentar») y vacío** (`components/StatusViews.tsx`).
- No hay estado global ni contexto: sin usuarios no hace falta; el estado vive en `DocumentManager`.

## Reglas de código

1. Leer la guía de Next.js en `node_modules/next/dist/docs/` antes de usar una API de Next.js.
2. Validar toda entrada de la API con zod (`lib/documents/validation.ts`) y `parseOrThrow`.
3. Los errores se lanzan como clases de `lib/errors.ts` (400, 404, 409, 413, 415, 502) y
   `withErrorHandling` los convierte en `{ "error": "mensaje", "details"?: {…} }` con su código HTTP.
   Nunca un 500 silencioso: los inesperados se registran y devuelven un mensaje genérico.
4. Nada de `any`: tipos en `lib/types.ts` o junto a su módulo.
5. Variables de entorno solo a través de `lib/config.ts` (validadas). Secretos solo en `.env`; cualquier
   variable nueva se documenta en `.env.example` y en el README.
6. Textos de la interfaz y mensajes de error en español.

## Tests

- **Vitest** (no Jest: funciona con TypeScript y ESM sin configuración extra).
- `npm test`: unitarios (`tests/unit`) + integración (`tests/integration`: Route Handlers reales,
  MongoDB real en la base `documents-test`, S3 simulado con `aws-sdk-client-mock`). Es lo que corre en CI.
- `npm run test:e2e`: flujo de la API contra RustFS y MongoDB reales (base `documents-e2e`).
- `npm run test:ui`: **Playwright** en un navegador real (app en el puerto 3100, base `documents-ui`).
- Cada funcionalidad o corrección nueva llega con su test. Cobertura mínima: 80 % de líneas.

## Antes de dar un cambio por terminado

```bash
npm run typecheck && npm run lint && npm run format:check && npm test
npm run test:e2e && npm run test:ui   # con docker compose up -d --wait
npm run build                         # al terminar, no después de cada cambio
```

## Git

- Commits pequeños con mensajes claros y descriptivos; autor: el alumno, con `Co-Authored-By` si
  interviene la IA.
- Ramas para nuevas funcionalidades o correcciones; a `main` solo cuando estén completas y con el
  pipeline en verde.
- **Nunca** commit ni push sin que el alumno lo pida. Nunca subir `.env`.
