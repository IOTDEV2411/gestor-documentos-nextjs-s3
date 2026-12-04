# 0005 — `docker-compose.yml` propio, mínimo, con las convenciones del curso

- **Estado:** Aceptada
- **Fecha:** 2026-12-04

## Contexto

El vídeo del curso genera, con un prompt a Claude Haiku, una infraestructura **compartida** para todos
los proyectos: Postgres, MongoDB (27018), Traefik (81/444), MailHog (1027), Redis (6679) y RustFS
(10000/10001), en la red `cc`. Además, en el equipo de desarrollo ya había un `mongod` nativo de
Windows ocupando el 27017.

## Decisión

Un `docker-compose.yml` **propio del proyecto** que solo levanta lo que este proyecto usa:

- `mongodb` (`mongo:8.2.12`) en el **27018** y `rustfs` (`rustfs/rustfs:1.0.7`) en el **10000** (API S3) y
  el **10001** (consola), los mismos puertos y la misma red `cc` que la infraestructura del curso.
- **Versiones fijadas**, **volúmenes con nombre** (los datos sobreviven a `docker compose down`) y
  **healthchecks** (`docker compose up -d --wait` espera a que estén listos).
- El bucket y su CORS se crean al arrancar con el _bootstrap_ de la imagen oficial de RustFS
  (`infra/rustfs/bootstrap/`), sin contenedores auxiliares ni pasos manuales.
- Credenciales en `.env` (no versionado) con `.env.example` documentado; la misma `.env` la leen
  Docker Compose y Next.js. MongoDB arranca **con usuario administrador** (como la infraestructura del
  curso) y la app se conecta con él.
- Puertos publicados **solo en `127.0.0.1`**: nada queda expuesto a la red local (p. ej. una Wi-Fi
  compartida), aunque MongoDB y RustFS usen credenciales de ejemplo.

## Alternativas descartadas

- **Usar la infraestructura compartida tal cual:** quien clone el repositorio (incluido el evaluador)
  dependería de una carpeta externa y levantaría cuatro servicios que no se usan.
- **MongoDB en el 27017:** choca con el `mongod` nativo del equipo.
- **Contenedor `init` con `mc`/`aws-cli` para crear el bucket:** una pieza más que mantener, cuando
  RustFS ya trae el mecanismo.

## Consecuencias

- ✅ `cp .env.example .env && docker compose up -d --wait` deja todo listo.
- ✅ Compatible con la infraestructura del curso (mismos puertos y red).
- ⚠️ El usuario de MongoDB solo se crea con el volumen vacío: cambiar las credenciales en `.env`
  después exige `docker compose down -v` (se pierden los datos locales).
- ⚠️ El fichero de CORS se llama `documents.json` pero contiene XML: el _bootstrap_ solo busca
  `<bucket>.json` y el formato JSON de su CLI (`rc`) no es el de AWS (se probó y falló). Está
  explicado en el propio fichero.
