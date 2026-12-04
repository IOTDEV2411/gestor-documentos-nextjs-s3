# 0007 — Clientes de MongoDB y S3 singleton guardados en `globalThis`

- **Estado:** Aceptada
- **Fecha:** 2026-12-04

## Contexto

En desarrollo, Next.js recarga los módulos con cada cambio; en Vercel, una misma instancia de función
atiende muchas peticiones seguidas. Crear un `MongoClient` por petición abre un _pool_ de conexiones
nuevo cada vez y acaba agotando el límite de MongoDB Atlas M0 (500 conexiones). En la TAREA_01 se midió
el coste con el mismo driver: conectar en cada petición era **≈7,5 veces más lento** (≈18 ms frente a
≈2,5 ms de mediana) y abría 2 conexiones por petición, frente a ninguna nueva con el singleton.

## Decisión

- `lib/mongodb.ts` guarda la **promesa** de conexión en `globalThis` (sobrevive a las recargas) y la
  reutiliza. Si la conexión falla, se descarta para reintentar en la siguiente petición.
- `serverSelectionTimeoutMS: 5000`: si MongoDB no responde, la API devuelve un **503** claro en 5 s en
  lugar de esperar 30.
- `lib/s3.ts` hace lo mismo con el `S3Client`.
- La configuración se valida una vez con zod (`lib/config.ts`): si falta una variable, el error lo dice
  por su nombre.

## Consecuencias

- ✅ Una conexión por proceso, también tras las recargas en caliente.
- ✅ Un MongoDB caído no deja la promesa rota para siempre.
- ⚠️ Estado global de módulo: los tests cierran la conexión explícitamente (`closeMongoClient`).
