import * as documents from "@/lib/documents/service";
import { parseOrThrow, updateDocumentSchema } from "@/lib/documents/validation";
import { readJson, withErrorHandling } from "@/lib/http";

type Context = RouteContext<"/api/documents/[id]">;

// GET /api/documents/:id  → metadatos del documento.
export const GET = withErrorHandling(async (_request: Request, ctx: Context) => {
  const { id } = await ctx.params;
  return Response.json(await documents.getDocument(id));
});

// PATCH /api/documents/:id  → edita name, description y/o tags.
export const PATCH = withErrorHandling(async (request: Request, ctx: Context) => {
  const { id } = await ctx.params;
  const changes = parseOrThrow(updateDocumentSchema, await readJson(request));
  return Response.json(await documents.updateMetadata(id, changes));
});

// DELETE /api/documents/:id  → borra el fichero de S3 y los metadatos de MongoDB.
export const DELETE = withErrorHandling(async (_request: Request, ctx: Context) => {
  const { id } = await ctx.params;
  await documents.deleteDocument(id);
  return new Response(null, { status: 204 });
});
