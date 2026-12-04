import { MongoServerSelectionError } from "mongodb";
import { describe, expect, it, vi } from "vitest";
import { NotFoundError, StorageError } from "@/lib/errors";
import { readJson, toErrorResponse, withErrorHandling } from "@/lib/http";

describe("toErrorResponse", () => {
  it("usa el código y el mensaje de los errores de la app", async () => {
    const res = toErrorResponse(new NotFoundError());
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Documento no encontrado" });
    expect(toErrorResponse(new StorageError()).status).toBe(502);
  });

  it("503 si MongoDB no está disponible", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const error = new MongoServerSelectionError("timeout", {
      type: "Unknown",
      servers: new Map(),
      stale: false,
      compatible: true,
      heartbeatFrequencyMS: 10000,
      localThresholdMS: 15,
      setName: null,
      maxElectionId: null,
      maxSetVersion: null,
      commonWireVersion: 0,
      logicalSessionTimeoutMinutes: null,
    } as never);
    expect(toErrorResponse(error).status).toBe(503);
  });

  it("500 genérico (sin filtrar detalles internos) para errores inesperados", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = toErrorResponse(new Error("contraseña=1234 en la traza"));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Error interno del servidor" });
    expect(spy).toHaveBeenCalled();
  });
});

describe("withErrorHandling", () => {
  it("convierte las excepciones del handler en respuestas", async () => {
    const handler = withErrorHandling(async () => {
      throw new NotFoundError("No está");
    });
    const res = await handler();
    expect(res.status).toBe(404);
  });
});

describe("readJson", () => {
  it("lee el JSON y exige el Content-Type", async () => {
    const ok = new Request("http://x", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: '{"a":1}',
    });
    expect(await readJson(ok)).toEqual({ a: 1 });
    await expect(readJson(new Request("http://x", { method: "POST", body: "{}" }))).rejects.toThrow(
      "El cuerpo debe ser JSON",
    );
  });
});
