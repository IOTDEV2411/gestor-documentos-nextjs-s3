import { ObjectId, type Collection, type Filter, type Sort, type WithId } from "mongodb";
import { getDb } from "../mongodb";
import type { DocumentDTO, DocumentStatus, SortOption } from "../types";
import type { DocumentCategory } from "./file-types";
import type { MetadataEntry } from "./validation";

// Acceso a datos: los metadatos de los documentos en MongoDB (colección `documents`).
// No sabe nada de HTTP ni de S3; solo traduce operaciones a consultas.

export const COLLECTION_NAME = "documents";

// Documento tal como se guarda en MongoDB.
export interface DocumentRecord {
  name: string;
  description: string;
  tags: string[];
  // Pares clave/valor (patrón "atributo"). Opcional: los documentos anteriores no lo tienen.
  metadata?: MetadataEntry[];
  originalFilename: string;
  contentType: string;
  category: DocumentCategory;
  size: number;
  s3Key: string;
  status: DocumentStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface ListFilter {
  q: string;
  category?: DocumentCategory;
  tag?: string;
  metaKey?: string;
  metaValue?: string;
  sort: SortOption;
  page: number;
  limit: number;
}

const SORTS: Record<SortOption, Sort> = {
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  name: { name: 1, _id: 1 },
  size: { size: -1, _id: -1 },
};

let indexesReady: Promise<unknown> | undefined;

export async function getCollection(): Promise<Collection<DocumentRecord>> {
  const collection = (await getDb()).collection<DocumentRecord>(COLLECTION_NAME);
  // Índices para los listados (estado + orden) y para la limpieza de subidas pendientes.
  // createIndexes es idempotente; se lanza una vez por proceso.
  indexesReady ??= collection
    .createIndexes([
      { key: { status: 1, createdAt: -1 } },
      { key: { status: 1, category: 1, createdAt: -1 } },
      { key: { tags: 1 } },
      { key: { "metadata.key": 1, "metadata.value": 1 } },
    ])
    .catch((error: unknown) => {
      indexesReady = undefined;
      console.error("[mongodb] No se pudieron crear los índices:", error);
    });
  await indexesReady;
  return collection;
}

// Convierte el string de la URL en ObjectId; devuelve null si no es un id válido.
export function parseObjectId(id: string): ObjectId | null {
  return /^[0-9a-f]{24}$/i.test(id) ? new ObjectId(id) : null;
}

// Escapa los caracteres especiales para buscar el texto tal cual (sin inyección de regex).
export function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function buildListFilter(
  filter: Pick<ListFilter, "q" | "category" | "tag" | "metaKey" | "metaValue">,
) {
  const query: Filter<DocumentRecord> = { status: "ready" };
  if (filter.category) query.category = filter.category;
  if (filter.tag) query.tags = filter.tag;
  if (filter.metaKey) {
    query.metadata = {
      $elemMatch: filter.metaValue
        ? { key: filter.metaKey, value: filter.metaValue }
        : { key: filter.metaKey },
    };
  }
  if (filter.q) {
    const pattern = new RegExp(escapeRegex(filter.q), "i");
    query.$or = [
      { name: pattern },
      { description: pattern },
      { originalFilename: pattern },
      { tags: pattern },
      { "metadata.value": pattern },
    ];
  }
  return query;
}

export async function insertDocument(record: DocumentRecord & { _id: ObjectId }): Promise<void> {
  await (await getCollection()).insertOne(record);
}

export async function findDocumentById(id: ObjectId): Promise<WithId<DocumentRecord> | null> {
  return (await getCollection()).findOne({ _id: id });
}

export async function listDocuments(
  filter: ListFilter,
): Promise<{ items: WithId<DocumentRecord>[]; total: number }> {
  const collection = await getCollection();
  const query = buildListFilter(filter);
  const [items, total] = await Promise.all([
    collection
      .find(query)
      .sort(SORTS[filter.sort])
      .skip((filter.page - 1) * filter.limit)
      .limit(filter.limit)
      .toArray(),
    collection.countDocuments(query),
  ]);
  return { items, total };
}

export async function updateDocument(
  id: ObjectId,
  changes: Partial<Pick<DocumentRecord, "name" | "description" | "tags" | "metadata" | "status">>,
): Promise<WithId<DocumentRecord> | null> {
  return (await getCollection()).findOneAndUpdate(
    { _id: id },
    { $set: { ...changes, updatedAt: new Date() } },
    { returnDocument: "after" },
  );
}

export async function deleteDocument(id: ObjectId): Promise<boolean> {
  const result = await (await getCollection()).deleteOne({ _id: id });
  return result.deletedCount === 1;
}

// Subidas que se iniciaron pero nunca se confirmaron (el usuario cerró la página, falló la red…).
export async function findStalePending(olderThan: Date, max: number) {
  return (await getCollection())
    .find({ status: "pending", createdAt: { $lt: olderThan } })
    .limit(max)
    .toArray();
}

// Etiquetas existentes en documentos listos, con su número de usos (para el filtro de la UI).
export async function listTags(): Promise<{ tag: string; count: number }[]> {
  const collection = await getCollection();
  return collection
    .aggregate<{ tag: string; count: number }>([
      { $match: { status: "ready" } },
      { $unwind: "$tags" },
      { $group: { _id: "$tags", count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } },
      { $limit: 50 },
      { $project: { _id: 0, tag: "$_id", count: 1 } },
    ])
    .toArray();
}

export function toDocumentDTO(doc: WithId<DocumentRecord>): DocumentDTO {
  return {
    id: doc._id.toHexString(),
    name: doc.name,
    description: doc.description,
    tags: doc.tags,
    metadata: Object.fromEntries((doc.metadata ?? []).map(({ key, value }) => [key, value])),
    originalFilename: doc.originalFilename,
    contentType: doc.contentType,
    category: doc.category,
    size: doc.size,
    status: doc.status,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}
