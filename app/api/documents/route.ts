import * as documents from "@/lib/documents/service";
import { createDocumentSchema, listQuerySchema, parseOrThrow } from "@/lib/documents/validation";
import { readJson, withErrorHandling } from "@/lib/http";

// GET /api/documents?q=&category=&tag=&metaKey=&metaValue=&sort=&page=&limit=
//   → listado paginado (solo MongoDB).
export const GET = withErrorHandling(async (request: Request) => {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const query = parseOrThrow(listQuerySchema, params);
  return Response.json(await documents.listDocuments(query));
});

// POST /api/documents  → crea el documento en estado "pending" y devuelve la URL de subida.
// Cuerpo: { name, description?, tags?, metadata?, filename, contentType, size }
export const POST = withErrorHandling(async (request: Request) => {
  const input = parseOrThrow(createDocumentSchema, await readJson(request));
  return Response.json(await documents.createDocument(input), { status: 201 });
});
