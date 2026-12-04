import { loadEnvFile } from "node:process";
import { defineConfig, devices } from "@playwright/test";

// Tests de interfaz en un navegador real (npm run test:ui). Necesitan la infraestructura en marcha
// (docker compose up -d --wait) y no corren en CI: el runner del curso no tiene navegador ni Docker.
//
// Arrancan su PROPIA instancia de la app (build de producción en el puerto 3100) con una base de
// datos aparte (`documents-ui`), así nunca tocan los documentos de `npm run dev`. RustFS admite el
// origen localhost:3100 en su CORS (infra/rustfs/bootstrap/cors/documents.json).
//
// Navegador: el Chromium de Playwright (npx playwright install chromium) o uno ya instalado con
// PLAYWRIGHT_CHANNEL=msedge | chrome.

try {
  loadEnvFile(".env");
} catch {
  throw new Error("Falta .env (cp .env.example .env) y la infraestructura (docker compose up -d)");
}

const PORT = 3100;

export default defineConfig({
  testDir: "tests/ui",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npm run build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/documents?limit=1`,
    env: { MONGODB_DB: "documents-ui" },
    reuseExistingServer: false,
    timeout: 240_000,
  },
});
