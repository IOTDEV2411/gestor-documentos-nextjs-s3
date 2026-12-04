# 0008 — Metadatos personalizados clave/valor con el patrón atributo

- **Estado:** Aceptada
- **Fecha:** 2026-12-04

## Contexto

El prompt del vídeo del curso pide guardar en MongoDB «metadatos clave/valor» además de las etiquetas:
datos propios de cada documento que no caben en campos fijos (`cliente: ACME`, `nº factura: F-001`,
`ejercicio: 2026`). Las claves las inventa el usuario, así que no se conocen de antemano, y hay que
poder **buscar y filtrar** por ellas.

## Decisión

- **En la API**, un objeto plano, fácil de escribir con `curl`: `"metadata": { "cliente": "ACME" }`.
- **En MongoDB**, una lista de pares (_attribute pattern_):
  `metadata: [{ key: "cliente", value: "ACME" }]`, con **un solo índice** compuesto
  `{ "metadata.key": 1, "metadata.value": 1 }` que sirve para cualquier clave.
- Filtro exacto por clave y valor con `$elemMatch` (`?metaKey=cliente&metaValue=ACME`); la búsqueda
  de texto (`q`) también mira los valores.
- Validación: máximo 20 pares; claves de 1 a 40 caracteres que empiezan por letra o número (sin `$`
  ni `.` iniciales), normalizadas a minúsculas y sin repetir; valores de texto de 1 a 200 caracteres.
- `PATCH` **reemplaza** el conjunto completo (`{}` borra todos): la interfaz edita la lista entera y
  así no hacen falta operaciones de «añadir» y «quitar» por separado.

## Alternativas descartadas

- **Subdocumento con las claves como campos** (`metadata: { cliente: "ACME" }` también en MongoDB):
  necesitaría un índice por cada clave nueva (o un _wildcard index_), y una clave escrita por el
  usuario se convertiría en nombre de campo, con caracteres problemáticos como `$` y `.`.
- **Meterlo todo en las etiquetas** (`cliente:acme`): pierde la distinción entre clave y valor, y las
  etiquetas se pasan a minúsculas.

## Consecuencias

- ✅ Un índice cubre todos los filtros por metadato, y las claves del usuario nunca son nombres de
  campo de MongoDB.
- ✅ Los documentos anteriores, sin `metadata`, siguen funcionando: la API devuelve `{}`.
- ⚠️ La API y MongoDB usan formas distintas (objeto frente a lista); la conversión vive en un único
  sitio (`validation.ts` al entrar y `toDocumentDTO` al salir) y está cubierta por tests.
- ⚠️ El filtro por valor es exacto (distingue mayúsculas); para búsquedas aproximadas está `q`.
