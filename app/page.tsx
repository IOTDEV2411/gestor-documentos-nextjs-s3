import { DocumentManager } from "@/components/DocumentManager";
import { DEFAULT_MAX_UPLOAD_MB } from "@/lib/documents/validation-limits";

export default function Home() {
  // Solo se pasa al cliente el límite de tamaño (para avisar antes de subir); la API lo vuelve a
  // comprobar. No se usa getConfig() para que `next build` no exija todas las variables.
  const maxUploadMb = Number(process.env.MAX_UPLOAD_MB) || DEFAULT_MAX_UPLOAD_MB;

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
      <header className="mb-8">
        <h1 className="text-2xl font-bold text-slate-900">Gestor de documentos</h1>
        <p className="mt-1 text-sm text-slate-600">
          Sube ficheros con sus metadatos, búscalos, edítalos, descárgalos o elimínalos. Los
          ficheros se guardan en un almacenamiento S3 y sus metadatos en MongoDB.
        </p>
      </header>
      <DocumentManager maxUploadMb={maxUploadMb} />
    </main>
  );
}
