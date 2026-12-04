# 0002 — Subida en dos fases con estado `pending` y limpieza oportunista

- **Estado:** Aceptada
- **Fecha:** 2026-12-04

## Contexto

Con URLs prefirmadas ([ADR 0001](0001-urls-prefirmadas.md)) la API no ve el fichero: el navegador lo
sube directamente a S3. Entre «crear los metadatos» y «el fichero está en S3» pueden pasar cosas: el
usuario cierra la pestaña, se corta la red o la URL caduca. Hay que evitar dos inconsistencias:
documentos en el listado sin fichero, y ficheros en el bucket sin documento.

## Decisión

1. `POST /api/documents` guarda los metadatos con `status: "pending"` y devuelve la URL de subida.
2. El navegador sube el fichero a S3.
3. `POST /api/documents/:id/confirm` hace un `HeadObject`: si el objeto no existe responde **409**; si su
   tamaño no coincide con el anunciado, borra el objeto y responde **409**; si todo cuadra, pasa el
   documento a `ready`. Es idempotente.

- Los listados y la descarga **solo** consideran documentos `ready`.
- Si la subida falla en el navegador, el cliente borra el documento pendiente (`lib/api-client.ts`).
- Las subidas pendientes de más de 1 hora se consideran abandonadas y se borran (metadatos y objeto)
  **de forma oportunista** al iniciar otra subida (`cleanupStalePending`), hasta 20 cada vez.

Al borrar un documento se borra **primero el objeto de S3 y después los metadatos**: si S3 falla, el
documento sigue visible y se puede reintentar; en el orden inverso quedaría un fichero huérfano e
invisible ocupando espacio.

## Alternativas descartadas

- **Guardar los metadatos solo tras la subida** (un único `POST` al final): la clave de S3 tendría que
  decidirla el cliente o no habría registro de las subidas en curso para limpiarlas.
- **Notificaciones de eventos del bucket** (S3 → webhook): no todos los proveedores compatibles las
  ofrecen igual y complica el despliegue gratuito.
- **Tarea programada de limpieza (cron):** requiere otra pieza de infraestructura; la limpieza
  oportunista basta para el volumen de este proyecto.

## Consecuencias

- ✅ El listado nunca muestra documentos sin fichero.
- ✅ Los restos de subidas fallidas desaparecen sin infraestructura extra.
- ⚠️ Una subida abandonada ocupa espacio hasta la siguiente subida posterior a la hora de margen.
- ⚠️ Un pico de subidas abandonadas se limpia en tandas de 20.
