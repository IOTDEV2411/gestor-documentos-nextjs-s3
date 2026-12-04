import { describe, expect, it } from "vitest";
import { ValidationError } from "@/lib/errors";
import {
  createDocumentSchema,
  listQuerySchema,
  parseOrThrow,
  updateDocumentSchema,
} from "@/lib/documents/validation";

describe("createDocumentSchema", () => {
  it("normaliza los datos y aplica valores por defecto", () => {
    expect(
      parseOrThrow(createDocumentSchema, {
        name: "  Factura  ",
        tags: [" Luz ", "luz"],
        filename: "f.pdf",
        contentType: "application/pdf",
        size: 10,
      }),
    ).toEqual({
      name: "Factura",
      description: "",
      tags: ["luz"],
      metadata: [],
      filename: "f.pdf",
      contentType: "application/pdf",
      size: 10,
    });
  });

  it("rechaza tamaños no enteros y nombres demasiado largos", () => {
    const base = { name: "x", filename: "f.pdf", size: 10 };
    expect(() => parseOrThrow(createDocumentSchema, { ...base, size: 1.5 })).toThrow(
      ValidationError,
    );
    expect(() => parseOrThrow(createDocumentSchema, { ...base, name: "x".repeat(121) })).toThrow(
      "El nombre no puede superar 120 caracteres",
    );
  });
});

describe("metadatos personalizados (clave/valor)", () => {
  const base = { name: "x", filename: "f.pdf", size: 10 };
  const metadataOf = (metadata: unknown) => {
    try {
      parseOrThrow(createDocumentSchema, { ...base, metadata });
      expect.unreachable();
    } catch (error) {
      return error as ValidationError;
    }
  };

  it("convierte el objeto en pares, con claves en minúsculas y valores recortados", () => {
    expect(
      parseOrThrow(createDocumentSchema, {
        ...base,
        metadata: { " Cliente ": " ACME ", "Nº factura": "F-001", "año fiscal": "2026" },
      }).metadata,
    ).toEqual([
      { key: "cliente", value: "ACME" },
      { key: "nº factura", value: "F-001" },
      { key: "año fiscal", value: "2026" },
    ]);
  });

  it("rechaza claves repetidas tras normalizar, claves no válidas y valores vacíos", () => {
    expect(metadataOf({ Cliente: "a", cliente: "b" }).details).toEqual({
      "metadata.cliente": ['Clave de metadatos repetida: "cliente"'],
    });
    expect(metadataOf({ $where: "1" }).message).toContain("empiezan por letra o número");
    expect(metadataOf({ "": "x" }).message).toBe("Las claves de metadatos no pueden estar vacías");
    expect(metadataOf({ cliente: " " }).message).toBe(
      "Los valores de metadatos no pueden estar vacíos",
    );
    expect(metadataOf({ cliente: 5 }).message).toBe("Cada valor de metadatos debe ser texto");
    expect(metadataOf(["cliente"]).message).toBe(
      "Los metadatos deben ser un objeto { clave: valor }",
    );
  });

  it("limita el número de metadatos y la longitud de claves y valores", () => {
    const many = Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`k${i}`, "v"]));
    expect(metadataOf(many).message).toBe("Como máximo 20 metadatos");
    expect(metadataOf({ ["k".repeat(41)]: "v" }).message).toContain("40 caracteres");
    expect(metadataOf({ k: "v".repeat(201) }).message).toContain("200 caracteres");
  });
});

describe("updateDocumentSchema", () => {
  it("acepta cambios parciales", () => {
    expect(parseOrThrow(updateDocumentSchema, { description: " nueva " })).toEqual({
      description: "nueva",
    });
  });
});

describe("listQuerySchema", () => {
  it("normaliza el filtro por metadato y exige metaKey si llega metaValue", () => {
    expect(
      parseOrThrow(listQuerySchema, { metaKey: " Cliente ", metaValue: " ACME " }),
    ).toMatchObject({ metaKey: "cliente", metaValue: "ACME" });
    expect(() => parseOrThrow(listQuerySchema, { metaValue: "ACME" })).toThrow(
      "metaValue requiere metaKey",
    );
  });

  it("convierte los números de la query y aplica valores por defecto", () => {
    expect(parseOrThrow(listQuerySchema, { page: "2", tag: "HOGAR" })).toEqual({
      q: "",
      tag: "hogar",
      sort: "newest",
      page: 2,
      limit: 10,
    });
  });
});

describe("parseOrThrow", () => {
  it("agrupa los mensajes por campo y usa el primero como mensaje principal", () => {
    try {
      parseOrThrow(listQuerySchema, { page: "x", limit: "0" });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ValidationError);
      const validation = error as ValidationError;
      expect(validation.status).toBe(400);
      expect(validation.message).toBe("page debe ser un número");
      expect(validation.details).toEqual({
        page: ["page debe ser un número"],
        limit: ["limit debe estar entre 1 y 50"],
      });
    }
  });
});
