import { fileURLToPath } from "node:url";
import { loadEnvFile } from "node:process";
import { defineConfig } from "vitest/config";

// Tests de extremo a extremo: flujo completo contra MongoDB y RustFS REALES (docker compose up -d).
// Usan la configuración de `.env` con una base de datos y prefijo propios. No corren en CI (el
// runner no tiene Docker); se ejecutan en local con `npm run test:e2e`.

try {
  loadEnvFile(".env");
} catch {
  throw new Error("Falta .env (cp .env.example .env) y la infraestructura (docker compose up -d)");
}

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./", import.meta.url)) },
  },
  test: {
    include: ["tests/e2e/**/*.test.ts"],
    environment: "node",
    env: { MONGODB_DB: "documents-e2e" },
    testTimeout: 20_000,
    fileParallelism: false,
  },
});
