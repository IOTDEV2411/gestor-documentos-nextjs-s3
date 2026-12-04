import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ApiClientError,
  deleteDocument,
  downloadUrl,
  listDocuments,
  updateDocument,
  uploadDocument,
} from "@/lib/api-client";

// Cliente de la API del navegador, con fetch y XMLHttpRequest simulados.

const fetchMock = vi.fn<typeof fetch>();

// XMLHttpRequest mínimo: registra la petición y responde con el estado configurado.
class FakeXhr {
  static status = 200;
  static networkError = false;
  static last: FakeXhr;
  method = "";
  url = "";
  headers: Record<string, string> = {};
  body: unknown;
  status = 0;
  upload: {
    onprogress?: (e: { lengthComputable: boolean; loaded: number; total: number }) => void;
  } = {};
  onload?: () => void;
  onerror?: () => void;
  constructor() {
    FakeXhr.last = this;
  }
  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  send(body: unknown) {
    this.body = body;
    queueMicrotask(() => {
      if (FakeXhr.networkError) return this.onerror?.();
      this.upload.onprogress?.({ lengthComputable: true, loaded: 50, total: 100 });
      this.upload.onprogress?.({ lengthComputable: true, loaded: 100, total: 100 });
      this.status = FakeXhr.status;
      this.onload?.();
    });
  }
}

const json = (status: number, body: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status });

beforeEach(() => {
  fetchMock.mockReset();
  FakeXhr.status = 200;
  FakeXhr.networkError = false;
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("XMLHttpRequest", FakeXhr);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("listDocuments", () => {
  it("construye la query sin parámetros vacíos", async () => {
    fetchMock.mockResolvedValue(json(200, { items: [], total: 0 }));
    await listDocuments({ q: "", tag: "hogar", sort: "name", page: 2, limit: 10 });
    expect(fetchMock.mock.calls[0][0]).toBe("/api/documents?tag=hogar&sort=name&page=2&limit=10");
  });

  it("convierte la respuesta de error en ApiClientError con el mensaje de la API", async () => {
    fetchMock.mockResolvedValue(json(400, { error: "Orden no válido" }));
    await expect(listDocuments({ q: "", sort: "name", page: 1, limit: 10 })).rejects.toEqual(
      new ApiClientError(400, "Orden no válido"),
    );
  });

  it("da un mensaje claro si el servidor no responde o no devuelve JSON", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(listDocuments({ q: "", sort: "name", page: 1, limit: 10 })).rejects.toThrow(
      "No se pudo contactar con el servidor",
    );
    fetchMock.mockResolvedValueOnce(new Response("<html>", { status: 502 }));
    await expect(listDocuments({ q: "", sort: "name", page: 1, limit: 10 })).rejects.toThrow(
      "Error 502 del servidor",
    );
  });

  it("deja pasar la cancelación (AbortError) sin convertirla", async () => {
    fetchMock.mockRejectedValue(new DOMException("aborted", "AbortError"));
    await expect(listDocuments({ q: "", sort: "name", page: 1, limit: 10 })).rejects.toThrow(
      "aborted",
    );
  });
});

describe("updateDocument, deleteDocument y downloadUrl", () => {
  it("usan el método y la ruta correctos", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { id: "1", name: "Nuevo" }));
    expect(await updateDocument("1", { name: "Nuevo" })).toMatchObject({ name: "Nuevo" });
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: "PATCH", body: '{"name":"Nuevo"}' });

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect(await deleteDocument("1")).toBeUndefined();
    expect(fetchMock.mock.calls[1]).toEqual(["/api/documents/1", { method: "DELETE" }]);

    expect(downloadUrl("1")).toBe("/api/documents/1/download");
  });
});

describe("uploadDocument", () => {
  const file = new File(["hola"], "notas.txt", { type: "text/plain" });
  const created = {
    document: { id: "abc" },
    upload: { url: "http://s3/put", method: "PUT", headers: { "Content-Type": "text/plain" } },
  };

  it("crea, sube a S3 con progreso y confirma", async () => {
    fetchMock
      .mockResolvedValueOnce(json(201, created))
      .mockResolvedValueOnce(json(200, { id: "abc", status: "ready" }));
    const progress: number[] = [];

    const doc = await uploadDocument(
      { file, name: "Notas", description: "", tags: ["a"], metadata: { cliente: "ACME" } },
      (percent) => progress.push(percent),
    );

    expect(doc).toEqual({ id: "abc", status: "ready" });
    expect(JSON.parse(fetchMock.mock.calls[0][1]!.body as string)).toEqual({
      name: "Notas",
      description: "",
      tags: ["a"],
      metadata: { cliente: "ACME" },
      filename: "notas.txt",
      contentType: "text/plain",
      size: 4,
    });
    expect(FakeXhr.last).toMatchObject({
      method: "PUT",
      url: "http://s3/put",
      headers: { "Content-Type": "text/plain" },
      body: file,
    });
    expect(progress).toEqual([50, 100]);
    expect(fetchMock.mock.calls[1]).toEqual(["/api/documents/abc/confirm", { method: "POST" }]);
  });

  it("si S3 rechaza la subida, borra el documento pendiente y propaga el error", async () => {
    FakeXhr.status = 403;
    fetchMock
      .mockResolvedValueOnce(json(201, created))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    await expect(
      uploadDocument({ file, name: "N", description: "", tags: [], metadata: {} }),
    ).rejects.toThrow("El almacenamiento rechazó el fichero (403)");
    expect(fetchMock.mock.calls[1]).toEqual(["/api/documents/abc", { method: "DELETE" }]);
  });

  it("un error de red en la subida (p. ej. CORS) da un mensaje claro", async () => {
    FakeXhr.networkError = true;
    fetchMock
      .mockResolvedValueOnce(json(201, created))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    await expect(
      uploadDocument({ file, name: "N", description: "", tags: [], metadata: {} }),
    ).rejects.toThrow("No se pudo subir el fichero al almacenamiento");
  });

  it("si la API rechaza los metadatos, no intenta subir nada", async () => {
    fetchMock.mockResolvedValueOnce(json(415, { error: "Tipo de fichero no admitido" }));
    await expect(
      uploadDocument({ file, name: "N", description: "", tags: [], metadata: {} }),
    ).rejects.toThrow("Tipo de fichero no admitido");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
