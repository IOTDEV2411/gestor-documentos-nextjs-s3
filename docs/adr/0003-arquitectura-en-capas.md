# 0003 — Arquitectura en capas: Route Handlers → servicio → repositorio / almacén

- **Estado:** Aceptada
- **Fecha:** 2026-12-04

## Contexto

Cada operación toca dos sistemas (MongoDB y S3) y tiene reglas propias: estados, orden de borrado,
validación de tipos y tamaños. Si todo viviera en los `route.ts`, cada handler mezclaría HTTP,
validación, consultas y llamadas al SDK, y solo se podría probar levantando el servidor.

## Decisión

Cuatro capas con dependencias en un solo sentido:

| Capa     | Ficheros                                        | Responsabilidad                                                              | No sabe de…   |
| -------- | ----------------------------------------------- | ---------------------------------------------------------------------------- | ------------- |
| HTTP     | `app/api/**/route.ts`, `lib/http.ts`            | Leer la petición, validar con zod, convertir errores en `{ error }` + código | MongoDB, S3   |
| Servicio | `lib/documents/service.ts`                      | Reglas de negocio: flujo `pending` → `ready`, límites, orden de borrado      | HTTP          |
| Datos    | `lib/documents/repository.ts`, `lib/mongodb.ts` | Consultas a MongoDB, índices, mapeo a DTO                                    | HTTP, S3      |
| Almacén  | `lib/s3.ts`                                     | Firmar URLs, `HeadObject`, `DeleteObject`                                    | HTTP, MongoDB |

- Los errores se expresan con clases (`lib/errors.ts`) que llevan su código HTTP. Un único envoltorio,
  `withErrorHandling`, los traduce: ningún handler tiene `try/catch` y no hay 500 silenciosos.
- La presentación (`components/`) solo conoce `lib/api-client.ts` y los tipos de `lib/types.ts`, que
  no importan nada del servidor.

## Alternativas descartadas

- **Lógica en los Route Handlers** (lo habitual en tutoriales): menos ficheros, pero mezcla
  responsabilidades y duplica la gestión de errores en cada handler.
- **Inyección de dependencias con interfaces** (puertos y adaptadores): más flexible para los tests,
  pero excesiva aquí; los tests sustituyen S3 en la frontera del SDK con `aws-sdk-client-mock`.

## Consecuencias

- ✅ Los handlers ocupan entre 5 y 10 líneas y son homogéneos.
- ✅ La API completa se prueba llamando a los handlers con un `Request`, sin servidor (31 tests de integración).
- ⚠️ Más ficheros que la estructura mínima del enunciado (se añadieron `lib/documents/` y `lib/http.ts`).
