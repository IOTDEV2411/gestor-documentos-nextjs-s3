import { ObjectId } from "mongodb";
import { getCollection, type DocumentRecord } from "@/lib/documents/repository";

// Utilidades compartidas por los tests de integración.

export const BASE = "http://localhost/api/documents";
export const MISSING_ID = "000000000000000000000000"; // id válido que no existe

export const context = (id: string) => ({ params: Promise.resolve({ id }) });

export function jsonRequest(method: string, url: string, body: unknown): Request {
  return new Request(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

let counter = 0;

// Inserta un documento directamente en MongoDB (sin pasar por S3), con valores por defecto.
export async function insertRecord(overrides: Partial<DocumentRecord> = {}) {
  const _id = new ObjectId();
  counter += 1;
  const createdAt = overrides.createdAt ?? new Date(Date.UTC(2026, 11, 1, 10, counter));
  const record: DocumentRecord & { _id: ObjectId } = {
    _id,
    name: `Documento ${counter}`,
    description: "",
    tags: [],
    originalFilename: `documento-${counter}.pdf`,
    contentType: "application/pdf",
    category: "pdf",
    size: 1000,
    s3Key: `${_id.toHexString()}/documento-${counter}.pdf`,
    status: "ready",
    createdAt,
    updatedAt: createdAt,
    ...overrides,
  };
  await (await getCollection()).insertOne(record);
  return record;
}

// Protección: nunca vaciar una base de datos que no sea de tests.
export async function clearTestDatabase() {
  const collection = await getCollection();
  if (!collection.dbName.endsWith("-test")) {
    throw new Error(`Los tests deben usar una base de datos *-test, no "${collection.dbName}"`);
  }
  await collection.deleteMany({});
}
