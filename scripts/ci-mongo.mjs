// Arranca un MongoDB temporal, ejecuta un comando con MONGODB_URI apuntando a él y lo apaga al terminar.
//
// Uso:  node scripts/ci-mongo.mjs <comando> [argumentos...]
//       node scripts/ci-mongo.mjs npm run test:coverage
//
// Lo usa la CI: el runner del GitLab del curso ejecuta los jobs con el ejecutor "shell" (sin Docker),
// así que no puede levantar MongoDB como `services:`. mongodb-memory-server-core descarga el binario
// oficial de `mongod` adecuado para el sistema (la primera vez; después lo reutiliza de la caché),
// lo arranca en un puerto libre y lo para al terminar. Es un MongoDB real, no una simulación.
// En local no hace falta: los tests usan el MongoDB de docker-compose.yml (ver README → Tests).

import { spawn } from "node:child_process";
import { MongoMemoryServer } from "mongodb-memory-server-core";

const [command, ...args] = process.argv.slice(2);
if (!command) {
  console.error("Uso: node scripts/ci-mongo.mjs <comando> [argumentos...]");
  process.exit(2);
}

const mongo = await MongoMemoryServer.create();
const uri = mongo.getUri();
console.log(`[ci-mongo] MongoDB temporal en marcha en ${uri}`);

// En Windows, `npm` es un .cmd y solo se puede lanzar a través de una shell; se le pasa la línea
// ya entrecomillada. En Linux (la CI) se lanza directamente, sin shell.
const isWindows = process.platform === "win32";
const quote = (arg) => (/[\s"]/.test(arg) ? `"${arg.replace(/"/g, '\\"')}"` : arg);

const exitCode = await new Promise((resolve) => {
  const options = { stdio: "inherit", env: { ...process.env, MONGODB_URI: uri } };
  const child = isWindows
    ? spawn([command, ...args].map(quote).join(" "), { ...options, shell: true })
    : spawn(command, args, options);
  child.on("error", (error) => {
    console.error(`[ci-mongo] No se pudo ejecutar "${command}":`, error.message);
    resolve(1);
  });
  child.on("exit", (code, signal) => resolve(code ?? (signal ? 1 : 0)));
});

await mongo.stop();
console.log(`[ci-mongo] MongoDB detenido; el comando terminó con código ${exitCode}`);
process.exit(exitCode);
