import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as listRoute, POST as createRoute } from "@/app/api/documents/route";
import { DELETE, GET as getRoute, PATCH } from "@/app/api/documents/[id]/route";
import { POST as confirmRoute } from "@/app/api/documents/[id]/confirm/route";
import { GET as downloadRoute } from "@/app/api/documents/[id]/download/route";
import { getCollection } from "@/lib/documents/repository";
import { closeMongoClient } from "@/lib/mongodb";
import { getObjectSize } from "@/lib/s3";
import type { CreateDocumentResponse, DocumentDTO, DocumentListResponse } from "@/lib/types";

// Flujo completo contra la infraestructura REAL: MongoDB y RustFS de docker-compose.yml.
// El navegador se simula con fetch: sube el fichero a la URL prefirmada y sigue la redirección
// de descarga. Comprueba también que la firma impide subir otro tipo o tamaño de fichero.

const BASE = "http://localhost:3000/api/documents";
const context = (id: string) => ({ params: Promise.resolve({ id }) });
const json = (method: string, body: unknown) =>
  new Request(BASE, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

const content = "Informe trimestral — ventas en alza 📈\n".repeat(50);
const bytes = new TextEncoder().encode(content);

beforeAll(async () => {
  const collection = await getCollection();
  if (!collection.dbName.endsWith("-e2e")) throw new Error("Los e2e deben usar una base *-e2e");
  await collection.deleteMany({});
});

afterAll(async () => {
  await closeMongoClient();
});

describe("flujo completo con RustFS y MongoDB reales", () => {
  let created: CreateDocumentResponse;

  it("crea el documento pendiente y devuelve una URL de subida firmada", async () => {
    const res = await createRoute(
      json("POST", {
        name: "Informe Q3",
        description: "Ventas del tercer trimestre",
        tags: ["Finanzas", "2026"],
        metadata: { Departamento: "Ventas", trimestre: "Q3" },
        filename: "informe Q3 — año.txt",
        contentType: "text/plain",
        size: bytes.byteLength,
      }),
    );
    expect(res.status).toBe(201);
    created = await res.json();
    expect(created.document.status).toBe("pending");
    expect(created.upload.url).toContain("X-Amz-Signature=");
  });

  it("confirmar antes de subir el fichero responde 409", async () => {
    const res = await confirmRoute(new Request(BASE), context(created.document.id));
    expect(res.status).toBe(409);
  });

  it("la firma rechaza un Content-Type distinto del anunciado", async () => {
    const res = await fetch(created.upload.url, {
      method: "PUT",
      headers: { "Content-Type": "application/pdf" },
      body: bytes,
    });
    expect(res.status).toBe(403);
  });

  it("la firma rechaza un tamaño distinto del anunciado", async () => {
    const res = await fetch(created.upload.url, {
      method: "PUT",
      headers: created.upload.headers,
      body: new Uint8Array([...bytes, 1, 2, 3]),
    });
    expect(res.status).toBe(403);
  });

  it("el navegador sube el fichero directamente a RustFS", async () => {
    const res = await fetch(created.upload.url, {
      method: "PUT",
      headers: created.upload.headers,
      body: bytes,
    });
    expect(res.status).toBe(200);
  });

  it("confirmar la subida deja el documento listo", async () => {
    const res = await confirmRoute(new Request(BASE), context(created.document.id));
    expect(res.status).toBe(200);
    expect(((await res.json()) as DocumentDTO).status).toBe("ready");
  });

  it("aparece en el listado y en la búsqueda", async () => {
    const res = await listRoute(new Request(`${BASE}?q=trimestre&tag=finanzas`));
    const list: DocumentListResponse = await res.json();
    expect(list.items.map((doc) => doc.id)).toEqual([created.document.id]);
  });

  it("filtra por un metadato personalizado (clave y valor)", async () => {
    const res = await listRoute(new Request(`${BASE}?metaKey=departamento&metaValue=Ventas`));
    const list: DocumentListResponse = await res.json();
    expect(list.items.map((doc) => doc.metadata)).toEqual([
      { departamento: "Ventas", trimestre: "Q3" },
    ]);
  });

  it("la descarga redirige a una URL firmada que devuelve el fichero original", async () => {
    const res = await downloadRoute(new Request(BASE), context(created.document.id));
    expect(res.status).toBe(302);
    const file = await fetch(res.headers.get("Location")!);
    expect(file.status).toBe(200);
    expect(await file.text()).toBe(content);
    expect(file.headers.get("content-disposition")).toContain(
      "filename*=UTF-8''informe%20Q3%20%E2%80%94%20a%C3%B1o.txt",
    );
  });

  it("edita los metadatos", async () => {
    const res = await PATCH(
      json("PATCH", { name: "Informe Q3 (final)", metadata: { departamento: "Ventas" } }),
      context(created.document.id),
    );
    expect(res.status).toBe(200);
    const doc: DocumentDTO = await res.json();
    expect(doc.name).toBe("Informe Q3 (final)");
    expect(doc.metadata).toEqual({ departamento: "Ventas" });
  });

  it("borra el fichero de RustFS y los metadatos de MongoDB", async () => {
    const { s3Key } = (await (await getCollection()).findOne({}))!;
    expect(await getObjectSize(s3Key)).toBe(bytes.byteLength);

    const res = await DELETE(new Request(BASE), context(created.document.id));
    expect(res.status).toBe(204);
    expect((await getRoute(new Request(BASE), context(created.document.id))).status).toBe(404);
    expect(await getObjectSize(s3Key)).toBeNull();
  });
});
