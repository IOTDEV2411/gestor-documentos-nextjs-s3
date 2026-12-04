import { z } from "zod";
import { DEFAULT_MAX_UPLOAD_MB } from "./documents/validation-limits";

// Configuración del servidor, leída y validada desde variables de entorno (ver .env.example).
// Se valida una sola vez y de forma perezosa: un error de configuración se ve en el primer uso
// con un mensaje claro, en lugar de un fallo críptico del driver de MongoDB o del SDK de S3.

const booleanFromEnv = z
  .enum(["true", "false"], { error: "debe ser true o false" })
  .transform((value) => value === "true");

const configSchema = z.object({
  MONGODB_URI: z
    .string()
    .min(
      1,
      "es obligatoria (p. ej. mongodb://usuario:contraseña@localhost:27018/?authSource=admin)",
    ),
  MONGODB_DB: z.string().min(1).default("documents"),
  S3_ENDPOINT: z.url("debe ser una URL (p. ej. http://localhost:10000)").optional(),
  S3_REGION: z.string().min(1).default("us-east-1"),
  S3_BUCKET: z.string().min(3, "es obligatoria (nombre del bucket)"),
  S3_ACCESS_KEY_ID: z.string().min(1, "es obligatoria"),
  S3_SECRET_ACCESS_KEY: z.string().min(1, "es obligatoria"),
  // RustFS y MinIO solo admiten URLs de tipo ruta (endpoint/bucket/clave), no subdominios.
  S3_FORCE_PATH_STYLE: booleanFromEnv.default(true),
  // Tamaño máximo de fichero aceptado, en MB.
  MAX_UPLOAD_MB: z.coerce.number().positive().max(5120).default(DEFAULT_MAX_UPLOAD_MB),
  // Validez de las URLs prefirmadas, en segundos.
  UPLOAD_URL_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(600),
  DOWNLOAD_URL_TTL_SECONDS: z.coerce.number().int().min(10).max(3600).default(60),
});

export type AppConfig = z.infer<typeof configSchema>;
type EnvVars = Record<string, string | undefined>;

let cachedConfig: AppConfig | undefined;

// Las variables vacías se tratan como no definidas, para que se apliquen los valores por defecto.
function readEnv(env: EnvVars): Record<string, string> {
  return Object.fromEntries(
    Object.entries(env).filter((entry): entry is [string, string] => Boolean(entry[1])),
  );
}

export function parseConfig(env: EnvVars): AppConfig {
  const result = configSchema.safeParse(readEnv(env));
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`Configuración inválida (revisa .env, ver .env.example):\n${problems}`);
  }
  return result.data;
}

export function getConfig(): AppConfig {
  cachedConfig ??= parseConfig(process.env);
  return cachedConfig;
}
