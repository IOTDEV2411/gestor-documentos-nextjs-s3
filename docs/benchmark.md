# Benchmark: subida con URL prefirmada frente a subida a través del servidor

Justificación cuantitativa del [ADR 0001](adr/0001-urls-prefirmadas.md).

## Qué se mide

Para ficheros de 1, 5, 10 y 25 MB, contra **RustFS real** y la app compilada (`npm run build && npm start`):

- **A) URL prefirmada** (el flujo real de la app): `POST /api/documents` → `PUT` directo a RustFS →
  `POST /api/documents/:id/confirm`. Se separa el tiempo de la API del de la transferencia.
- **B) A través del servidor** (la alternativa del enunciado): el fichero se envía a un servidor Node
  intermedio que lo recibe entero en memoria y lo reenvía a RustFS con el SDK, como haría una API
  route con `request.formData()`.

En ambos casos se cuenta además **cuántos bytes atraviesan el servidor de la app**, que es lo que
limita Vercel (4,5 MB por petición) y lo que consume tiempo de función.

El script es [`scripts/benchmark-subida.mjs`](../scripts/benchmark-subida.mjs): 1 calentamiento y 5
repeticiones por tamaño, alternando A y B; se informa la mediana.

```bash
docker compose up -d --wait
npm run build && npm start          # en otra terminal (o: npx next start -p 3001)
npm run bench                       # BENCH_APP_URL=http://localhost:3001 si usas otro puerto
```

## Entorno

Intel Core i7-1065G7, 32 GB de RAM, Windows 11 · Node v24.18.0 · Next.js 16.5.0 (build de producción) ·
RustFS 1.0.7 y MongoDB 8.2.12 en Docker Desktop 4.101, todo en la misma máquina. Medido el 2026-12-04.

## Resultados

| Tamaño | Prefirmada: total | …de ello, tiempo en la API | Bytes por la API | Por el servidor: total | Bytes por el servidor | ¿Cabe en Vercel (4,5 MB)? |
| -----: | ----------------: | -------------------------: | ---------------: | ---------------------: | --------------------: | :-----------------------: |
|   1 MB |            109 ms |                      48 ms |             94 B |                 121 ms |                1,0 MB |            sí             |
|   5 MB |            238 ms |                      63 ms |             94 B |                 357 ms |                5,0 MB |       **no (413)**        |
|  10 MB |            236 ms |                      61 ms |             95 B |                 286 ms |               10,0 MB |       **no (413)**        |
|  25 MB |            401 ms |                      56 ms |             95 B |                 559 ms |               25,0 MB |       **no (413)**        |

Memoria retenida por el servidor intermedio en la subida de 25 MB: **25,0 MB**.

## Interpretación

- **El coste de la API no depende del tamaño del fichero.** Con URLs prefirmadas la API recibe unos
  95 bytes de JSON y tarda 50–60 ms (crear + confirmar) tanto para 1 MB como para 25 MB. A través del
  servidor, la función recibe y retiene el fichero entero: 25 MB de memoria y de transferencia por subida.
- **El límite de Vercel decide por sí solo.** A partir de 4,5 MB la opción B devolvería un 413 en
  producción; con este benchmark, tres de los cuatro tamaños probados no se podrían subir.
- **También es más rápida:** entre un 10 % y un 35 % menos de tiempo total, porque el fichero se
  transfiere una vez en lugar de dos (cliente → servidor → S3).
- **Matiz honesto:** todo corre en la misma máquina, así que la red es casi gratis y la diferencia de
  tiempo está infravalorada. En producción, con el navegador del usuario, Vercel y Backblaze en sitios
  distintos, la opción B pagaría dos veces la transferencia por internet.
- El coste de la decisión no está en el rendimiento sino en la complejidad: CORS en el bucket y la
  subida en dos fases ([ADR 0002](adr/0002-subida-en-dos-fases.md)).
