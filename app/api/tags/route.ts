import { connection } from "next/server";
import * as documents from "@/lib/documents/service";
import { withErrorHandling } from "@/lib/http";

// GET /api/tags  → etiquetas usadas en los documentos, con su número de usos.
export const GET = withErrorHandling(async () => {
  // Este GET no lee nada de la petición: sin `connection()`, Next.js intentaría prerenderizarlo
  // durante `next build` (y conectarse a MongoDB en ese momento). Así se ejecuta en cada petición.
  await connection();
  return Response.json(await documents.listTags());
});
