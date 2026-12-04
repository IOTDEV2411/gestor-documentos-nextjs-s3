// Tipos de fichero admitidos y su categoría (la categoría se usa para filtrar el listado).
//
// Se usa una lista blanca en lugar de aceptar cualquier tipo: un gestor documental no necesita
// ejecutables ni HTML, y rechazarlos con un 415 es más claro que guardarlos sin poder usarlos.

export const DOCUMENT_CATEGORIES = [
  "pdf",
  "image",
  "document",
  "spreadsheet",
  "presentation",
  "text",
  "archive",
] as const;

export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

export const CATEGORY_LABELS: Record<DocumentCategory, string> = {
  pdf: "PDF",
  image: "Imagen",
  document: "Documento",
  spreadsheet: "Hoja de cálculo",
  presentation: "Presentación",
  text: "Texto",
  archive: "Comprimido",
};

const CONTENT_TYPE_CATEGORIES: Record<string, DocumentCategory> = {
  "application/pdf": "pdf",
  "image/png": "image",
  "image/jpeg": "image",
  "image/gif": "image",
  "image/webp": "image",
  "image/svg+xml": "image",
  "application/msword": "document",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "document",
  "application/vnd.oasis.opendocument.text": "document",
  "application/rtf": "document",
  "application/vnd.ms-excel": "spreadsheet",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "spreadsheet",
  "application/vnd.oasis.opendocument.spreadsheet": "spreadsheet",
  "text/csv": "spreadsheet",
  "application/vnd.ms-powerpoint": "presentation",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "presentation",
  "application/vnd.oasis.opendocument.presentation": "presentation",
  "text/plain": "text",
  "text/markdown": "text",
  "application/json": "text",
  "application/zip": "archive",
  "application/x-zip-compressed": "archive",
};

// Algunos navegadores no informan del tipo de ciertos ficheros (p. ej. .md en Windows) y envían
// una cadena vacía; en ese caso se deduce de la extensión.
const EXTENSION_CONTENT_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  odt: "application/vnd.oasis.opendocument.text",
  rtf: "application/rtf",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  csv: "text/csv",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  odp: "application/vnd.oasis.opendocument.presentation",
  txt: "text/plain",
  md: "text/markdown",
  json: "application/json",
  zip: "application/zip",
};

export const ACCEPTED_EXTENSIONS = Object.keys(EXTENSION_CONTENT_TYPES).map((ext) => `.${ext}`);

// Devuelve el tipo MIME normalizado (sin parámetros como `; charset=utf-8`), deducido de la
// extensión si el navegador no lo envió.
export function resolveContentType(contentType: string, filename: string): string {
  const base = contentType.split(";")[0].trim().toLowerCase();
  if (base && base !== "application/octet-stream") return base;
  const extension = filename.includes(".") ? filename.split(".").pop()!.toLowerCase() : "";
  return EXTENSION_CONTENT_TYPES[extension] ?? base;
}

// Categoría del tipo MIME, o null si no está admitido.
export function categoryOf(contentType: string): DocumentCategory | null {
  return CONTENT_TYPE_CATEGORIES[contentType] ?? null;
}
