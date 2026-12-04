// Tipos compartidos entre la API y los componentes React. Este fichero no importa nada del
// servidor (MongoDB, S3), así que se puede usar en Client Components.

import type { DocumentCategory } from "./documents/file-types";

export type DocumentStatus = "pending" | "ready";

export const SORT_OPTIONS = ["newest", "oldest", "name", "size"] as const;
export type SortOption = (typeof SORT_OPTIONS)[number];

// Documento tal como lo devuelve la API (JSON).
export interface DocumentDTO {
  id: string;
  name: string;
  description: string;
  tags: string[];
  // Metadatos personalizados clave/valor (claves en minúsculas).
  metadata: Record<string, string>;
  originalFilename: string;
  contentType: string;
  category: DocumentCategory;
  size: number;
  status: DocumentStatus;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentListResponse {
  items: DocumentDTO[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// Respuesta de POST /api/documents: el documento (pendiente) y la URL para subir el fichero.
export interface CreateDocumentResponse {
  document: DocumentDTO;
  upload: {
    url: string;
    method: "PUT";
    headers: Record<string, string>;
    expiresIn: number;
  };
}

// Cuerpo de todas las respuestas de error de la API.
export interface ApiErrorBody {
  error: string;
  details?: Record<string, string[]>;
}
