"use client";

import { useState, type FormEvent } from "react";
import { updateDocument } from "@/lib/api-client";
import { DESCRIPTION_MAX, NAME_MAX } from "@/lib/documents/validation-limits";
import { metadataToRows, parseTags, rowsToMetadata, sameMetadata } from "@/lib/format";
import type { DocumentDTO } from "@/lib/types";
import { MetadataFields } from "./MetadataFields";

interface Props {
  document: DocumentDTO;
  onSaved: (doc: DocumentDTO) => void;
  onCancel: () => void;
}

const inputClass =
  "w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500";

// Edición de los metadatos de un documento ya subido (el fichero no cambia). Solo envía a la API
// los campos que han cambiado.
export function MetadataEditor({ document, onSaved, onCancel }: Props) {
  const [name, setName] = useState(document.name);
  const [description, setDescription] = useState(document.description);
  const [tags, setTags] = useState(document.tags.join(", "));
  const [metadataRows, setMetadataRows] = useState(() => metadataToRows(document.metadata));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = rowsToMetadata(metadataRows);
    if (parsed.error !== undefined) return setError(parsed.error);
    const changes: Partial<Pick<DocumentDTO, "name" | "description" | "tags" | "metadata">> = {};
    if (name.trim() !== document.name) changes.name = name.trim();
    if (description.trim() !== document.description) changes.description = description.trim();
    const newTags = parseTags(tags);
    if (newTags.join(",") !== document.tags.join(",")) changes.tags = newTags;
    if (!sameMetadata(parsed.metadata, document.metadata)) changes.metadata = parsed.metadata;
    if (Object.keys(changes).length === 0) return onCancel();

    setSaving(true);
    setError(null);
    try {
      onSaved(await updateDocument(document.id, changes));
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar");
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3" aria-label={`Editar ${document.name}`}>
      <input
        aria-label="Nombre"
        value={name}
        maxLength={NAME_MAX}
        onChange={(event) => setName(event.target.value)}
        className={inputClass}
      />
      <textarea
        aria-label="Descripción"
        value={description}
        rows={2}
        maxLength={DESCRIPTION_MAX}
        onChange={(event) => setDescription(event.target.value)}
        placeholder="Descripción"
        className={inputClass}
      />
      <input
        aria-label="Etiquetas"
        value={tags}
        onChange={(event) => setTags(event.target.value)}
        placeholder="Etiquetas separadas por comas"
        className={inputClass}
      />
      <MetadataFields rows={metadataRows} onChange={setMetadataRows} disabled={saving} />
      {error && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={saving}
          className="rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
        >
          {saving ? "Guardando…" : "Guardar"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}
