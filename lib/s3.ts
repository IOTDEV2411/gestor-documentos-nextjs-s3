import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  NotFound,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { getConfig } from "./config";
import { StorageError } from "./errors";

// Acceso al almacenamiento de objetos compatible con S3 (RustFS en local, Backblaze B2 en producción).
// Es la única parte de la app que conoce el SDK de AWS: el resto usa estas funciones.
//
// Los ficheros NO pasan por la API: el navegador los sube y descarga directamente contra S3 con
// URLs prefirmadas (ver docs/adr/0001). La API solo firma las URLs y consulta o borra objetos.

const globalForS3 = globalThis as typeof globalThis & { _s3Client?: S3Client };

export function getS3Client(): S3Client {
  if (!globalForS3._s3Client) {
    const config = getConfig();
    globalForS3._s3Client = new S3Client({
      endpoint: config.S3_ENDPOINT,
      region: config.S3_REGION,
      forcePathStyle: config.S3_FORCE_PATH_STYLE,
      credentials: {
        accessKeyId: config.S3_ACCESS_KEY_ID,
        secretAccessKey: config.S3_SECRET_ACCESS_KEY,
      },
      // Desde la v3.729 el SDK añade por defecto sumas de comprobación CRC32 a las subidas, también
      // a las URLs prefirmadas. El navegador no las envía y varios servicios compatibles con S3 no
      // las admiten, así que solo se calculan cuando la operación lo exige.
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
  }
  return globalForS3._s3Client;
}

export interface PresignedUpload {
  url: string;
  method: "PUT";
  headers: Record<string, string>;
  expiresIn: number;
}

// URL para que el navegador suba el fichero con un PUT. La firma incluye el Content-Type y el
// Content-Length: si el navegador envía otro tipo u otro tamaño, S3 rechaza la subida (403).
export async function presignUpload(params: {
  key: string;
  contentType: string;
  size: number;
}): Promise<PresignedUpload> {
  const { S3_BUCKET, UPLOAD_URL_TTL_SECONDS } = getConfig();
  const command = new PutObjectCommand({
    Bucket: S3_BUCKET,
    Key: params.key,
    ContentType: params.contentType,
    ContentLength: params.size,
  });
  const url = await getSignedUrl(getS3Client(), command, {
    expiresIn: UPLOAD_URL_TTL_SECONDS,
    signableHeaders: new Set(["content-type", "content-length"]),
  });
  return {
    url,
    method: "PUT",
    // El navegador fija Content-Length por su cuenta (no se puede enviar a mano).
    headers: { "Content-Type": params.contentType },
    expiresIn: UPLOAD_URL_TTL_SECONDS,
  };
}

// URL de descarga de corta duración. `Content-Disposition: attachment` obliga al navegador a
// descargar el fichero con su nombre original en lugar de abrirlo (evita, p. ej., ejecutar un SVG).
export async function presignDownload(params: { key: string; filename: string }): Promise<string> {
  const { S3_BUCKET, DOWNLOAD_URL_TTL_SECONDS } = getConfig();
  const command = new GetObjectCommand({
    Bucket: S3_BUCKET,
    Key: params.key,
    ResponseContentDisposition: contentDisposition(params.filename),
  });
  return getSignedUrl(getS3Client(), command, { expiresIn: DOWNLOAD_URL_TTL_SECONDS });
}

// Tamaño del objeto en S3, o null si no existe (p. ej. la subida aún no se ha hecho).
export async function getObjectSize(key: string): Promise<number | null> {
  try {
    const result = await getS3Client().send(
      new HeadObjectCommand({ Bucket: getConfig().S3_BUCKET, Key: key }),
    );
    return result.ContentLength ?? 0;
  } catch (error) {
    if (isNotFound(error)) return null;
    throw toStorageError(error);
  }
}

// Borra el objeto. Es idempotente: borrar un objeto que no existe no es un error.
export async function deleteObject(key: string): Promise<void> {
  try {
    await getS3Client().send(new DeleteObjectCommand({ Bucket: getConfig().S3_BUCKET, Key: key }));
  } catch (error) {
    if (isNotFound(error)) return;
    throw toStorageError(error);
  }
}

function isNotFound(error: unknown): boolean {
  return (
    error instanceof NotFound ||
    error instanceof NoSuchKey ||
    (error instanceof S3ServiceException && error.$metadata?.httpStatusCode === 404)
  );
}

function toStorageError(error: unknown): StorageError {
  console.error("[s3] Error del almacenamiento:", error);
  return new StorageError();
}

// Cabecera Content-Disposition con el nombre original, válida también con tildes y espacios
// (RFC 6266: `filename` ASCII de respaldo + `filename*` en UTF-8).
export function contentDisposition(filename: string): string {
  const asciiFallback = filename
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7e]/g, "_")
    .replace(/["\\]/g, "_");
  const encoded = encodeURIComponent(filename).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}
