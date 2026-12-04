"use client";

import { useEffect, useState } from "react";
import {
  CATEGORY_LABELS,
  DOCUMENT_CATEGORIES,
  type DocumentCategory,
} from "@/lib/documents/file-types";
import type { SortOption } from "@/lib/types";

export interface SearchFilters {
  q: string;
  category?: DocumentCategory;
  tag?: string;
  // Filtro por metadato (se activa pulsando un metadato de una tarjeta).
  metaKey?: string;
  metaValue?: string;
  sort: SortOption;
}

interface Props {
  filters: SearchFilters;
  tags: { tag: string; count: number }[];
  onChange: (filters: SearchFilters) => void;
}

const SORT_LABELS: Record<SortOption, string> = {
  newest: "Más recientes",
  oldest: "Más antiguos",
  name: "Nombre (A-Z)",
  size: "Más grandes",
};

const selectClass =
  "rounded-md border border-slate-300 bg-white px-2 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500";

// Búsqueda por texto (con espera de 300 ms para no lanzar una petición por tecla), filtros por
// categoría y etiqueta, y orden.
export function SearchBar({ filters, tags, onChange }: Props) {
  const [text, setText] = useState(filters.q);

  useEffect(() => {
    if (text.trim() === filters.q) return;
    const timer = setTimeout(() => onChange({ ...filters, q: text.trim() }), 300);
    return () => clearTimeout(timer);
  }, [text, filters, onChange]);

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
      <input
        type="search"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder="Buscar documentos…"
        title="Busca en el nombre, la descripción, el nombre del fichero y las etiquetas"
        aria-label="Buscar documentos"
        className="min-w-0 flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
      />
      <select
        aria-label="Filtrar por tipo"
        value={filters.category ?? ""}
        onChange={(event) =>
          onChange({ ...filters, category: (event.target.value || undefined) as DocumentCategory })
        }
        className={selectClass}
      >
        <option value="">Todos los tipos</option>
        {DOCUMENT_CATEGORIES.map((category) => (
          <option key={category} value={category}>
            {CATEGORY_LABELS[category]}
          </option>
        ))}
      </select>
      <select
        aria-label="Filtrar por etiqueta"
        value={filters.tag ?? ""}
        onChange={(event) => onChange({ ...filters, tag: event.target.value || undefined })}
        className={selectClass}
      >
        <option value="">Todas las etiquetas</option>
        {tags.map(({ tag, count }) => (
          <option key={tag} value={tag}>
            {tag} ({count})
          </option>
        ))}
      </select>
      <select
        aria-label="Ordenar"
        value={filters.sort}
        onChange={(event) => onChange({ ...filters, sort: event.target.value as SortOption })}
        className={selectClass}
      >
        {Object.entries(SORT_LABELS).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </div>
  );
}
