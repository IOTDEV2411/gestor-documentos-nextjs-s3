import { fileURLToPath } from "node:url";
import { loadEnvFile } from "node:process";
import { defineConfig } from "vitest/config";

// Tests unitarios e de integración (los que corren en CI).
// - Unitarios: funciones puras, sin MongoDB ni S3.
// - Integración: Route Handlers reales contra MongoDB real (base `documents-test`) con S3 simulado
//   (aws-sdk-client-mock). En local usan el MongoDB de docker-compose; en CI, uno temporal
//   (scripts/ci-mongo.mjs).
// Los tests de extremo a extremo contra RustFS real tienen su propia configuración (vitest.e2e.config.mts).

// En CI, scripts/ci-mongo.mjs fija MONGODB_URI. En local se toma de `.env` (con usuario y contraseña).
if (!process.env.MONGODB_URI) {
  try {
    loadEnvFile(".env");
  } catch {
    // Sin .env: se usa el valor por defecto de abajo.
  }
}

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./", import.meta.url)) },
  },
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
    environment: "node",
    env: {
      MONGODB_URI: process.env.MONGODB_URI ?? "mongodb://localhost:27018",
      // Base de datos solo para tests: se vacía antes de cada test de integración.
      MONGODB_DB: "documents-test",
      // Valores ficticios: en estos tests S3 está simulado y no se hace ninguna petición real.
      S3_ENDPOINT: "http://s3.test.local",
      S3_REGION: "us-east-1",
      S3_BUCKET: "documents-test",
      S3_ACCESS_KEY_ID: "test-access-key",
      S3_SECRET_ACCESS_KEY: "test-secret-key",
      S3_FORCE_PATH_STYLE: "true",
      MAX_UPLOAD_MB: "5",
    },
    // Los tests de integración comparten la misma base de datos: uno detrás de otro.
    fileParallelism: false,
    coverage: {
      provider: "v8",
      include: ["lib/**/*.ts", "app/api/**/*.ts"],
      exclude: ["lib/types.ts"],
      reporter: [["text", { skipFull: false }], "html", "cobertura", "json-summary"],
      reportsDirectory: "coverage",
      thresholds: { lines: 80, functions: 80, branches: 70, statements: 80 },
    },
  },
});
