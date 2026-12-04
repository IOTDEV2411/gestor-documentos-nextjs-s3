# 0004 — RustFS en local y Backblaze B2 en producción: solo cambia la configuración

- **Estado:** Aceptada
- **Fecha:** 2026-12-04

## Contexto

El curso pide **RustFS** como almacenamiento S3 en local. Para el despliegue público hace falta un
almacenamiento accesible desde internet, gratuito y sin tarjeta (el alumno no tenía cuentas cloud).
Alojar RustFS gratis con disco persistente no es viable: los planes gratuitos de Render, Railway o Fly
tienen disco efímero o piden tarjeta.

## Decisión

- **Local:** RustFS 1.0.7 en Docker (`docker-compose.yml`).
- **Producción:** **Backblaze B2** (10 GB gratis, sin tarjeta, API compatible con S3).
- El código solo habla S3 a través de `lib/s3.ts`. Lo que cambia entre entornos son las variables
  `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, credenciales y `S3_FORCE_PATH_STYLE`.

| Opción evaluada                          | Gratis | Sin tarjeta |    Persistente     | Compatible S3 |
| ---------------------------------------- | :----: | :---------: | :----------------: | :-----------: |
| RustFS en Render/Railway (plan gratuito) |   ✅   |   ✅ / ❌   | ❌ (disco efímero) |      ✅       |
| Cloudflare R2 (10 GB)                    |   ✅   |     ❌      |         ✅         |      ✅       |
| AWS S3 (capa gratuita 12 meses)          |   ✅   |     ❌      |         ✅         |      ✅       |
| **Backblaze B2 (10 GB)**                 |   ✅   |     ✅      |         ✅         |      ✅       |

## Consecuencias

- ✅ Demuestra que la abstracción S3 funciona: el mismo código contra dos proveedores distintos.
- ✅ Coste cero en ambos entornos.
- ⚠️ Las diferencias entre proveedores (CORS, sumas de comprobación, estilo de URL) solo se detectan
  probando contra cada uno; por eso hay tests e2e contra RustFS real y una verificación manual en producción.
- ⚠️ En local, RustFS acepta el par de credenciales `rustfsadmin`; en producción se usa una clave de
  aplicación de B2 limitada al bucket.
