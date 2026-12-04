"use client";

import {
  METADATA_KEY_MAX,
  METADATA_MAX,
  METADATA_VALUE_MAX,
} from "@/lib/documents/validation-limits";
import { newMetadataRow, type MetadataRow } from "@/lib/format";

interface Props {
  rows: MetadataRow[];
  onChange: (rows: MetadataRow[]) => void;
  disabled?: boolean;
}

const inputClass =
  "w-0 min-w-0 flex-1 rounded-md border border-slate-300 px-2 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500";

// Editor de metadatos personalizados clave/valor (p. ej. cliente = ACME). Lo usan el formulario
// de subida y el de edición. Las filas vacías se ignoran al enviar.
export function MetadataFields({ rows, onChange, disabled }: Props) {
  function update(id: number, field: "key" | "value", text: string) {
    onChange(rows.map((row) => (row.id === id ? { ...row, [field]: text } : row)));
  }

  return (
    // min-w-0: un <fieldset> no se estrecha por defecto (min-inline-size: min-content) y las filas
    // se saldrían de la columna del formulario.
    <fieldset className="min-w-0 space-y-2" disabled={disabled}>
      <legend className="mb-1 text-sm font-medium text-slate-700">
        Metadatos <span className="font-normal text-slate-500">(clave / valor, opcional)</span>
      </legend>
      {rows.map((row, index) => (
        <div key={row.id} className="flex items-center gap-2">
          <input
            aria-label={`Clave del metadato ${index + 1}`}
            value={row.key}
            maxLength={METADATA_KEY_MAX}
            placeholder="cliente"
            onChange={(event) => update(row.id, "key", event.target.value)}
            className={inputClass}
          />
          <input
            aria-label={`Valor del metadato ${index + 1}`}
            value={row.value}
            maxLength={METADATA_VALUE_MAX}
            placeholder="ACME"
            onChange={(event) => update(row.id, "value", event.target.value)}
            className={inputClass}
          />
          <button
            type="button"
            aria-label={`Quitar el metadato ${index + 1}`}
            title="Quitar"
            onClick={() => onChange(rows.filter((item) => item.id !== row.id))}
            className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            ×
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...rows, newMetadataRow()])}
        disabled={rows.length >= METADATA_MAX}
        className="text-sm font-medium text-indigo-700 hover:text-indigo-500 disabled:opacity-50"
      >
        + Añadir metadato
      </button>
    </fieldset>
  );
}
