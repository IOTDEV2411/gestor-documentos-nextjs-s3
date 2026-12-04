# 📄 Gestor de Documentos — Next.js + MongoDB + S3

[![pipeline](https://gitlab.codecrypto.academy/simeonvega24/1.1.100-documents/badges/main/pipeline.svg)](https://gitlab.codecrypto.academy/simeonvega24/1.1.100-documents/-/pipelines)
[![coverage](https://gitlab.codecrypto.academy/simeonvega24/1.1.100-documents/badges/main/coverage.svg)](https://gitlab.codecrypto.academy/simeonvega24/1.1.100-documents/-/pipelines)

Gestor documental web: **sube ficheros con sus metadatos, búscalos, edítalos, descárgalos y bórralos**.
Los ficheros se guardan en un almacenamiento de objetos compatible con S3 (RustFS en local) y sus
metadatos en MongoDB.

**Problema que resuelve:** guardar ficheros en una base de datos la hace pesada y cara; guardarlos
solo en un bucket hace imposible buscarlos. Este proyecto separa los dos mundos: **el fichero va a S3**
y **la información para encontrarlo va a MongoDB**, y la API los mantiene coherentes.

- **Demo pública:** _pendiente de despliegue (ver [Despliegue](#-despliegue))_
- **Repositorio:** <https://gitlab.codecrypto.academy/simeonvega24/1.1.100-documents>

## ✨ Funcionalidades

Las del enunciado:

- **Subir documentos** con nombre, descripción, etiquetas y **metadatos personalizados clave/valor**
  (p. ej. `cliente: ACME`), con barra de progreso.
- **Listar y buscar** por nombre, descripción, nombre del fichero, etiqueta o valor de un metadato.
- **Editar los metadatos** de un documento ya subido.
- **Descargar** el fichero original, con su nombre original (también con tildes y espacios).
- **Eliminar** el documento: fichero de S3 y metadatos de MongoDB.

Extras:

- **Filtros** por tipo de documento (PDF, imagen, hoja de cálculo…), por etiqueta (con recuento) y
  por metadato (pulsando `clave: valor` en una tarjeta).
- **Ordenación** (recientes, antiguos, nombre, tamaño) y **paginación**.
- **Validación** con mensajes claros: tipos admitidos (lista blanca), tamaño máximo (25 MB), longitudes.
- **Estados de la interfaz:** carga (esqueleto), error con «Reintentar», vacío y «sin resultados».

## 🏗️ Arquitectura

```mermaid
flowchart LR
    subgraph Navegador
        UI["Componentes React<br/>(components/)"]
        AC["lib/api-client.ts"]
    end
    subgraph "Next.js (servidor)"
        RH["Route Handlers<br/>app/api/**"]
        SV["Servicio<br/>lib/documents/service.ts"]
        RP["Repositorio<br/>lib/documents/repository.ts"]
        S3L["Almacén<br/>lib/s3.ts"]
    end
    DB[("MongoDB<br/>metadatos")]
    S3[("S3: RustFS / B2<br/>ficheros")]

    UI --> AC
    AC -- "JSON (fetch)" --> RH
    RH --> SV
    SV --> RP --> DB
    SV --> S3L -- "firma URLs, HEAD, DELETE" --> S3
    AC == "PUT / GET con URL prefirmada<br/>(el fichero no pasa por la API)" ==> S3
```

**Flujo de subida** (URLs prefirmadas, ver [ADR 0001](docs/adr/0001-urls-prefirmadas.md) y [0002](docs/adr/0002-subida-en-dos-fases.md)):

```mermaid
sequenceDiagram
    participant N as Navegador
    participant A as API (Next.js)
    participant M as MongoDB
    participant S as S3 (RustFS)
    N->>A: POST /api/documents {name, filename, contentType, size…}
    A->>A: valida (zod), tipo admitido, tamaño ≤ 25 MB
    A->>M: inserta metadatos con status "pending"
    A-->>N: 201 {document, upload: {url firmada 10 min}}
    N->>S: PUT url (Content-Type y tamaño firmados)
    S-->>N: 200
    N->>A: POST /api/documents/:id/confirm
    A->>S: HEAD objeto (¿existe? ¿tamaño correcto?)
    A->>M: status "ready"
    A-->>N: 200 documento listo
    Note over N,S: Descarga: GET /api/documents/:id/download → 302 a una URL firmada de 60 s
```

| Capa          | Tecnología                                                                              |
| ------------- | --------------------------------------------------------------------------------------- |
| Frontend      | Next.js 16.5 (App Router), React 19, Tailwind CSS 4                                     |
| Backend       | Route Handlers de Next.js, validación con zod 4                                         |
| Base de datos | MongoDB 8.2 (driver nativo, sin ORM)                                                    |
| Storage       | S3 compatible vía `@aws-sdk/client-s3` y `@aws-sdk/s3-request-presigner`                |
| Local         | Docker Compose: MongoDB + RustFS 1.0.7                                                  |
| Calidad       | Vitest + `@vitest/coverage-v8`, `aws-sdk-client-mock`, Playwright, ESLint, Prettier, GitLab CI |

### Estructura de carpetas

```
app/
  page.tsx                              # Página principal (Server Component)
  api/documents/route.ts                # GET (listar/buscar/filtrar/paginar) + POST (iniciar subida)
  api/documents/[id]/route.ts           # GET (detalle) + PATCH (editar metadatos) + DELETE (borrar)
  api/documents/[id]/confirm/route.ts   # POST (confirmar que el fichero está en S3)
  api/documents/[id]/download/route.ts  # GET (302 a URL prefirmada de descarga)
  api/tags/route.ts                     # GET (etiquetas con recuento)
components/                             # Presentación (Client Components)
  DocumentManager.tsx                   # Contenedor: filtros, página, carga de datos, avisos
  UploadForm.tsx · MetadataEditor.tsx · MetadataFields.tsx · SearchBar.tsx
  DocumentList.tsx · DocumentCard.tsx · Pagination.tsx · StatusViews.tsx
lib/
  config.ts                             # Variables de entorno validadas con zod
  errors.ts · http.ts                   # Errores con código HTTP y su traducción a respuestas
  mongodb.ts · s3.ts                    # Clientes singleton de MongoDB y S3 (firmas, HEAD, DELETE)
  documents/service.ts                  # Lógica de negocio (flujo pending → ready, borrado…)
  documents/repository.ts               # Acceso a datos (MongoDB)
  documents/validation.ts               # Esquemas zod de las entradas de la API
  documents/file-types.ts               # Tipos admitidos y su categoría
  api-client.ts · format.ts · types.ts  # Compartido con el navegador (sin dependencias de servidor)
infra/rustfs/bootstrap/                 # Bucket y CORS que RustFS crea al arrancar
tests/unit · tests/integration · tests/e2e · tests/ui (Playwright)
scripts/ci-mongo.mjs                    # MongoDB temporal para la CI
scripts/benchmark-subida.mjs            # Benchmark de la decisión de URLs prefirmadas
docs/adr/ · docs/benchmark.md · docs/uso-de-ia.md
AGENTS.md · CLAUDE.md · PROMPT.md       # Reglas para agentes de IA y prompt del proyecto
```

Las dependencias van en un solo sentido: Route Handlers → servicio → repositorio / almacén. Ver
[ADR 0003](docs/adr/0003-arquitectura-en-capas.md).

## 🚀 Instalación y ejecución local

**Requisitos:** Node.js ≥ 20.9 (probado con 24) y Docker Desktop (o Docker Engine con Compose v2).

```bash
git clone https://gitlab.codecrypto.academy/simeonvega24/1.1.100-documents.git
cd 1.1.100-documents
npm install                      # instala las dependencias (package-lock.json)
cp .env.example .env             # configuración local; los valores sirven tal cual
docker compose up -d --wait      # MongoDB (27018) + RustFS (10000 API, 10001 consola); crea el bucket y su CORS
npm run dev                      # app en http://localhost:3000
```

Abre <http://localhost:3000>. Para comprobar que la infraestructura está bien:

```bash
docker compose ps                # mongodb y rustfs deben aparecer como "healthy"
curl http://localhost:3000/api/documents
# {"items":[],"total":0,"page":1,"limit":10,"totalPages":1}
```

- **Modo producción en local:** `npm run build && npm start`.
- **Parar:** `docker compose down` (los datos se conservan en volúmenes); `docker compose down -v` los borra.
- **MongoDB con usuario:** el contenedor crea el administrador `MONGO_ROOT_USER`/`MONGO_ROOT_PASSWORD`
  de `.env` la primera vez (con el volumen vacío); `MONGODB_URI` repite esas credenciales.
- Los puertos se publican solo en `127.0.0.1`: los servicios no son accesibles desde la red local.
- Si el 27018, el 10000 o el 10001 están ocupados, cambia `MONGODB_HOST_PORT`, `RUSTFS_API_HOST_PORT`
  o `RUSTFS_CONSOLE_HOST_PORT` en `.env` (y la URL correspondiente).

### Ver los datos

Cada documento vive en dos sitios: los **metadatos** en MongoDB y el **fichero** en RustFS.

> ⚠️ La app usa el MongoDB de Docker (**puerto 27018**, con usuario), no un MongoDB instalado en el
> equipo en el 27017.

**MongoDB** (base `documents`, colección `documents`). Con valores de `.env.example`:

```bash
# Desde el terminal (--authenticationDatabase admin: el usuario administrador vive en la base admin)
docker compose exec mongodb mongosh -u admin -p mongo_password_change_me \
  --authenticationDatabase admin documents --eval "db.documents.find().toArray()"
```

```js
[
  {
    _id: ObjectId('6b12a483a101a579e7c03b9a'),
    name: 'Boleto Concierto Sonata Arctica',
    description: 'Boleto Digital para el concierto de Sonata Arctica por sus 30 años de la banda',
    tags: [ 'boleto', 'sonata' ],
    metadata: [ { key: 'año', value: '2026' } ],   // metadatos clave/valor (ADR 0008)
    originalFilename: 'ticket-72477663.pdf',
    contentType: 'application/pdf',
    category: 'pdf',
    size: 137507,
    s3Key: '6b12a483a101a579e7c03b9a/ticket-72477663.pdf',   // ruta del fichero en RustFS
    status: 'ready',
    createdAt: ISODate('2026-12-04T11:31:15.312Z'),
    updatedAt: ISODate('2026-12-04T11:31:17.190Z')
  }
]
```

Con **MongoDB Compass**, usa la cadena de `MONGODB_URI`:
`mongodb://admin:mongo_password_change_me@localhost:27018/?authSource=admin`.

**RustFS:** consola web en <http://localhost:10001/rustfs/console/> (`localhost:10001` redirige ahí),
usuario y contraseña `rustfsadmin` (`S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` de `.env`). En el
bucket `documents` hay una carpeta por documento, con el id de MongoDB, que contiene el fichero:
la ruta coincide con el campo `s3Key`.

### Variables de entorno

Todas están documentadas en [`.env.example`](.env.example). Las leen Docker Compose y Next.js.

| Variable                                         | Local (por defecto)          | Descripción                                             |
| ------------------------------------------------ | ---------------------------- | ------------------------------------------------------- |
| `MONGO_ROOT_USER` / `MONGO_ROOT_PASSWORD`        | `admin` / `mongo_password_change_me` | Administrador que crea el contenedor de MongoDB (solo local) |
| `MONGODB_URI`                                    | `mongodb://admin:…@localhost:27018/?authSource=admin` | Cadena de conexión de MongoDB (con esas credenciales) |
| `MONGODB_DB`                                     | `documents`                  | Base de datos                                           |
| `S3_ENDPOINT`                                    | `http://localhost:10000`     | API S3 (RustFS). Vacío = AWS S3                          |
| `S3_REGION` / `S3_BUCKET`                        | `us-east-1` / `documents`    | Región y bucket                                         |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY`      | `rustfsadmin` / `rustfsadmin`| Credenciales S3 (en local, también las de RustFS)       |
| `S3_FORCE_PATH_STYLE`                            | `true`                       | URLs de tipo ruta (necesario en RustFS/MinIO)           |
| `MAX_UPLOAD_MB`                                  | `25`                         | Tamaño máximo de fichero                                |
| `UPLOAD_URL_TTL_SECONDS` / `DOWNLOAD_URL_TTL_SECONDS` | `600` / `60`            | Validez de las URLs prefirmadas                         |

## 🖥️ Uso

### Pantalla principal

Una sola página con dos zonas: a la izquierda el **formulario de subida** (fichero, nombre,
descripción, etiquetas, barra de progreso); a la derecha el **listado** con buscador, filtros por tipo
y etiqueta, orden y paginación. Cada documento tiene **Descargar**, **Editar** (edición en línea de
los metadatos) y **Eliminar** (con confirmación). Pulsar una etiqueta filtra por ella.

### API

| Método   | Ruta                              | Descripción                                                    | Respuestas                  |
| -------- | --------------------------------- | -------------------------------------------------------------- | --------------------------- |
| `GET`    | `/api/documents`                  | Lista documentos listos. Query: `q`, `category`, `tag`, `metaKey` y `metaValue` (metadato), `sort` (`newest`, `oldest`, `name`, `size`), `page`, `limit` (1–50) | 200, 400                    |
| `POST`   | `/api/documents`                  | Crea el documento (`pending`) y devuelve la URL de subida      | 201, 400, 413, 415          |
| `POST`   | `/api/documents/:id/confirm`      | Comprueba el fichero en S3 y lo marca `ready`                  | 200, 400, 404, 409, 502     |
| `GET`    | `/api/documents/:id`              | Metadatos de un documento                                      | 200, 400, 404               |
| `PATCH`  | `/api/documents/:id`              | Edita `name`, `description`, `tags` y/o `metadata` (reemplaza todos) | 200, 400, 404         |
| `DELETE` | `/api/documents/:id`              | Borra el fichero de S3 y los metadatos                         | 204, 400, 404, 502          |
| `GET`    | `/api/documents/:id/download`     | Redirige (302) a una URL de descarga firmada de 60 s           | 302, 400, 404, 409          |
| `GET`    | `/api/tags`                       | Etiquetas de los documentos con su número de usos              | 200                         |

Todos los errores tienen el mismo formato: `{ "error": "mensaje", "details"?: { "campo": ["…"] } }`.
Si MongoDB no responde: **503**; si S3 falla: **502**; un error inesperado: **500** genérico (registrado
en el servidor, sin detalles internos en la respuesta).

### Ejemplo real con `curl` (flujo completo)

```bash
# 1. Iniciar la subida: metadatos + datos del fichero
curl -s -X POST http://localhost:3000/api/documents -H "Content-Type: application/json" \
  -d '{"name":"Contrato de alquiler","description":"Firmado en noviembre","tags":["contratos","hogar"],
       "metadata":{"Arrendador":"Inmobiliaria Sol","año":"2026"},
       "filename":"contrato.pdf","contentType":"application/pdf","size":31}'
```

```json
{
  "document": {
    "id": "6b12596aa5e2d0c175fbc550",
    "name": "Contrato de alquiler",
    "description": "Firmado en noviembre",
    "tags": ["contratos", "hogar"],
    "metadata": { "arrendador": "Inmobiliaria Sol", "año": "2026" },
    "originalFilename": "contrato.pdf",
    "contentType": "application/pdf",
    "category": "pdf",
    "size": 31,
    "status": "pending",
    "createdAt": "2026-12-04T06:10:50.814Z",
    "updatedAt": "2026-12-04T06:10:50.814Z"
  },
  "upload": {
    "url": "http://localhost:10000/documents/6b12596aa5e2d0c175fbc550/contrato.pdf?X-Amz-Algorithm=AWS4-HMAC-SHA256&…&X-Amz-Signature=…",
    "method": "PUT",
    "headers": { "Content-Type": "application/pdf" },
    "expiresIn": 600
  }
}
```

```bash
# 2. Subir el fichero directamente a RustFS con la URL firmada (el tipo y el tamaño deben coincidir)
curl -X PUT "<upload.url>" -H "Content-Type: application/pdf" --data-binary @contrato.pdf   # → 200

# 3. Confirmar: la API comprueba el objeto en S3 y lo marca como listo
curl -s -X POST http://localhost:3000/api/documents/6b12596aa5e2d0c175fbc550/confirm
# {"id":"6b12596aa5e2d0c175fbc550", … ,"status":"ready", …}

# 4. Buscar
curl -s "http://localhost:3000/api/documents?q=alquiler&limit=5"
# {"items":[{"id":"6b12596aa5e2d0c175fbc550","name":"Contrato de alquiler", …}],"total":1,"page":1,"limit":5,"totalPages":1}

# 4b. Filtrar por un metadato (clave y valor exacto)
curl -s "http://localhost:3000/api/documents?metaKey=arrendador&metaValue=Inmobiliaria%20Sol"
# {"items":[{"id":"6b12596aa5e2d0c175fbc550", … ,"metadata":{"arrendador":"Inmobiliaria Sol","año":"2026"}, …}],"total":1, …}

# 5. Descargar: 302 a una URL firmada de 60 s (-L la sigue)
curl -sI http://localhost:3000/api/documents/6b12596aa5e2d0c175fbc550/download | head -2
# HTTP/1.1 302 Found
# location: http://localhost:10000/documents/6b12596aa5e2d0c175fbc550/contrato.pdf?X-Amz-Algorithm=…
curl -sLOJ http://localhost:3000/api/documents/6b12596aa5e2d0c175fbc550/download                # guarda contrato.pdf

# 6. Editar las etiquetas y los metadatos (metadata reemplaza el conjunto completo)
curl -s -X PATCH http://localhost:3000/api/documents/6b12596aa5e2d0c175fbc550 \
  -H "Content-Type: application/json" \
  -d '{"tags":["contratos","hogar","2026"],"metadata":{"arrendador":"Inmobiliaria Sol","fianza":"2 meses"}}'

# 7. Borrar (fichero + metadatos)
curl -s -o /dev/null -w "%{http_code}\n" -X DELETE http://localhost:3000/api/documents/6b12596aa5e2d0c175fbc550   # 204
```

Casos de error (respuestas reales):

```bash
curl -s -X POST http://localhost:3000/api/documents -H "Content-Type: application/json" \
  -d '{"name":"Instalador","filename":"setup.exe","contentType":"application/x-msdownload","size":1024}'
# 415 {"error":"Tipo de fichero no admitido (application/x-msdownload). Se admiten PDF, imágenes, …"}

curl -s -X POST http://localhost:3000/api/documents -H "Content-Type: application/json" \
  -d '{"name":"","filename":"a.pdf","size":-1}'
# 400 {"error":"El nombre es obligatorio","details":{"name":["El nombre es obligatorio"],"size":["El fichero está vacío"]}}

curl -s "http://localhost:3000/api/documents?limit=500&category=video"
# 400 {"error":"Categoría no válida (pdf, image, document, spreadsheet, presentation, text, archive)", "details":{…}}

curl -s -X POST http://localhost:3000/api/documents -H "Content-Type: application/json" \
  -d '{"name":"Factura","filename":"f.pdf","size":10,"metadata":{"Cliente":"A","cliente":"B"}}'
# 400 {"error":"Clave de metadatos repetida: \"cliente\"","details":{"metadata.cliente":["Clave de metadatos repetida: \"cliente\""]}}

curl -s http://localhost:3000/api/documents/000000000000000000000000
# 404 {"error":"Documento no encontrado"}
```

## ✅ Tests y verificación

```bash
npm test                 # unitarios + integración (MongoDB de docker compose, S3 simulado)
npm run test:coverage    # lo mismo con informe de cobertura (coverage/index.html)
npm run test:e2e         # flujo completo contra RustFS y MongoDB reales (docker compose up -d --wait)
npm run test:ui          # interfaz en un navegador real con Playwright (ver nota abajo)
npm run lint             # ESLint (config de Next.js + Prettier)
npm run format:check     # Prettier
npm run typecheck        # TypeScript estricto
npm run bench            # benchmark de subida (app arrancada con npm start)
```

| Nivel       | Carpeta              | Tests | Qué cubre                                                                 |
| ----------- | -------------------- | ----: | ------------------------------------------------------------------------- |
| Unitarios   | `tests/unit`         |    59 | Validación (incluidos los metadatos), tipos de fichero, formato, configuración, errores, cliente de la API |
| Integración | `tests/integration`  |    35 | Todos los endpoints y códigos de error; MongoDB real, S3 simulado          |
| E2E         | `tests/e2e`          |    11 | Firmar → subir a RustFS → confirmar → filtrar por metadato → descargar → editar → borrar; la firma rechaza otro tipo o tamaño (403) |
| Interfaz    | `tests/ui`           |     1 | Recorrido completo en Chromium: vacío → subir con metadatos → rechazo de `.exe` (415) y de un metadato sin valor → buscar → filtros → editar → descargar → borrar |

**Cobertura** (CI, `npm run test:ci`): **98,1 % de líneas** · 95,8 % de ramas · 95,1 % de funciones
(umbral mínimo exigido: 80 % de líneas). El badge de arriba muestra el valor del último pipeline.

Los tests de integración usan la base `documents-test` (los e2e, `documents-e2e`), que se vacía antes
de cada test; nunca tocan los datos de desarrollo.

**Tests de interfaz (Playwright):** la primera vez, `npx playwright install chromium` (o usa un navegador
ya instalado con `PLAYWRIGHT_CHANNEL=msedge` o `chrome`). `npm run test:ui` compila la app y la arranca
en el puerto **3100** con la base `documents-ui`, que vacía al empezar, así que no toca tus documentos.
Si falla, el informe con capturas y traza queda en `playwright-report/` (`npx playwright show-report`).

### Integración continua

[`.gitlab-ci.yml`](.gitlab-ci.yml) ejecuta en cada push: `npm ci` → `format:check` → `lint` →
`test:ci` (tests con cobertura sobre un MongoDB temporal) → `build`. El runner del curso no tiene
Docker, así que MongoDB se descarga y arranca dentro del job ([`scripts/ci-mongo.mjs`](scripts/ci-mongo.mjs))
y S3 está simulado; los e2e contra RustFS se ejecutan en local.

## 🧭 Decisiones

Cada decisión tiene su ADR en [`docs/adr/`](docs/adr/README.md). Los trade-offs principales:

1. **URLs prefirmadas en lugar de subir el fichero por la API** ([ADR 0001](docs/adr/0001-urls-prefirmadas.md)).
   Vercel corta las peticiones de más de 4,5 MB. Medido ([benchmark](docs/benchmark.md)): con URL
   prefirmada la API procesa **≈95 bytes y 50–60 ms** tanto para 1 MB como para 25 MB, mientras que a
   través del servidor retiene el fichero entero (25 MB) y tarda más (559 ms frente a 401 ms con 25 MB).
   **Coste:** CORS en el bucket y una subida en tres pasos.
2. **Subida en dos fases con estado `pending`** ([ADR 0002](docs/adr/0002-subida-en-dos-fases.md)). El
   listado nunca muestra documentos sin fichero y las subidas abandonadas se limpian solas.
   **Coste:** un endpoint más (`/confirm`) y una limpieza oportunista en lugar de inmediata.
3. **Borrar primero en S3 y después en MongoDB.** Si S3 falla, el documento sigue visible y se puede
   reintentar (502); al revés quedaría un fichero huérfano e invisible.
4. **RustFS en local y Backblaze B2 en producción** ([ADR 0004](docs/adr/0004-rustfs-local-b2-produccion.md)):
   el mismo código, solo cambian las variables de entorno.
5. **`docker-compose.yml` propio y mínimo** frente a la infraestructura compartida del curso
   ([ADR 0005](docs/adr/0005-infraestructura-local-docker.md)).
6. **Cuatro niveles de tests** porque la CI no tiene Docker ni navegador ([ADR 0006](docs/adr/0006-estrategia-de-tests.md)).
7. **Clientes singleton** de MongoDB y S3 ([ADR 0007](docs/adr/0007-conexiones-singleton.md)).
8. **Metadatos clave/valor como lista de pares** (patrón atributo) en lugar de campos con el nombre que
   elija el usuario ([ADR 0008](docs/adr/0008-metadatos-personalizados.md)): un solo índice sirve para
   cualquier clave. **Coste:** la API (objeto) y MongoDB (lista) usan formas distintas.

## 🤖 Uso de IA

El proyecto se desarrolló con Claude Code. El detalle está en [`docs/uso-de-ia.md`](docs/uso-de-ia.md):
cómo se pasó de los prompts del curso (el del proyecto y el de `docker-compose.yml`) a las versiones
usadas, qué reglas de la skill `micropromp` se adoptaron, y una tabla con **13 propuestas rechazadas o
corregidas** (de la IA, del enunciado o del curso), con el problema, la corrección y cómo se verificó.

- [`PROMPT.md`](PROMPT.md): el prompt inicial del curso, sus problemas y la versión mejorada.
- [`AGENTS.md`](AGENTS.md) (y [`CLAUDE.md`](CLAUDE.md), que lo importa): las reglas del proyecto para
  cualquier agente de IA (arquitectura, base de datos, storage, código, tests, git).

Algunos ejemplos de correcciones:

- La subida por la API del enunciado se sustituyó por URLs prefirmadas por el límite de Vercel.
- El primer CORS que propuso la IA (formato JSON de AWS) hizo fallar el arranque de RustFS: se pasó
  a XML de S3 y se verificó con peticiones *preflight*.
- El envoltorio de errores de la IA capturaba una señal interna de Next.js durante el build: se
  corrigió con `unstable_rethrow`.

## ☁️ Despliegue

_En preparación: se documentará aquí con los pasos verificables y la URL pública._

Plan ([ADR 0004](docs/adr/0004-rustfs-local-b2-produccion.md)): **Vercel** (app) + **MongoDB Atlas M0**
(metadatos) + **Backblaze B2** (ficheros), todo en planes gratuitos.

## 🔭 Limitaciones y próximos pasos

- **Sin autenticación:** cualquiera con la URL puede ver y borrar documentos. Siguiente paso: usuarios y
  documentos por propietario.
- **Búsqueda con expresión regular:** suficiente para miles de documentos; con más volumen convendría
  un índice de texto o Atlas Search.
- **Sin vista previa** de PDF o imágenes en la página (solo descarga).
- La limpieza de subidas abandonadas depende de que haya nuevas subidas.

<!-- BEGIN cc:que-se-valora -->
¡Hola! Aquí te explico un poco qué es lo que miramos cuando corregimos tu proyecto "Documents". Así te haces una idea de dónde poner el foco.

## 📋 Qué se valora

Lo que más pesa es que tu proyecto funcione como se espera y que cumpla con todo lo que pide el enunciado. También es importante que tu código esté bien escrito y organizado, con una buena estructura. La documentación que incluyas y las decisiones que tomes en el proyecto también se valoran, aunque en menor medida. Y, por supuesto, el vídeo demo es una parte importante para que nos demuestres lo que has hecho.

Recuerda que el enunciado es la guía principal y la evaluación no te penalizará por cosas que no se pidan explícitamente en él.
<!-- END cc:que-se-valora -->
