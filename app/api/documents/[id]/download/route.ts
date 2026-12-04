import * as documents from "@/lib/documents/service";
import { withErrorHandling } from "@/lib/http";

// GET /api/documents/:id/download  → redirección 302 a una URL prefirmada de S3, válida unos
// segundos. El navegador descarga el fichero directamente de S3: las credenciales nunca salen del
// servidor y el fichero no pasa por la función (sin el límite de 4,5 MB de Vercel).
export const GET = withErrorHandling(
  async (_request: Request, ctx: RouteContext<"/api/documents/[id]/download">) => {
    const { id } = await ctx.params;
    const url = await documents.getDownloadUrl(id);
    return new Response(null, {
      status: 302,
      headers: { Location: url, "Cache-Control": "no-store" },
    });
  },
);
