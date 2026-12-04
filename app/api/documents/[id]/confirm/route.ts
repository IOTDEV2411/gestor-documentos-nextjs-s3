import * as documents from "@/lib/documents/service";
import { withErrorHandling } from "@/lib/http";

// POST /api/documents/:id/confirm  → tras subir el fichero a S3, lo comprueba y marca el
// documento como "ready". 409 si el fichero no está en S3 o su tamaño no coincide.
export const POST = withErrorHandling(
  async (_request: Request, ctx: RouteContext<"/api/documents/[id]/confirm">) => {
    const { id } = await ctx.params;
    return Response.json(await documents.confirmUpload(id));
  },
);
