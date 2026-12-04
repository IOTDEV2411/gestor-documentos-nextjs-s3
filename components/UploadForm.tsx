"use client";

import { useRef, useState, type FormEvent } from "react";
import { uploadDocument } from "@/lib/api-client";
import { ACCEPTED_EXTENSIONS } from "@/lib/documents/file-types";
import { DESCRIPTION_MAX, NAME_MAX } from "@/lib/documents/validation-limits";
import { formatBytes, parseTags, rowsToMetadata, type MetadataRow } from "@/lib/format";
import type { DocumentDTO } from "@/lib/types";
import { MetadataFields } from "./MetadataFields";

interface Props {
  maxUploadMb: number;
  onUploaded: (doc: DocumentDTO) => void;
}

type Phase =
  { kind: "idle" } | { kind: "uploading"; progress: number } | { kind: "error"; message: string };

// Formulario de subida: fichero + metadatos. Valida en el cliente lo evidente (fichero elegido,
// tamaño, nombre) para dar respuesta inmediata; la validación completa la hace la API.
export function UploadForm({ maxUploadMb, onUploaded }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState("");
  const [metadataRows, setMetadataRows] = useState<MetadataRow[]>([]);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const fileInput = useRef<HTMLInputElement>(null);
  const uploading = phase.kind === "uploading";

  function chooseFile(selected: File | null) {
    setFile(selected);
    setPhase({ kind: "idle" });
    // Propone el nombre del fichero (sin extensión) si el usuario aún no ha escrito uno.
    if (selected && !name.trim()) setName(selected.name.replace(/\.[^.]+$/, ""));
  }

  function reset() {
    setFile(null);
    setName("");
    setDescription("");
    setTags("");
    setMetadataRows([]);
    if (fileInput.current) fileInput.current.value = "";
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!file) return setPhase({ kind: "error", message: "Elige un fichero para subir" });
    if (file.size === 0) return setPhase({ kind: "error", message: "El fichero está vacío" });
    if (file.size > maxUploadMb * 1024 * 1024) {
      return setPhase({
        kind: "error",
        message: `El fichero supera el máximo de ${maxUploadMb} MB`,
      });
    }
    if (!name.trim()) return setPhase({ kind: "error", message: "El nombre es obligatorio" });
    const parsed = rowsToMetadata(metadataRows);
    if (parsed.error !== undefined) return setPhase({ kind: "error", message: parsed.error });

    setPhase({ kind: "uploading", progress: 0 });
    try {
      const doc = await uploadDocument(
        {
          file,
          name: name.trim(),
          description: description.trim(),
          tags: parseTags(tags),
          metadata: parsed.metadata,
        },
        (progress) => setPhase({ kind: "uploading", progress }),
      );
      reset();
      setPhase({ kind: "idle" });
      onUploaded(doc);
    } catch (error) {
      setPhase({
        kind: "error",
        message: error instanceof Error ? error.message : "Error al subir",
      });
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" aria-label="Subir documento">
      <div>
        <label htmlFor="file" className="mb-1 block text-sm font-medium text-slate-700">
          Fichero <span className="font-normal text-slate-500">(máx. {maxUploadMb} MB)</span>
        </label>
        <input
          id="file"
          ref={fileInput}
          type="file"
          accept={ACCEPTED_EXTENSIONS.join(",")}
          disabled={uploading}
          onChange={(event) => chooseFile(event.target.files?.[0] ?? null)}
          className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-200"
        />
        {file && (
          <p className="mt-1 text-xs text-slate-500">
            {file.name} · {formatBytes(file.size)}
          </p>
        )}
      </div>

      <div>
        <label htmlFor="name" className="mb-1 block text-sm font-medium text-slate-700">
          Nombre
        </label>
        <input
          id="name"
          value={name}
          maxLength={NAME_MAX}
          disabled={uploading}
          onChange={(event) => setName(event.target.value)}
          placeholder="Contrato de alquiler 2026"
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
        />
      </div>

      <div>
        <label htmlFor="description" className="mb-1 block text-sm font-medium text-slate-700">
          Descripción <span className="font-normal text-slate-500">(opcional)</span>
        </label>
        <textarea
          id="description"
          value={description}
          rows={3}
          maxLength={DESCRIPTION_MAX}
          disabled={uploading}
          onChange={(event) => setDescription(event.target.value)}
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
        />
      </div>

      <div>
        <label htmlFor="tags" className="mb-1 block text-sm font-medium text-slate-700">
          Etiquetas <span className="font-normal text-slate-500">(separadas por comas)</span>
        </label>
        <input
          id="tags"
          value={tags}
          disabled={uploading}
          onChange={(event) => setTags(event.target.value)}
          placeholder="contratos, vivienda"
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
        />
      </div>

      <MetadataFields rows={metadataRows} onChange={setMetadataRows} disabled={uploading} />

      {phase.kind === "error" && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {phase.message}
        </p>
      )}

      {uploading && (
        <div aria-live="polite">
          <div className="h-2 overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full bg-indigo-600 transition-[width]"
              style={{ width: `${phase.progress}%` }}
            />
          </div>
          <p className="mt-1 text-xs text-slate-500">Subiendo… {phase.progress}%</p>
        </div>
      )}

      <button
        type="submit"
        disabled={uploading}
        className="w-full rounded-md bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {uploading ? "Subiendo…" : "Subir documento"}
      </button>
    </form>
  );
}
