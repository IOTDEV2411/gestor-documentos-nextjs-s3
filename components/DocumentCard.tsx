"use client";

import { useState } from "react";
import { deleteDocument, downloadUrl } from "@/lib/api-client";
import { CATEGORY_LABELS } from "@/lib/documents/file-types";
import { formatBytes, formatDate } from "@/lib/format";
import type { DocumentDTO } from "@/lib/types";
import { MetadataEditor } from "./MetadataEditor";

interface Props {
  document: DocumentDTO;
  onChanged: (doc: DocumentDTO) => void;
  onDeleted: (doc: DocumentDTO) => void;
  onTagClick: (tag: string) => void;
  onMetadataClick: (key: string, value: string) => void;
}

export function DocumentCard({
  document,
  onChanged,
  onDeleted,
  onTagClick,
  onMetadataClick,
}: Props) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // La confirmación se pide dentro de la tarjeta y no con window.confirm: el navegador puede
  // bloquear esas ventanas sin avisar (y entonces confirm() devuelve false y no pasa nada).
  async function handleDelete() {
    setDeleting(true);
    setError(null);
    try {
      await deleteDocument(document.id);
      onDeleted(document);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo eliminar");
      setDeleting(false);
      setConfirming(false);
    }
  }

  return (
    <li className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      {editing ? (
        <MetadataEditor
          document={document}
          onCancel={() => setEditing(false)}
          onSaved={(doc) => {
            setEditing(false);
            onChanged(doc);
          }}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="truncate font-semibold text-slate-900" title={document.name}>
                {document.name}
              </h3>
              <p className="truncate text-xs text-slate-500" title={document.originalFilename}>
                {document.originalFilename} · {formatBytes(document.size)} ·{" "}
                {formatDate(document.createdAt)}
              </p>
            </div>
            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
              {CATEGORY_LABELS[document.category]}
            </span>
          </div>

          {document.description && (
            <p className="mt-2 whitespace-pre-line text-sm text-slate-700">
              {document.description}
            </p>
          )}

          {document.tags.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-1" aria-label="Etiquetas">
              {document.tags.map((tag) => (
                <li key={tag}>
                  <button
                    type="button"
                    onClick={() => onTagClick(tag)}
                    className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-200"
                  >
                    #{tag}
                  </button>
                </li>
              ))}
            </ul>
          )}

          {Object.keys(document.metadata).length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-1" aria-label="Metadatos">
              {Object.entries(document.metadata).map(([key, value]) => (
                <li key={key}>
                  <button
                    type="button"
                    title={`Filtrar por ${key} = ${value}`}
                    onClick={() => onMetadataClick(key, value)}
                    className="rounded-md border border-slate-200 px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-50"
                  >
                    <span className="font-medium text-slate-800">{key}:</span> {value}
                  </button>
                </li>
              ))}
            </ul>
          )}

          {error && (
            <p role="alert" className="mt-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}

          {confirming ? (
            <div
              role="group"
              aria-label="Confirmar eliminación"
              className="mt-3 flex flex-wrap items-center gap-2 rounded-md bg-red-50 px-3 py-2"
            >
              <p className="text-sm text-red-800">
                ¿Eliminar «{document.name}»? Se borrará también el fichero.
              </p>
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting}
                className="rounded-md bg-red-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-red-500 disabled:opacity-60"
              >
                {deleting ? "Eliminando…" : "Sí, eliminar"}
              </button>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                disabled={deleting}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>
            </div>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              <a
                href={downloadUrl(document.id)}
                className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700"
              >
                Descargar
              </a>
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
              >
                Editar
              </button>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setConfirming(true);
                }}
                className="rounded-md border border-red-200 px-3 py-1.5 text-sm text-red-700 hover:bg-red-50"
              >
                Eliminar
              </button>
            </div>
          )}
        </>
      )}
    </li>
  );
}
