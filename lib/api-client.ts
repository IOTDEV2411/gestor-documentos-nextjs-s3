// Cliente de la API para los componentes React. Centraliza las llamadas `fetch`, convierte las
// respuestas de error `{ error }` en excepciones con mensaje legible e implementa el flujo de
// subida en tres pasos (crear → subir a S3 con la URL prefirmada → confirmar).

import type {
  ApiErrorBody,
  CreateDocumentResponse,
  DocumentDTO,
  DocumentListResponse,
  SortOption,
} from "./types";
import type { DocumentCategory } from "./documents/file-types";

export class ApiClientError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiClientError(0, "No se pudo contactar con el servidor. Revisa tu conexión.");
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as ApiErrorBody | null;
    throw new ApiClientError(res.status, body?.error ?? `Error ${res.status} del servidor`);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

const jsonInit = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export interface ListParams {
  q: string;
  category?: DocumentCategory;
  tag?: string;
  metaKey?: string;
  metaValue?: string;
  sort: SortOption;
  page: number;
  limit: number;
}

export function listDocuments(params: ListParams, signal?: AbortSignal) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  return request<DocumentListResponse>(`/api/documents?${search}`, { signal });
}

export function listTags(signal?: AbortSignal) {
  return request<{ tag: string; count: number }[]>("/api/tags", { signal });
}

export function updateDocument(
  id: string,
  changes: Partial<Pick<DocumentDTO, "name" | "description" | "tags" | "metadata">>,
) {
  return request<DocumentDTO>(`/api/documents/${id}`, jsonInit("PATCH", changes));
}

export function deleteDocument(id: string) {
  return request<void>(`/api/documents/${id}`, { method: "DELETE" });
}

export function downloadUrl(id: string): string {
  return `/api/documents/${id}/download`;
}

// Sube el fichero a S3 con XMLHttpRequest, que (a diferencia de fetch) informa del progreso.
function putFile(
  upload: CreateDocumentResponse["upload"],
  file: File,
  onProgress: (percent: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(upload.method, upload.url);
    for (const [name, value] of Object.entries(upload.headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(
            new ApiClientError(xhr.status, `El almacenamiento rechazó el fichero (${xhr.status})`),
          );
    // Un error de red aquí suele ser CORS mal configurado en el bucket o el almacenamiento caído.
    xhr.onerror = () =>
      reject(new ApiClientError(0, "No se pudo subir el fichero al almacenamiento"));
    xhr.send(file);
  });
}

export interface UploadInput {
  file: File;
  name: string;
  description: string;
  tags: string[];
  metadata: Record<string, string>;
}

export async function uploadDocument(
  input: UploadInput,
  onProgress: (percent: number) => void = () => {},
): Promise<DocumentDTO> {
  const created = await request<CreateDocumentResponse>(
    "/api/documents",
    jsonInit("POST", {
      name: input.name,
      description: input.description,
      tags: input.tags,
      metadata: input.metadata,
      filename: input.file.name,
      contentType: input.file.type,
      size: input.file.size,
    }),
  );
  try {
    await putFile(created.upload, input.file, onProgress);
    return await request<DocumentDTO>(`/api/documents/${created.document.id}/confirm`, {
      method: "POST",
    });
  } catch (error) {
    // Si la subida falla, se borra el documento pendiente para no dejar restos.
    await deleteDocument(created.document.id).catch(() => {});
    throw error;
  }
}
