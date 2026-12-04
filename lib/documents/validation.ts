import { z } from "zod";
import { ValidationError } from "../errors";
import { SORT_OPTIONS } from "../types";
import { DOCUMENT_CATEGORIES } from "./file-types";
import {
  DESCRIPTION_MAX,
  FILENAME_MAX,
  METADATA_KEY_MAX,
  METADATA_KEY_PATTERN,
  METADATA_MAX,
  METADATA_VALUE_MAX,
  NAME_MAX,
  TAG_MAX,
  TAGS_MAX,
} from "./validation-limits";

// Esquemas de validación de las entradas de la API. Devuelven datos ya normalizados
// (espacios recortados, etiquetas en minúsculas y sin duplicados, valores por defecto).

const name = z
  .string({ error: "El nombre es obligatorio" })
  .trim()
  .min(1, "El nombre es obligatorio")
  .max(NAME_MAX, `El nombre no puede superar ${NAME_MAX} caracteres`);

const description = z
  .string({ error: "La descripción debe ser texto" })
  .trim()
  .max(DESCRIPTION_MAX, `La descripción no puede superar ${DESCRIPTION_MAX} caracteres`);

const tags = z
  .array(
    z
      .string({ error: "Cada etiqueta debe ser texto" })
      .trim()
      .toLowerCase()
      .min(1, "Las etiquetas no pueden estar vacías")
      .max(TAG_MAX, `Cada etiqueta puede tener como máximo ${TAG_MAX} caracteres`),
    { error: "Las etiquetas deben ser una lista de textos" },
  )
  .max(TAGS_MAX, `Como máximo ${TAGS_MAX} etiquetas`)
  .transform((list) => [...new Set(list)]);

export interface MetadataEntry {
  key: string;
  value: string;
}

const metadataKey = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "Las claves de metadatos no pueden estar vacías")
  .max(
    METADATA_KEY_MAX,
    `Cada clave de metadatos puede tener como máximo ${METADATA_KEY_MAX} caracteres`,
  )
  .regex(
    METADATA_KEY_PATTERN,
    "Las claves de metadatos empiezan por letra o número y solo admiten letras, números, espacios, _, - y .",
  );

// Metadatos personalizados: la API los recibe como objeto { clave: valor } y los devuelve como
// lista de pares, que es como se guardan en MongoDB (patrón "atributo": un solo índice sirve para
// buscar por cualquier clave). Las claves se normalizan a minúsculas y no pueden repetirse.
const metadata = z
  .record(
    z.string(),
    z
      .string({ error: "Cada valor de metadatos debe ser texto" })
      .trim()
      .min(1, "Los valores de metadatos no pueden estar vacíos")
      .max(
        METADATA_VALUE_MAX,
        `Cada valor de metadatos puede tener como máximo ${METADATA_VALUE_MAX} caracteres`,
      ),
    { error: "Los metadatos deben ser un objeto { clave: valor }" },
  )
  .transform((record, ctx) => {
    const entries = Object.entries(record);
    if (entries.length > METADATA_MAX) {
      ctx.addIssue({ code: "custom", message: `Como máximo ${METADATA_MAX} metadatos` });
      return z.NEVER;
    }
    const pairs: MetadataEntry[] = [];
    for (const [rawKey, value] of entries) {
      const key = metadataKey.safeParse(rawKey);
      if (!key.success) {
        ctx.addIssue({ code: "custom", path: [rawKey], message: key.error.issues[0].message });
      } else if (pairs.some((pair) => pair.key === key.data)) {
        ctx.addIssue({
          code: "custom",
          path: [rawKey],
          message: `Clave de metadatos repetida: "${key.data}"`,
        });
      } else {
        pairs.push({ key: key.data, value });
      }
    }
    return pairs;
  });

// POST /api/documents: metadatos + datos del fichero que el navegador va a subir.
export const createDocumentSchema = z.object({
  name,
  description: description.default(""),
  tags: tags.default([]),
  metadata: metadata.default([]),
  filename: z
    .string({ error: "Falta el nombre del fichero" })
    .trim()
    .min(1, "Falta el nombre del fichero")
    .max(FILENAME_MAX, `El nombre del fichero no puede superar ${FILENAME_MAX} caracteres`),
  contentType: z.string({ error: "Falta el tipo del fichero" }).trim().default(""),
  size: z
    .number({ error: "Falta el tamaño del fichero" })
    .int("El tamaño debe ser un número entero de bytes")
    .positive("El fichero está vacío"),
});
export type CreateDocumentInput = z.infer<typeof createDocumentSchema>;

// PATCH /api/documents/[id]: edición parcial de metadatos (al menos un campo).
export const updateDocumentSchema = z
  .strictObject(
    {
      name: name.optional(),
      description: description.optional(),
      tags: tags.optional(),
      // Reemplaza todos los metadatos personalizados ({} los borra todos).
      metadata: metadata.optional(),
    },
    {
      error: (issue) =>
        issue.code === "unrecognized_keys"
          ? "Solo se pueden editar name, description, tags y metadata"
          : "El cuerpo debe ser un objeto JSON",
    },
  )
  .refine((data) => Object.keys(data).length > 0, "Indica al menos un campo a modificar");
export type UpdateDocumentInput = z.infer<typeof updateDocumentSchema>;

// GET /api/documents: búsqueda, filtro, orden y paginación (query string).
export const listQuerySchema = z
  .object({
    q: z.string().trim().max(100, "La búsqueda no puede superar 100 caracteres").default(""),
    category: z
      .enum(DOCUMENT_CATEGORIES, {
        error: `Categoría no válida (${DOCUMENT_CATEGORIES.join(", ")})`,
      })
      .optional(),
    tag: z.string().trim().toLowerCase().max(TAG_MAX).optional(),
    // Filtro por metadato: documentos con esa clave (y, si se indica, exactamente ese valor).
    metaKey: z
      .string()
      .trim()
      .toLowerCase()
      .max(METADATA_KEY_MAX, `metaKey puede tener como máximo ${METADATA_KEY_MAX} caracteres`)
      .optional(),
    metaValue: z
      .string()
      .trim()
      .max(METADATA_VALUE_MAX, `metaValue puede tener como máximo ${METADATA_VALUE_MAX} caracteres`)
      .optional(),
    sort: z
      .enum(SORT_OPTIONS, { error: `Orden no válido (${SORT_OPTIONS.join(", ")})` })
      .default("newest"),
    page: z.coerce
      .number({ error: "page debe ser un número" })
      .int("page debe ser un entero")
      .min(1, "page debe ser 1 o mayor")
      .default(1),
    limit: z.coerce
      .number({ error: "limit debe ser un número" })
      .int("limit debe ser un entero")
      .min(1, "limit debe estar entre 1 y 50")
      .max(50, "limit debe estar entre 1 y 50")
      .default(10),
  })
  .refine((query) => !query.metaValue || query.metaKey, {
    message: "metaValue requiere metaKey",
    path: ["metaValue"],
  });
export type ListQuery = z.infer<typeof listQuerySchema>;

// Valida con el esquema y, si falla, lanza un ValidationError (400) con el detalle por campo.
export function parseOrThrow<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;

  const details: Record<string, string[]> = {};
  for (const issue of result.error.issues) {
    const field = issue.path.length > 0 ? issue.path.join(".") : "_";
    (details[field] ??= []).push(issue.message);
  }
  const firstMessage = result.error.issues[0]?.message ?? "Datos no válidos";
  throw new ValidationError(firstMessage, details);
}
