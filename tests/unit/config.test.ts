import { describe, expect, it } from "vitest";
import { parseConfig } from "@/lib/config";

const minimal = {
  MONGODB_URI: "mongodb://localhost:27018",
  S3_BUCKET: "documents",
  S3_ACCESS_KEY_ID: "key",
  S3_SECRET_ACCESS_KEY: "secret",
};

describe("parseConfig", () => {
  it("aplica los valores por defecto", () => {
    expect(parseConfig(minimal)).toMatchObject({
      MONGODB_DB: "documents",
      S3_REGION: "us-east-1",
      S3_FORCE_PATH_STYLE: true,
      MAX_UPLOAD_MB: 25,
      UPLOAD_URL_TTL_SECONDS: 600,
      DOWNLOAD_URL_TTL_SECONDS: 60,
    });
  });

  it("convierte los números y booleanos de texto, y trata las variables vacías como ausentes", () => {
    const config = parseConfig({
      ...minimal,
      S3_FORCE_PATH_STYLE: "false",
      MAX_UPLOAD_MB: "100",
      MONGODB_DB: "",
    });
    expect(config).toMatchObject({ S3_FORCE_PATH_STYLE: false, MAX_UPLOAD_MB: 100 });
    expect(config.MONGODB_DB).toBe("documents");
  });

  it("lista todas las variables que faltan o no son válidas", () => {
    expect(() => parseConfig({ S3_ENDPOINT: "no-es-url", S3_FORCE_PATH_STYLE: "si" })).toThrow(
      /MONGODB_URI[\s\S]*S3_ENDPOINT[\s\S]*S3_BUCKET[\s\S]*S3_FORCE_PATH_STYLE/,
    );
  });
});
