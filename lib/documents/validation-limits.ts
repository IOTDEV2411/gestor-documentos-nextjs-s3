// Límites de los metadatos, compartidos por la validación de la API y los formularios de la UI
// (este fichero no importa nada, para no arrastrar zod al navegador).

export const NAME_MAX = 120;
export const DESCRIPTION_MAX = 1000;
export const TAGS_MAX = 10;
export const TAG_MAX = 30;
export const FILENAME_MAX = 255;

// Metadatos personalizados (pares clave/valor, p. ej. { cliente: "ACME", ejercicio: "2026" }).
export const METADATA_MAX = 20;
export const METADATA_KEY_MAX = 40;
export const METADATA_VALUE_MAX = 200;
// Clave: empieza por letra o número; después letras, números, espacios, "_", "-" o ".".
export const METADATA_KEY_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} _.-]*$/u;

// Tamaño máximo de fichero por defecto, en MB (configurable con MAX_UPLOAD_MB).
export const DEFAULT_MAX_UPLOAD_MB = 25;
