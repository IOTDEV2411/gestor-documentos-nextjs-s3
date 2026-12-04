import {
  DeleteObjectCommand,
  HeadObjectCommand,
  NotFound,
  S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3";
import { mockClient } from "aws-sdk-client-mock";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as listRoute, POST as createRoute } from "@/app/api/documents/route";
import { DELETE, GET as getRoute, PATCH } from "@/app/api/documents/[id]/route";
import { POST as confirmRoute } from "@/app/api/documents/[id]/confirm/route";
import { GET as downloadRoute } from "@/app/api/documents/[id]/download/route";
import { GET as tagsRoute } from "@/app/api/tags/route";
import { getCollection } from "@/lib/documents/repository";
import { STALE_PENDING_MS } from "@/lib/documents/service";
import { closeMongoClient } from "@/lib/mongodb";
import type { CreateDocumentResponse, DocumentDTO, DocumentListResponse } from "@/lib/types";
import {
  BASE,
  MISSING_ID,
  clearTestDatabase,
  context,
  insertRecord,
  jsonRequest,
} from "../helpers/documents";

// Tests de integración: Route Handlers reales + MongoDB real (base `documents-test`) + S3 simulado.
// Las URLs prefirmadas se generan de verdad (firmar no requiere red); lo que se simula son las
// llamadas a S3 (HeadObject, DeleteObject). El flujo contra RustFS real está en tests/e2e.

vi.mock("next/server", () => ({ connection: async () => {} }));

const s3 = mockClient(S3Client);

const validBody = {
  name: "Contrato de alquiler",
  description: "Firmado en noviembre",
  tags: ["Contratos", "vivienda", "contratos"],
  metadata: { Arrendador: "Inmobiliaria Sol", año: "2026" },
  filename: "contrato alquiler.pdf",
  contentType: "application/pdf",
  size: 2048,
};

async function create(body: unknown = validBody) {
  return createRoute(jsonRequest("POST", BASE, body));
}

async function list(query = ""): Promise<DocumentListResponse> {
  const res = await listRoute(new Request(`${BASE}${query}`));
  expect(res.status).toBe(200);
  return res.json();
}

const s3Error = (status: number) =>
  new S3ServiceException({
    name: "InternalError",
    $fault: "server",
    $metadata: { httpStatusCode: status },
  });

beforeEach(async () => {
  s3.reset();
  s3.on(DeleteObjectCommand).resolves({});
  vi.spyOn(console, "error").mockImplementation(() => {});
  await clearTestDatabase();
});

afterAll(async () => {
  await closeMongoClient();
});

describe("POST /api/documents (iniciar subida)", () => {
  it("crea el documento pendiente y devuelve una URL PUT firmada", async () => {
    const res = await create();
    expect(res.status).toBe(201);
    const { document, upload }: CreateDocumentResponse = await res.json();

    expect(document).toMatchObject({
      name: "Contrato de alquiler",
      tags: ["contratos", "vivienda"], // minúsculas y sin duplicados
      metadata: { arrendador: "Inmobiliaria Sol", año: "2026" }, // claves en minúsculas
      originalFilename: "contrato alquiler.pdf",
      category: "pdf",
      size: 2048,
      status: "pending",
    });
    expect(upload.method).toBe("PUT");
    expect(upload.headers).toEqual({ "Content-Type": "application/pdf" });
    const url = new URL(upload.url);
    expect(url.origin).toBe("http://s3.test.local");
    expect(url.pathname).toBe(`/documents-test/${document.id}/contrato-alquiler.pdf`);
    expect(url.searchParams.get("X-Amz-Expires")).toBe("600");
    expect(url.searchParams.get("X-Amz-SignedHeaders")).toContain("content-length");
    expect(url.searchParams.get("X-Amz-SignedHeaders")).toContain("content-type");
    expect(url.search).not.toContain("x-amz-checksum");
  });

  it("los documentos pendientes no aparecen en el listado", async () => {
    await create();
    expect((await list()).total).toBe(0);
  });

  it("deduce el tipo por la extensión si el navegador no lo envía", async () => {
    const res = await create({ ...validBody, filename: "notas.md", contentType: "" });
    expect(res.status).toBe(201);
    const { document }: CreateDocumentResponse = await res.json();
    expect(document).toMatchObject({ contentType: "text/markdown", category: "text" });
  });

  it("400 con el detalle por campo si los datos no son válidos", async () => {
    const res = await create({ name: "  ", filename: "", size: 0, tags: "no-es-lista" });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("El nombre es obligatorio");
    expect(Object.keys(body.details).sort()).toEqual(["filename", "name", "size", "tags"]);
  });

  it("400 si los metadatos personalizados no son válidos", async () => {
    const res = await create({ ...validBody, metadata: { Cliente: "A", cliente: "B" } });
    expect(res.status).toBe(400);
    expect((await res.json()).details).toEqual({
      "metadata.cliente": ['Clave de metadatos repetida: "cliente"'],
    });
  });

  it("400 si el cuerpo no es JSON o no es JSON válido", async () => {
    expect((await create("{roto")).status).toBe(400);
    const text = await createRoute(new Request(BASE, { method: "POST", body: "hola" }));
    expect(text.status).toBe(400);
    expect((await text.json()).error).toContain("JSON");
  });

  it("413 si el fichero supera el tamaño máximo", async () => {
    const res = await create({ ...validBody, size: 5 * 1024 * 1024 + 1 });
    expect(res.status).toBe(413);
    expect((await res.json()).error).toContain("5 MB");
  });

  it("415 si el tipo de fichero no está admitido", async () => {
    const res = await create({ ...validBody, filename: "setup.exe", contentType: "" });
    expect(res.status).toBe(415);
  });

  it("limpia las subidas pendientes abandonadas al crear otra", async () => {
    const stale = await insertRecord({
      status: "pending",
      createdAt: new Date(Date.now() - STALE_PENDING_MS - 1000),
    });
    const recent = await insertRecord({ status: "pending", createdAt: new Date() });

    expect((await create()).status).toBe(201);

    const collection = await getCollection();
    expect(await collection.findOne({ _id: stale._id })).toBeNull();
    expect(await collection.findOne({ _id: recent._id })).not.toBeNull();
    expect(s3.commandCalls(DeleteObjectCommand)[0].args[0].input.Key).toBe(stale.s3Key);
  });
});

describe("POST /api/documents/:id/confirm", () => {
  async function createPending() {
    const { document }: CreateDocumentResponse = await (await create()).json();
    return document;
  }

  it("marca el documento como listo si el fichero está en S3 con el tamaño anunciado", async () => {
    const doc = await createPending();
    s3.on(HeadObjectCommand).resolves({ ContentLength: 2048 });

    const res = await confirmRoute(new Request(BASE), context(doc.id));
    expect(res.status).toBe(200);
    expect(((await res.json()) as DocumentDTO).status).toBe("ready");
    expect((await list()).total).toBe(1);

    // Confirmar otra vez es idempotente y no vuelve a consultar S3.
    expect((await confirmRoute(new Request(BASE), context(doc.id))).status).toBe(200);
    expect(s3.commandCalls(HeadObjectCommand)).toHaveLength(1);
  });

  it("409 si el fichero aún no se ha subido", async () => {
    const doc = await createPending();
    s3.on(HeadObjectCommand).rejects(new NotFound({ message: "NotFound", $metadata: {} }));

    const res = await confirmRoute(new Request(BASE), context(doc.id));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain("aún no se ha subido");
  });

  it("409 y borra el objeto si el tamaño no coincide", async () => {
    const doc = await createPending();
    s3.on(HeadObjectCommand).resolves({ ContentLength: 99 });

    const res = await confirmRoute(new Request(BASE), context(doc.id));
    expect(res.status).toBe(409);
    expect(s3.commandCalls(DeleteObjectCommand)).toHaveLength(1);
  });

  it("502 si S3 falla", async () => {
    const doc = await createPending();
    s3.on(HeadObjectCommand).rejects(s3Error(500));

    const res = await confirmRoute(new Request(BASE), context(doc.id));
    expect(res.status).toBe(502);
    expect((await res.json()).error).toContain("almacenamiento");
  });

  it("404 si el documento no existe y 400 si el id no es válido", async () => {
    expect((await confirmRoute(new Request(BASE), context(MISSING_ID))).status).toBe(404);
    expect((await confirmRoute(new Request(BASE), context("123"))).status).toBe(400);
  });
});

describe("GET /api/documents (listar y buscar)", () => {
  it("lista los más recientes primero, con paginación", async () => {
    for (let i = 0; i < 12; i++) await insertRecord();

    const first = await list("?limit=5");
    expect(first).toMatchObject({ total: 12, page: 1, limit: 5, totalPages: 3 });
    // insertRecord numera los documentos en orden de creación: el más reciente tiene el número mayor.
    const numbers = first.items.map((doc) => Number(doc.name.split(" ")[1]));
    expect(numbers).toEqual([...numbers].sort((a, b) => b - a));
    const createdAt = first.items.map((doc) => doc.createdAt);
    expect(createdAt).toEqual([...createdAt].sort().reverse());

    const last = await list("?limit=5&page=3");
    expect(last.items).toHaveLength(2);
  });

  it("busca sin distinguir mayúsculas en nombre, descripción, fichero y etiquetas", async () => {
    await insertRecord({ name: "Factura luz" });
    await insertRecord({ description: "Recibo de la FACTURA del agua" });
    await insertRecord({ originalFilename: "factura-gas.pdf" });
    await insertRecord({ tags: ["facturas"] });
    await insertRecord({ name: "Contrato" });

    expect((await list("?q=factura")).total).toBe(4);
  });

  it("la búsqueda de texto también encuentra los valores de los metadatos", async () => {
    await insertRecord({ metadata: [{ key: "proveedor", value: "Iberdrola Clientes" }] });
    await insertRecord({ name: "Otro" });

    expect((await list("?q=iberdrola")).items.map((doc) => doc.metadata)).toEqual([
      { proveedor: "Iberdrola Clientes" },
    ]);
  });

  it("filtra por metadato: por clave, o por clave y valor exacto", async () => {
    await insertRecord({ metadata: [{ key: "cliente", value: "ACME" }] });
    await insertRecord({
      metadata: [
        { key: "cliente", value: "Globex" },
        { key: "ejercicio", value: "ACME" }, // mismo valor en otra clave: no debe coincidir
      ],
    });
    await insertRecord(); // sin metadatos (documento anterior a la funcionalidad)

    expect((await list("?metaKey=Cliente")).total).toBe(2);
    expect((await list("?metaKey=cliente&metaValue=ACME")).total).toBe(1);
    expect((await list("?metaKey=cliente&metaValue=acme")).total).toBe(0); // valor exacto
    const res = await listRoute(new Request(`${BASE}?metaValue=ACME`));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("metaValue requiere metaKey");
  });

  it("trata la búsqueda como texto literal, no como expresión regular", async () => {
    await insertRecord({ name: "informe.v2" });
    await insertRecord({ name: "informeXv2" });

    expect((await list("?q=informe.v2")).items.map((doc) => doc.name)).toEqual(["informe.v2"]);
    expect((await list("?q=(")).total).toBe(0);
  });

  it("filtra por categoría y por etiqueta", async () => {
    await insertRecord({ category: "pdf", tags: ["hogar"] });
    await insertRecord({ category: "image", contentType: "image/png", tags: ["hogar"] });
    await insertRecord({ category: "image", contentType: "image/png", tags: ["viajes"] });

    expect((await list("?category=image")).total).toBe(2);
    expect((await list("?tag=hogar")).total).toBe(2);
    expect((await list("?category=image&tag=HOGAR")).total).toBe(1);
  });

  it("ordena por nombre, tamaño o antigüedad", async () => {
    await insertRecord({ name: "Beta", size: 10 });
    await insertRecord({ name: "Alfa", size: 300 });
    await insertRecord({ name: "Gamma", size: 20 });

    const names = async (sort: string) => (await list(`?sort=${sort}`)).items.map((d) => d.name);
    expect(await names("name")).toEqual(["Alfa", "Beta", "Gamma"]);
    expect(await names("size")).toEqual(["Alfa", "Gamma", "Beta"]);
    expect(await names("oldest")).toEqual(["Beta", "Alfa", "Gamma"]);
  });

  it("400 si los parámetros no son válidos", async () => {
    const res = await listRoute(new Request(`${BASE}?page=0&limit=500&sort=azar&category=video`));
    expect(res.status).toBe(400);
    const { details } = await res.json();
    expect(Object.keys(details).sort()).toEqual(["category", "limit", "page", "sort"]);
  });
});

describe("GET /api/documents/:id", () => {
  it("devuelve los metadatos (sin la clave interna de S3)", async () => {
    const record = await insertRecord({ name: "Detalle" });
    const res = await getRoute(new Request(BASE), context(record._id.toHexString()));
    expect(res.status).toBe(200);
    const doc = await res.json();
    expect(doc).toMatchObject({ id: record._id.toHexString(), name: "Detalle", metadata: {} });
    expect(doc).not.toHaveProperty("s3Key");
  });

  it("404 si no existe y 400 si el id no es válido", async () => {
    expect((await getRoute(new Request(BASE), context(MISSING_ID))).status).toBe(404);
    expect((await getRoute(new Request(BASE), context("zzz"))).status).toBe(400);
  });
});

describe("PATCH /api/documents/:id (editar metadatos)", () => {
  const patch = (id: string, body: unknown) =>
    PATCH(jsonRequest("PATCH", `${BASE}/${id}`, body), context(id));

  it("actualiza solo los campos enviados y normaliza las etiquetas", async () => {
    const record = await insertRecord({ name: "Antes", description: "Se mantiene" });
    const res = await patch(record._id.toHexString(), { name: " Después ", tags: ["A", "a", "B"] });
    expect(res.status).toBe(200);
    const doc: DocumentDTO = await res.json();
    expect(doc).toMatchObject({ name: "Después", description: "Se mantiene", tags: ["a", "b"] });
    expect(new Date(doc.updatedAt).getTime()).toBeGreaterThan(record.updatedAt.getTime());
  });

  it("reemplaza los metadatos personalizados ({} los borra todos)", async () => {
    const record = await insertRecord({ metadata: [{ key: "cliente", value: "ACME" }] });
    const id = record._id.toHexString();

    const replaced: DocumentDTO = await (
      await patch(id, { metadata: { Proyecto: "Faro", cliente: "Globex" } })
    ).json();
    expect(replaced.metadata).toEqual({ proyecto: "Faro", cliente: "Globex" });

    const cleared: DocumentDTO = await (await patch(id, { metadata: {} })).json();
    expect(cleared.metadata).toEqual({});
  });

  it("400 si no se envía ningún campo, un campo no editable o un valor no válido", async () => {
    const id = (await insertRecord())._id.toHexString();
    expect((await (await patch(id, {})).json()).error).toBe("Indica al menos un campo a modificar");
    expect((await (await patch(id, { size: 1 })).json()).error).toBe(
      "Solo se pueden editar name, description, tags y metadata",
    );
    expect((await patch(id, { name: "" })).status).toBe(400);
    expect((await patch(id, ["name"])).status).toBe(400);
    expect(
      (
        await patch(id, {
          tags: Array(11)
            .fill("x")
            .map((x, i) => x + i),
        })
      ).status,
    ).toBe(400);
  });

  it("404 si no existe", async () => {
    expect((await patch(MISSING_ID, { name: "X" })).status).toBe(404);
  });
});

describe("DELETE /api/documents/:id", () => {
  it("borra el fichero de S3 y después los metadatos", async () => {
    const record = await insertRecord();
    const id = record._id.toHexString();

    const res = await DELETE(new Request(BASE), context(id));
    expect(res.status).toBe(204);
    expect(s3.commandCalls(DeleteObjectCommand)[0].args[0].input).toEqual({
      Bucket: "documents-test",
      Key: record.s3Key,
    });
    expect((await getRoute(new Request(BASE), context(id))).status).toBe(404);
  });

  it("si S3 falla, responde 502 y conserva los metadatos para reintentar", async () => {
    const record = await insertRecord();
    s3.on(DeleteObjectCommand).rejects(s3Error(503));

    const res = await DELETE(new Request(BASE), context(record._id.toHexString()));
    expect(res.status).toBe(502);
    expect(await (await getCollection()).findOne({ _id: record._id })).not.toBeNull();
  });

  it("si el objeto ya no existe en S3, borra igualmente los metadatos", async () => {
    const record = await insertRecord();
    s3.on(DeleteObjectCommand).rejects(s3Error(404));
    expect((await DELETE(new Request(BASE), context(record._id.toHexString()))).status).toBe(204);
  });

  it("404 si no existe", async () => {
    expect((await DELETE(new Request(BASE), context(MISSING_ID))).status).toBe(404);
  });
});

describe("GET /api/documents/:id/download", () => {
  it("redirige (302) a una URL firmada de corta duración que fuerza la descarga", async () => {
    const record = await insertRecord({ originalFilename: "Año 2026 (copia).pdf" });
    const res = await downloadRoute(new Request(BASE), context(record._id.toHexString()));

    expect(res.status).toBe(302);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const location = new URL(res.headers.get("Location")!);
    expect(location.pathname).toBe(`/documents-test/${record.s3Key}`);
    expect(location.searchParams.get("X-Amz-Expires")).toBe("60");
    expect(location.searchParams.get("response-content-disposition")).toBe(
      `attachment; filename="Ano 2026 (copia).pdf"; filename*=UTF-8''A%C3%B1o%202026%20%28copia%29.pdf`,
    );
  });

  it("409 si el fichero aún no se ha confirmado y 404 si no existe", async () => {
    const pending = await insertRecord({ status: "pending" });
    expect(
      (await downloadRoute(new Request(BASE), context(pending._id.toHexString()))).status,
    ).toBe(409);
    expect((await downloadRoute(new Request(BASE), context(MISSING_ID))).status).toBe(404);
  });
});

describe("GET /api/tags", () => {
  it("cuenta las etiquetas de los documentos listos, las más usadas primero", async () => {
    await insertRecord({ tags: ["hogar", "facturas"] });
    await insertRecord({ tags: ["hogar"] });
    await insertRecord({ tags: ["oculta"], status: "pending" });

    const res = await tagsRoute();
    expect(await res.json()).toEqual([
      { tag: "hogar", count: 2 },
      { tag: "facturas", count: 1 },
    ]);
  });
});
