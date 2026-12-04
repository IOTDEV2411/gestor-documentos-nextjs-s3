# Registro de decisiones de arquitectura (ADR)

Cada ADR recoge una decisión técnica relevante: el **contexto** que la motivó, la **decisión** tomada,
las **alternativas** descartadas y sus **consecuencias**, buenas y malas.
Formato basado en [Michael Nygard](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions).

| Nº                                               | Decisión                                                                  | Estado   | Fecha      |
| ------------------------------------------------ | ------------------------------------------------------------------------- | -------- | ---------- |
| [0001](0001-urls-prefirmadas.md)                 | Subida y descarga con URLs prefirmadas de S3                              | Aceptada | 2026-12-04 |
| [0002](0002-subida-en-dos-fases.md)              | Subida en dos fases con estado `pending` y limpieza oportunista           | Aceptada | 2026-12-04 |
| [0003](0003-arquitectura-en-capas.md)            | Arquitectura en capas: Route Handlers → servicio → repositorio / almacén  | Aceptada | 2026-12-04 |
| [0004](0004-rustfs-local-b2-produccion.md)       | RustFS en local y Backblaze B2 en producción, solo cambia la configuración | Aceptada | 2026-12-04 |
| [0005](0005-infraestructura-local-docker.md)     | `docker-compose.yml` propio, mínimo, con las convenciones del curso       | Aceptada | 2026-12-04 |
| [0006](0006-estrategia-de-tests.md)              | Tres niveles de tests: unitarios, integración (S3 simulado) y e2e (RustFS) | Aceptada | 2026-12-04 |
| [0007](0007-conexiones-singleton.md)             | Clientes de MongoDB y S3 singleton guardados en `globalThis`              | Aceptada | 2026-12-04 |
| [0008](0008-metadatos-personalizados.md)         | Metadatos personalizados clave/valor con el patrón atributo               | Aceptada | 2026-12-04 |

Para añadir una decisión: copiar el formato de un ADR existente con el siguiente número y añadirlo a la tabla.
Un ADR no se reescribe cuando la decisión cambia: se crea uno nuevo y el antiguo pasa a _Sustituida por NNNN_.
