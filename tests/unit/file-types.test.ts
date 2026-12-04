import { describe, expect, it } from "vitest";
import { ACCEPTED_EXTENSIONS, categoryOf, resolveContentType } from "@/lib/documents/file-types";

describe("resolveContentType", () => {
  it("normaliza el tipo enviado por el navegador", () => {
    expect(resolveContentType("Text/Plain; charset=utf-8", "a.txt")).toBe("text/plain");
  });

  it.each([
    ["", "notas.MD", "text/markdown"],
    ["application/octet-stream", "foto.jpeg", "image/jpeg"],
    ["", "sin-extension", ""],
    ["", "raro.xyz", ""],
  ])("tipo %j con fichero %s → %s", (type, filename, expected) => {
    expect(resolveContentType(type, filename)).toBe(expected);
  });
});

describe("categoryOf", () => {
  it.each([
    ["application/pdf", "pdf"],
    ["image/webp", "image"],
    ["text/csv", "spreadsheet"],
    ["application/vnd.openxmlformats-officedocument.presentationml.presentation", "presentation"],
    ["application/zip", "archive"],
    ["application/x-msdownload", null],
    ["text/html", null],
  ])("%s → %s", (type, category) => {
    expect(categoryOf(type)).toBe(category);
  });

  it("todas las extensiones aceptadas tienen una categoría", () => {
    for (const ext of ACCEPTED_EXTENSIONS) {
      expect(categoryOf(resolveContentType("", `f${ext}`)), ext).not.toBeNull();
    }
  });
});
