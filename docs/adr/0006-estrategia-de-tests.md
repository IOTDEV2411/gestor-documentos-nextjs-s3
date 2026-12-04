# 0006 — Niveles de tests: unitarios, integración con S3 simulado, e2e con RustFS e interfaz

- **Estado:** Aceptada
- **Fecha:** 2026-12-04

## Contexto

El runner del GitLab del curso usa el ejecutor _shell_, sin Docker: no puede levantar RustFS. Pero las
partes con más riesgo del proyecto son justamente la interacción con S3 (firmas, CORS, tamaños) y la
coherencia entre MongoDB y S3.

## Decisión

| Nivel                             | Qué prueba                                                                       | MongoDB                     | S3                                                                 | Dónde corre                     |
| --------------------------------- | -------------------------------------------------------------------------------- | --------------------------- | ------------------------------------------------------------------ | ------------------------------- |
| Unitarios (`tests/unit`)          | Validación, tipos de fichero, formato, configuración, errores, cliente de la API | —                           | —                                                                  | CI y local                      |
| Integración (`tests/integration`) | Todos los Route Handlers y códigos de error                                      | **Real** (`documents-test`) | **Simulado** (`aws-sdk-client-mock`); las URLs se firman de verdad | CI y local                      |
| E2E (`tests/e2e`)                 | Flujo completo: firmar → `PUT` → confirmar → descargar → borrar                  | Real                        | **RustFS real**                                                    | Solo local (`npm run test:e2e`) |
| Interfaz (`tests/ui`, Playwright) | El recorrido de un usuario en un navegador real, con casos de error              | Real (`documents-ui`)       | RustFS real                                                        | Solo local (`npm run test:ui`)  |

- En CI, MongoDB es un `mongod` temporal (`scripts/ci-mongo.mjs`, patrón probado en la TAREA_01).
- Los tests de interfaz arrancan su propia instancia de la app (build de producción en el puerto 3100)
  con su propia base de datos, para no tocar nunca los datos de `npm run dev`.
- La cobertura se exige en `vitest.config.mts` (80 % líneas) y se publica en GitLab (badge e informe Cobertura).

## Alternativas descartadas

- **Simular también MongoDB:** los tests pasarían aunque las consultas (regex, agregación de
  etiquetas, orden) estuvieran mal.
- **Solo e2e:** no podrían ejecutarse en la CI del curso.

## Consecuencias

- ✅ 94 tests en CI con **~98 % de cobertura de líneas**; 11 e2e adicionales contra RustFS y un
  recorrido completo de la interfaz con Playwright.
- ✅ El test de interfaz encontró un fallo que ningún otro nivel podía ver: las filas de metadatos se
  salían de la columna del formulario y la lista tapaba el botón «×» (un `<fieldset>` no se estrecha
  por defecto).
- ✅ Los e2e detectan lo que un simulacro no puede: que RustFS rechaza (403) un `Content-Type` o un
  tamaño distintos de los firmados, y que la descarga conserva el nombre con tildes.
- ⚠️ Un cambio que solo rompa la integración real con S3 no lo detecta la CI; hay que ejecutar los e2e
  en local antes de entregar.
