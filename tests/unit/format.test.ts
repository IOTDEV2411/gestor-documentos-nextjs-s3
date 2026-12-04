import { describe, expect, it } from "vitest";
import {
  formatBytes,
  formatDate,
  metadataToRows,
  newMetadataRow,
  parseTags,
  rowsToMetadata,
  sameMetadata,
} from "@/lib/format";

describe("formatBytes", () => {
  it.each([
    [0, "0 B"],
    [1023, "1023 B"],
    [1536, "1,5 KB"],
    [25 * 1024 * 1024, "25 MB"],
    [3 * 1024 ** 4, "3072 GB"],
    [-1, "—"],
    [Number.NaN, "—"],
  ])("%d → %s", (bytes, text) => {
    expect(formatBytes(bytes)).toBe(text);
  });
});

describe("formatDate", () => {
  it("formatea en español y tolera fechas no válidas", () => {
    expect(formatDate("2026-12-04T12:00:00.000Z")).toMatch(/dic 2026/);
    expect(formatDate("no-es-fecha")).toBe("—");
  });
});

describe("parseTags", () => {
  it("separa por comas, recorta, pasa a minúsculas y quita vacías y duplicadas", () => {
    expect(parseTags(" Factura, 2026 ,, factura ")).toEqual(["factura", "2026"]);
    expect(parseTags("")).toEqual([]);
  });
});

describe("metadatos del formulario", () => {
  it("convierte filas en objeto: ignora filas vacías y normaliza las claves", () => {
    const rows = [
      newMetadataRow(" Cliente ", " ACME "),
      newMetadataRow("", ""),
      newMetadataRow("año", "2026"),
    ];
    expect(rowsToMetadata(rows)).toEqual({ metadata: { cliente: "ACME", año: "2026" } });
  });

  it("avisa si falta la clave o el valor, o si una clave se repite", () => {
    expect(rowsToMetadata([newMetadataRow("cliente", "")])).toEqual({
      error: "Cada metadato necesita clave y valor",
    });
    expect(
      rowsToMetadata([newMetadataRow("Cliente", "a"), newMetadataRow("cliente", "b")]),
    ).toEqual({
      error: 'Clave de metadatos repetida: "cliente"',
    });
  });

  it("ida y vuelta entre objeto y filas, y comparación sin importar el orden", () => {
    const rows = metadataToRows({ a: "1", b: "2" });
    expect(rows.map(({ key, value }) => [key, value])).toEqual([
      ["a", "1"],
      ["b", "2"],
    ]);
    expect(new Set(rows.map((row) => row.id)).size).toBe(2);
    expect(sameMetadata({ a: "1", b: "2" }, { b: "2", a: "1" })).toBe(true);
    expect(sameMetadata({ a: "1" }, { a: "2" })).toBe(false);
    expect(sameMetadata({ a: "1" }, { a: "1", b: "2" })).toBe(false);
  });
});
