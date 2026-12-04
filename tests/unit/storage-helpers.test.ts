import { describe, expect, it } from "vitest";
import { buildListFilter, escapeRegex, parseObjectId } from "@/lib/documents/repository";
import { safeKeySegment } from "@/lib/documents/service";
import { contentDisposition } from "@/lib/s3";

describe("safeKeySegment (nombre del fichero en la clave de S3)", () => {
  it.each([
    ["Informe final.pdf", "Informe-final.pdf"],
    ["Año 2026 — copia (1).docx", "Ano-2026-copia-1-.docx"],
    ["../../etc/passwd", "etc-passwd"],
    ["日本語", "fichero"],
  ])("%s → %s", (input, expected) => {
    expect(safeKeySegment(input)).toBe(expected);
  });

  it("limita la longitud conservando la extensión", () => {
    const key = safeKeySegment(`${"a".repeat(300)}.pdf`);
    expect(key).toHaveLength(100);
    expect(key.endsWith(".pdf")).toBe(true);
  });
});

describe("contentDisposition", () => {
  it("incluye un nombre ASCII de respaldo y el nombre UTF-8 codificado", () => {
    expect(contentDisposition('informe "Q3" año.pdf')).toBe(
      `attachment; filename="informe _Q3_ ano.pdf"; filename*=UTF-8''informe%20%22Q3%22%20a%C3%B1o.pdf`,
    );
  });
});

describe("parseObjectId", () => {
  it("acepta 24 caracteres hexadecimales y rechaza lo demás", () => {
    expect(parseObjectId("665f1c2b9d3e4a0012345678")?.toHexString()).toBe(
      "665f1c2b9d3e4a0012345678",
    );
    expect(parseObjectId("123")).toBeNull();
    expect(parseObjectId("zzzzzzzzzzzzzzzzzzzzzzzz")).toBeNull();
  });
});

describe("buildListFilter", () => {
  it("solo muestra documentos listos y escapa la búsqueda", () => {
    const filter = buildListFilter({ q: "a.b*", category: "pdf", tag: "hogar" });
    expect(filter).toMatchObject({ status: "ready", category: "pdf", tags: "hogar" });
    expect((filter.$or![0].name as RegExp).source).toBe(escapeRegex("a.b*"));
    expect(buildListFilter({ q: "" })).toEqual({ status: "ready" });
  });
});
