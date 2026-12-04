import { expect, test, type Page } from "@playwright/test";

// Recorrido completo de la interfaz en un navegador real, contra MongoDB y RustFS reales:
// estado vacío → subir (con etiquetas y metadatos) → rechazo de un tipo no admitido → buscar →
// filtrar por tipo, etiqueta y metadato → editar → descargar → eliminar.
// La app corre con la base `documents-ui` (ver playwright.config.ts), que se vacía al empezar.

const facturaTxt = "Lectura del contador: 1234 kWh\n";
const files = {
  factura: { name: "factura luz.txt", mimeType: "text/plain", buffer: Buffer.from(facturaTxt) },
  contrato: {
    name: "contrato.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n% contrato de prueba\n"),
  },
  programa: {
    name: "programa.exe",
    mimeType: "application/x-msdownload",
    buffer: Buffer.from("MZ"),
  },
};

const uploadForm = (page: Page) => page.getByRole("form", { name: "Subir documento" });
const card = (page: Page, name: string) =>
  page.locator("li", { has: page.getByRole("heading", { name, exact: true }) });
const summary = (page: Page, text: string) => expect(page.getByText(text)).toBeVisible();

async function upload(
  page: Page,
  file: (typeof files)[keyof typeof files],
  name: string,
  tags: string,
  metadata: [string, string][] = [],
) {
  const form = uploadForm(page);
  await form.getByLabel(/Fichero/).setInputFiles(file);
  await form.getByLabel("Nombre").fill(name);
  await form.getByLabel(/Descripción/).fill(`Descripción de ${name}`);
  await form.getByLabel(/Etiquetas/).fill(tags);
  for (const [index, [key, value]] of metadata.entries()) {
    await form.getByRole("button", { name: "+ Añadir metadato" }).click();
    await form.getByLabel(`Clave del metadato ${index + 1}`).fill(key);
    await form.getByLabel(`Valor del metadato ${index + 1}`).fill(value);
  }
  await form.getByRole("button", { name: "Subir documento" }).click();
}

test.beforeAll(async ({ request }) => {
  // Vacía la base de datos de estos tests (documents-ui) por la API: borra fichero y metadatos.
  // Cada petición tiene su propio límite para que, si algo se cuelga, el error diga cuál.
  const timeout = 15_000;
  const { items } = await (await request.get("/api/documents?limit=50", { timeout })).json();
  for (const doc of items as { id: string }[]) {
    const res = await request.delete(`/api/documents/${doc.id}`, { timeout });
    expect(res.status(), `DELETE /api/documents/${doc.id}`).toBe(204);
  }
});

test("flujo completo del gestor de documentos", async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on("console", (msg) => msg.type() === "error" && consoleErrors.push(msg.text()));
  page.on("pageerror", (error) => consoleErrors.push(error.message));
  // La app no debe abrir ventanas nativas (alert/confirm): el navegador puede bloquearlas.
  page.on("dialog", (dialog) => {
    consoleErrors.push(`Ventana nativa inesperada: ${dialog.message()}`);
    void dialog.dismiss();
  });

  await test.step("estado vacío", async () => {
    await page.goto("/");
    await expect(page.getByText("Todavía no hay documentos")).toBeVisible();
  });

  await test.step("subir dos documentos, uno con metadatos personalizados", async () => {
    await upload(page, files.factura, "Factura luz noviembre", "facturas, hogar", [
      ["Proveedor", "Iberdrola"],
      ["contrato", "C-881"],
    ]);
    await expect(
      page.getByText('"Factura luz noviembre" se ha subido correctamente'),
    ).toBeVisible();
    await upload(page, files.contrato, "Contrato alquiler", "contratos, hogar");
    await expect(card(page, "Contrato alquiler")).toBeVisible();
    await summary(page, "2 documentos · página 1 de 1");

    const metadata = card(page, "Factura luz noviembre").getByRole("list", { name: "Metadatos" });
    await expect(metadata).toContainText("proveedor: Iberdrola");
    await expect(metadata).toContainText("contrato: C-881");
  });

  await test.step("caso límite: tipo de fichero no admitido (415)", async () => {
    await upload(page, files.programa, "Programa", "");
    await expect(uploadForm(page).getByRole("alert")).toContainText("Tipo de fichero no admitido");
    await summary(page, "2 documentos · página 1 de 1"); // no se ha creado nada
  });

  await test.step("caso límite: metadato sin valor (validación en el formulario)", async () => {
    const form = uploadForm(page);
    await form.getByLabel(/Fichero/).setInputFiles(files.contrato);
    await form.getByLabel("Nombre").fill("Incompleto");
    await form.getByRole("button", { name: "+ Añadir metadato" }).click();
    await form.getByLabel("Clave del metadato 1").fill("cliente");
    await form.getByRole("button", { name: "Subir documento" }).click();
    await expect(form.getByRole("alert")).toHaveText("Cada metadato necesita clave y valor");
    await form.getByRole("button", { name: "Quitar el metadato 1" }).click();
    await form.getByLabel(/Fichero/).setInputFiles([]);
    await form.getByLabel("Nombre").fill("");
  });

  await test.step("buscar (también en los valores de los metadatos) y estado vacío filtrado", async () => {
    const search = page.getByRole("searchbox");
    await search.fill("iberdrola");
    await summary(page, "1 documento · página 1 de 1");
    await search.fill("zzz-nada");
    await expect(page.getByText("Ningún documento coincide con la búsqueda")).toBeVisible();
    await page.getByRole("button", { name: "Quitar filtros" }).click();
    await summary(page, "2 documentos · página 1 de 1");
  });

  await test.step("filtrar por tipo, por etiqueta y por metadato", async () => {
    await page.getByLabel("Filtrar por tipo").selectOption("pdf");
    await summary(page, "1 documento · página 1 de 1");
    await page.getByLabel("Filtrar por tipo").selectOption("");

    await card(page, "Contrato alquiler").getByRole("button", { name: "#hogar" }).click();
    await summary(page, "2 documentos · página 1 de 1");
    await page.getByLabel("Filtrar por etiqueta").selectOption("");

    await card(page, "Factura luz noviembre")
      .getByRole("button", { name: "proveedor: Iberdrola" })
      .click();
    await expect(page.getByText("Filtrando por metadato")).toBeVisible();
    await summary(page, "1 documento · página 1 de 1");
    await page.getByRole("button", { name: "Quitar filtro" }).click();
    await summary(page, "2 documentos · página 1 de 1");
  });

  await test.step("editar nombre y metadatos", async () => {
    await card(page, "Factura luz noviembre").getByRole("button", { name: "Editar" }).click();
    const editor = page.getByRole("form", { name: "Editar Factura luz noviembre" });
    await editor.getByLabel("Nombre", { exact: true }).fill("Factura luz nov. 2026");
    await editor.getByLabel("Valor del metadato 2").fill("C-882");
    await editor.getByRole("button", { name: "+ Añadir metadato" }).click();
    await editor.getByLabel("Clave del metadato 3").fill("importe");
    await editor.getByLabel("Valor del metadato 3").fill("48,20 €");
    await editor.getByRole("button", { name: "Guardar" }).click();

    const edited = card(page, "Factura luz nov. 2026").getByRole("list", { name: "Metadatos" });
    await expect(edited).toContainText("contrato: C-882");
    await expect(edited).toContainText("importe: 48,20 €");
  });

  await test.step("descargar el fichero original desde RustFS", async () => {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      card(page, "Factura luz nov. 2026").getByRole("link", { name: "Descargar" }).click(),
    ]);
    expect(download.suggestedFilename()).toBe("factura luz.txt");
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(chunk as Buffer);
    expect(Buffer.concat(chunks).toString("utf8")).toBe(facturaTxt);
  });

  await test.step("eliminar (fichero + metadatos), con confirmación en la tarjeta", async () => {
    const contrato = card(page, "Contrato alquiler");
    await contrato.getByRole("button", { name: "Eliminar" }).click();
    const confirmation = contrato.getByRole("group", { name: "Confirmar eliminación" });
    await confirmation.getByRole("button", { name: "Cancelar" }).click(); // cancelar no borra
    await expect(confirmation).toBeHidden();
    await summary(page, "2 documentos · página 1 de 1");

    await contrato.getByRole("button", { name: "Eliminar" }).click();
    await confirmation.getByRole("button", { name: "Sí, eliminar" }).click();
    await expect(page.getByText('"Contrato alquiler" se ha eliminado')).toBeVisible();
    await summary(page, "1 documento · página 1 de 1");
  });

  // El único error de consola esperado es el 415 del fichero rechazado.
  expect(consoleErrors.filter((text) => !text.includes("415"))).toEqual([]);
});
