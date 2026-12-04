# 0001 — Subida y descarga con URLs prefirmadas de S3

- **Estado:** Aceptada
- **Fecha:** 2026-12-04

## Contexto

El enunciado propone que la API Route reciba el fichero y lo envíe a S3, y que la descarga pase por
`/api/documents/[id]/download` para que las credenciales no lleguen al navegador.

La app se va a desplegar en **Vercel**, cuyas funciones rechazan peticiones y respuestas de más de
**4,5 MB**. Si el fichero pasa por la API, un PDF escaneado o una presentación normal ya no se podrían
subir en producción. Además, cada byte que atraviesa la función cuenta como tiempo de ejecución y
ocupa memoria mientras se reenvía.

## Decisión

Los ficheros **no pasan por la API**. La API firma URLs temporales con `@aws-sdk/s3-request-presigner`
y el navegador habla directamente con S3:

- **Subida:** `POST /api/documents` valida los metadatos y devuelve una URL `PUT` firmada (10 min). La
  firma incluye `Content-Type` y `Content-Length`: S3 rechaza (403) cualquier otro tipo o tamaño.
  Después, `POST /api/documents/:id/confirm` comprueba el objeto en S3 (ver [ADR 0002](0002-subida-en-dos-fases.md)).
- **Descarga:** `GET /api/documents/:id/download` responde **302** a una URL `GET` firmada de 60 s con
  `Content-Disposition: attachment` y el nombre original.

Así se cumple el enunciado: la descarga sigue pasando por la API y las credenciales nunca salen
del servidor, porque el navegador solo recibe URLs firmadas que caducan.

## Alternativas descartadas

- **Subida a través de la API con `formData()`** (propuesta del enunciado): es la opción más sencilla,
  pero limitada a 4,5 MB en Vercel, retiene el fichero entero en memoria y duplica la transferencia
  (cliente → función → S3).
- **Descarga en streaming a través de la API:** mismo límite de tamaño y coste de función por cada
  descarga.
- **Bucket público:** sin firma no hay control de acceso ni caducidad.

## Consecuencias

- ✅ Sin límite de tamaño impuesto por la plataforma; el máximo lo fija la app (`MAX_UPLOAD_MB`, 25 MB).
- ✅ El trabajo de la API no depende del tamaño del fichero. Medido con RustFS: **unos 95 bytes y
  50–60 ms de API** tanto para 1 MB como para 25 MB, frente a 25 MB retenidos en memoria por un servidor
  intermedio ([benchmark](../benchmark.md)).
- ✅ La firma del tamaño y del tipo impide subir un fichero distinto del validado (probado en `tests/e2e`).
- ⚠️ El bucket necesita **CORS** para el origen de la app (`infra/rustfs/bootstrap/cors/documents.json`
  en local; reglas del bucket en producción).
- ⚠️ La subida tiene tres pasos en lugar de uno, y puede quedar a medias (resuelto en el ADR 0002).
- ⚠️ El SDK v3 añade por defecto sumas CRC32 a las URLs firmadas, que el navegador no envía. Se
  desactivan con `requestChecksumCalculation: "WHEN_REQUIRED"` (`lib/s3.ts`).
