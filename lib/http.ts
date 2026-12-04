import { MongoServerSelectionError } from "mongodb";
import { unstable_rethrow } from "next/navigation";
import { AppError, ValidationError } from "./errors";
import type { ApiErrorBody } from "./types";

// Capa HTTP compartida por todos los Route Handlers: lectura del cuerpo JSON y conversión de
// errores en respuestas `{ error, details? }` con un código coherente. Así ningún handler
// responde con un 500 silencioso ni repite try/catch.

export function errorResponse(
  status: number,
  error: string,
  details?: ApiErrorBody["details"],
): Response {
  const body: ApiErrorBody = details ? { error, details } : { error };
  return Response.json(body, { status });
}

export function toErrorResponse(error: unknown): Response {
  if (error instanceof AppError) {
    return errorResponse(error.status, error.message, error.details);
  }
  if (error instanceof MongoServerSelectionError) {
    console.error("[api] MongoDB no disponible:", error.message);
    return errorResponse(503, "La base de datos no está disponible. Inténtalo de nuevo.");
  }
  console.error("[api] Error inesperado:", error);
  return errorResponse(500, "Error interno del servidor");
}

type Handler<Args extends unknown[]> = (...args: Args) => Promise<Response>;

// Envuelve un handler: cualquier error lanzado se convierte en su respuesta HTTP.
export function withErrorHandling<Args extends unknown[]>(handler: Handler<Args>): Handler<Args> {
  return async (...args) => {
    try {
      return await handler(...args);
    } catch (error) {
      // Las señales internas de Next.js (p. ej. la que interrumpe el prerenderizado al llamar a
      // `connection()` durante `next build`) no son errores de la app: se dejan pasar.
      unstable_rethrow(error);
      return toErrorResponse(error);
    }
  };
}

// Lee el cuerpo como JSON; un cuerpo vacío o mal formado es un 400, no un 500.
export async function readJson(request: Request): Promise<unknown> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    throw new ValidationError("El cuerpo debe ser JSON (Content-Type: application/json)");
  }
  try {
    return await request.json();
  } catch {
    throw new ValidationError("El cuerpo de la petición no es un JSON válido");
  }
}
