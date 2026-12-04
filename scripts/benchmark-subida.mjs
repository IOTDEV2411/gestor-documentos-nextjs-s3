// Benchmark: subida con URL prefirmada (la que usa la app) frente a subida a través del servidor.
//
// Uso (con la infraestructura y la app en marcha):
//   docker compose up -d && npm run build && npm start      # en otra terminal
//   npm run bench                                           # o: node scripts/benchmark-subida.mjs 1 5 10 25
//
// Para cada tamaño de fichero se mide, con RustFS real:
//   A) Prefirmada: POST /api/documents → PUT directo a RustFS → POST /confirm  (flujo real de la app)
//   B) Por el servidor: el fichero se envía a un servidor Node intermedio, que lo recibe entero en
//      memoria y lo reenvía a RustFS con el SDK (lo que haría una API route con `formData()`).
// Además de la latencia, se mide cuántos bytes atraviesan el servidor de la app en cada caso, que es
// lo que limita Vercel (4,5 MB por petición) y lo que se factura como tiempo de función.

import { createServer } from "node:http";
import { loadEnvFile } from "node:process";
import { performance } from "node:perf_hooks";
import { PutObjectCommand, DeleteObjectCommand, S3Client } from "@aws-sdk/client-s3";

loadEnvFile(".env");
const APP = process.env.BENCH_APP_URL ?? "http://localhost:3000";
const RUNS = Number(process.env.BENCH_RUNS ?? 5);
const sizesMb = process.argv.slice(2).map(Number).filter(Boolean);
const SIZES_MB = sizesMb.length ? sizesMb : [1, 5, 10, 25];

const s3 = new S3Client({
  endpoint: process.env.S3_ENDPOINT,
  region: process.env.S3_REGION ?? "us-east-1",
  forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "false",
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY_ID,
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
  },
  requestChecksumCalculation: "WHEN_REQUIRED",
});
const BUCKET = process.env.S3_BUCKET;

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};
const ms = (value) => `${value.toFixed(0)} ms`;

async function json(res) {
  if (!res.ok) throw new Error(`${res.url} → ${res.status} ${await res.text()}`);
  return res.status === 204 ? undefined : res.json();
}

// A) Flujo real de la app con URL prefirmada.
async function presignedUpload(bytes) {
  let apiBytes = 0;
  const t0 = performance.now();
  const body = JSON.stringify({
    name: "benchmark",
    filename: "benchmark.pdf",
    contentType: "application/pdf",
    size: bytes.byteLength,
  });
  apiBytes += body.length;
  const created = await json(
    await fetch(`${APP}/api/documents`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    }),
  );
  const t1 = performance.now();
  const put = await fetch(created.upload.url, {
    method: "PUT",
    headers: created.upload.headers,
    body: bytes,
  });
  if (!put.ok) throw new Error(`PUT → ${put.status}`);
  const t2 = performance.now();
  await json(
    await fetch(`${APP}/api/documents/${created.document.id}/confirm`, { method: "POST" }),
  );
  const t3 = performance.now();
  await json(await fetch(`${APP}/api/documents/${created.document.id}`, { method: "DELETE" }));
  return { total: t3 - t0, api: t1 - t0 + (t3 - t2), transfer: t2 - t1, apiBytes };
}

// B) Servidor intermedio que recibe el fichero entero y lo reenvía a S3.
function startProxy() {
  let peakBufferedBytes = 0;
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    peakBufferedBytes = Math.max(peakBufferedBytes, body.byteLength);
    const key = `benchmark/proxy-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    await s3.send(
      new PutObjectCommand({
        Bucket: BUCKET,
        Key: key,
        Body: body,
        ContentType: "application/pdf",
      }),
    );
    await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }));
    res.end("ok");
  });
  return new Promise((resolve) =>
    server.listen(0, () =>
      resolve({
        url: `http://localhost:${server.address().port}`,
        close: () => server.close(),
        peak: () => peakBufferedBytes,
      }),
    ),
  );
}

async function proxiedUpload(proxyUrl, bytes) {
  const t0 = performance.now();
  const res = await fetch(proxyUrl, { method: "POST", body: bytes });
  if (!res.ok) throw new Error(`proxy → ${res.status}`);
  return { total: performance.now() - t0, apiBytes: bytes.byteLength };
}

const health = await fetch(`${APP}/api/documents?limit=1`).catch(() => null);
if (!health?.ok) {
  console.error(
    `La app no responde en ${APP}. Arráncala (npm run build && npm start) y la infraestructura (docker compose up -d).`,
  );
  process.exit(1);
}

const proxy = await startProxy();
const VERCEL_LIMIT = 4.5 * 1024 * 1024;
const rows = [];

for (const mb of SIZES_MB) {
  const bytes = new Uint8Array(mb * 1024 * 1024).map((_, i) => i % 251);
  await presignedUpload(bytes); // calentamiento (conexiones, JIT)
  await proxiedUpload(proxy.url, bytes);
  const direct = [];
  const viaServer = [];
  for (let run = 0; run < RUNS; run++) {
    direct.push(await presignedUpload(bytes));
    viaServer.push(await proxiedUpload(proxy.url, bytes));
  }
  rows.push({
    mb,
    directTotal: median(direct.map((r) => r.total)),
    directApi: median(direct.map((r) => r.api)),
    directApiBytes: direct[0].apiBytes,
    proxyTotal: median(viaServer.map((r) => r.total)),
    proxyApiBytes: viaServer[0].apiBytes,
    fitsVercel: bytes.byteLength <= VERCEL_LIMIT,
  });
  console.error(`  ${mb} MB medido (${RUNS} repeticiones)`);
}
proxy.close();

const kb = (bytes) => (bytes < 1024 ? `${bytes} B` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
console.log(
  `\nMediana de ${RUNS} repeticiones · app en ${APP} · S3 en ${process.env.S3_ENDPOINT}\n`,
);
console.log(
  "| Tamaño | Prefirmada: total | …de ello, tiempo en la API | Bytes por la API | Por el servidor: total | Bytes por el servidor | ¿Cabe en Vercel (4,5 MB)? |",
);
console.log("|---:|---:|---:|---:|---:|---:|:---:|");
for (const r of rows) {
  console.log(
    `| ${r.mb} MB | ${ms(r.directTotal)} | ${ms(r.directApi)} | ${kb(r.directApiBytes)} | ${ms(r.proxyTotal)} | ${kb(r.proxyApiBytes)} | ${r.fitsVercel ? "sí" : "**no (413)**"} |`,
  );
}
console.log(
  `\nMemoria retenida por el servidor intermedio en la mayor subida: ${kb(proxy.peak())}`,
);
