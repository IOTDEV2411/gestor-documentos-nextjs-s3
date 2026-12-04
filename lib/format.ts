// Formato de datos para la interfaz (sin dependencias: se usa en Client Components).

const UNITS = ["B", "KB", "MB", "GB"];

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const decimals = unit === 0 || value >= 10 ? 0 : 1;
  return `${value.toFixed(decimals).replace(".", ",")} ${UNITS[unit]}`;
}

const dateFormatter = new Intl.DateTimeFormat("es-ES", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "—" : dateFormatter.format(date);
}

// "factura, 2026 ,Factura" → ["factura", "2026"]
export function parseTags(text: string): string[] {
  const tags = text
    .split(",")
    .map((tag) => tag.trim().toLowerCase())
    .filter(Boolean);
  return [...new Set(tags)];
}

// Filas del editor de metadatos clave/valor de los formularios.
export interface MetadataRow {
  id: number;
  key: string;
  value: string;
}

let nextRowId = 0;

export function newMetadataRow(key = "", value = ""): MetadataRow {
  nextRowId += 1;
  return { id: nextRowId, key, value };
}

export function metadataToRows(metadata: Record<string, string>): MetadataRow[] {
  return Object.entries(metadata).map(([key, value]) => newMetadataRow(key, value));
}

// Convierte las filas del formulario en el objeto que espera la API. Ignora las filas vacías y
// normaliza las claves como la API (minúsculas, sin espacios en los extremos) para detectar
// repeticiones antes de enviar. La validación completa la hace la API.
export function rowsToMetadata(
  rows: MetadataRow[],
): { metadata: Record<string, string>; error?: undefined } | { error: string } {
  const metadata: Record<string, string> = {};
  for (const row of rows) {
    const key = row.key.trim().toLowerCase();
    const value = row.value.trim();
    if (!key && !value) continue;
    if (!key || !value) return { error: "Cada metadato necesita clave y valor" };
    if (Object.hasOwn(metadata, key)) return { error: `Clave de metadatos repetida: "${key}"` };
    metadata[key] = value;
  }
  return { metadata };
}

// true si los dos objetos de metadatos tienen las mismas claves y valores (sin importar el orden).
export function sameMetadata(a: Record<string, string>, b: Record<string, string>): boolean {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => b[key] === a[key]);
}
