import { ObjectId } from "mongodb";
import { getConfig } from "../config";
import {
  ConflictError,
  NotFoundError,
  PayloadTooLargeError,
  UnsupportedMediaTypeError,
  ValidationError,
} from "../errors";
import * as storage from "../s3";
import type { CreateDocumentResponse, DocumentDTO, DocumentListResponse } from "../types";
import { categoryOf, resolveContentType } from "./file-types";
import * as repository from "./repository";
import type { CreateDocumentInput, ListQuery, UpdateDocumentInput } from "./validation";

// Lógica de negocio del gestor de documentos. Coordina los metadatos (MongoDB, vía repository) y
// los ficheros (S3, vía lib/s3), y decide qué es un error del usuario (4xx) y qué no.
// No sabe nada de HTTP: recibe datos ya validados y lanza errores de lib/errors.
//
// Flujo de subida en dos pasos (las URLs prefirmadas evitan que el fichero pase por la API):
//   1. createDocument: guarda los metadatos con estado "pending" y devuelve una URL PUT firmada.
//   2. El navegador sube el fichero directamente a S3 con esa URL.
//   3. confirmUpload: comprueba en S3 que el fichero está y mide lo esperado → estado "ready".
// Los documentos "pending" no aparecen en los listados; si nunca se confirman, se limpian.

// Una subida pendiente se considera abandonada pasado este tiempo.
export const STALE_PENDING_MS = 60 * 60 * 1000;

function requireObjectId(id: string): ObjectId {
  const objectId = repository.parseObjectId(id);
  if (!objectId) throw new ValidationError("El id del documento no es válido");
  return objectId;
}

async function requireDocument(id: string) {
  const doc = await repository.findDocumentById(requireObjectId(id));
  if (!doc) throw new NotFoundError();
  return doc;
}

// Nombre de fichero seguro para la clave de S3 (el nombre original se guarda aparte, en MongoDB).
export function safeKeySegment(filename: string): string {
  const cleaned = filename
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(-100);
  return cleaned || "fichero";
}

export async function createDocument(input: CreateDocumentInput): Promise<CreateDocumentResponse> {
  const { MAX_UPLOAD_MB } = getConfig();
  const maxBytes = MAX_UPLOAD_MB * 1024 * 1024;
  if (input.size > maxBytes) {
    throw new PayloadTooLargeError(`El fichero supera el tamaño máximo de ${MAX_UPLOAD_MB} MB`);
  }

  const contentType = resolveContentType(input.contentType, input.filename);
  const category = categoryOf(contentType);
  if (!category) {
    throw new UnsupportedMediaTypeError(
      `Tipo de fichero no admitido (${contentType || "desconocido"}). ` +
        "Se admiten PDF, imágenes, documentos de Office/LibreOffice, texto, CSV y ZIP.",
    );
  }

  // Limpieza oportunista de subidas abandonadas: así no hace falta un proceso programado.
  await cleanupStalePending().catch((error: unknown) =>
    console.error("[documents] Falló la limpieza de subidas pendientes:", error),
  );

  const _id = new ObjectId();
  const now = new Date();
  const record: repository.DocumentRecord & { _id: ObjectId } = {
    _id,
    name: input.name,
    description: input.description,
    tags: input.tags,
    metadata: input.metadata,
    originalFilename: input.filename,
    contentType,
    category,
    size: input.size,
    s3Key: `${_id.toHexString()}/${safeKeySegment(input.filename)}`,
    status: "pending",
    createdAt: now,
    updatedAt: now,
  };

  const upload = await storage.presignUpload({ key: record.s3Key, contentType, size: input.size });
  await repository.insertDocument(record);
  return { document: repository.toDocumentDTO(record), upload };
}

export async function confirmUpload(id: string): Promise<DocumentDTO> {
  const doc = await requireDocument(id);
  if (doc.status === "ready") return repository.toDocumentDTO(doc); // idempotente

  const storedSize = await storage.getObjectSize(doc.s3Key);
  if (storedSize === null) {
    throw new ConflictError("El fichero aún no se ha subido al almacenamiento");
  }
  if (storedSize !== doc.size) {
    // No debería pasar (la URL firma el tamaño), pero si pasa el fichero no es el anunciado.
    await storage.deleteObject(doc.s3Key);
    throw new ConflictError(
      `El fichero subido (${storedSize} bytes) no coincide con el anunciado (${doc.size} bytes)`,
    );
  }

  const updated = await repository.updateDocument(doc._id, { status: "ready" });
  if (!updated) throw new NotFoundError();
  return repository.toDocumentDTO(updated);
}

export async function listDocuments(query: ListQuery): Promise<DocumentListResponse> {
  const { items, total } = await repository.listDocuments(query);
  return {
    items: items.map(repository.toDocumentDTO),
    total,
    page: query.page,
    limit: query.limit,
    totalPages: Math.max(1, Math.ceil(total / query.limit)),
  };
}

export async function getDocument(id: string): Promise<DocumentDTO> {
  return repository.toDocumentDTO(await requireDocument(id));
}

export async function updateMetadata(
  id: string,
  changes: UpdateDocumentInput,
): Promise<DocumentDTO> {
  const updated = await repository.updateDocument(requireObjectId(id), changes);
  if (!updated) throw new NotFoundError();
  return repository.toDocumentDTO(updated);
}

// Borra primero el fichero y después los metadatos. Si S3 falla, se responde con error y el
// documento sigue visible para reintentar; al revés quedaría un fichero huérfano e invisible.
export async function deleteDocument(id: string): Promise<void> {
  const doc = await requireDocument(id);
  await storage.deleteObject(doc.s3Key);
  await repository.deleteDocument(doc._id);
}

export async function getDownloadUrl(id: string): Promise<string> {
  const doc = await requireDocument(id);
  if (doc.status !== "ready") {
    throw new ConflictError("El fichero de este documento aún no se ha terminado de subir");
  }
  return storage.presignDownload({ key: doc.s3Key, filename: doc.originalFilename });
}

export async function listTags() {
  return repository.listTags();
}

// Borra los documentos "pending" abandonados (y su fichero, si llegó a subirse a medias).
export async function cleanupStalePending(now = new Date(), max = 20): Promise<number> {
  const stale = await repository.findStalePending(new Date(now.getTime() - STALE_PENDING_MS), max);
  for (const doc of stale) {
    await storage.deleteObject(doc.s3Key);
    await repository.deleteDocument(doc._id);
  }
  return stale.length;
}
