"use client";

import { useCallback, useEffect, useState } from "react";
import { listDocuments, listTags } from "@/lib/api-client";
import type { DocumentDTO, DocumentListResponse } from "@/lib/types";
import { DocumentList } from "./DocumentList";
import { Pagination } from "./Pagination";
import { SearchBar, type SearchFilters } from "./SearchBar";
import { EmptyState, ErrorState, LoadingList } from "./StatusViews";
import { UploadForm } from "./UploadForm";

const PAGE_SIZE = 10;
const DEFAULT_FILTERS: SearchFilters = { q: "", sort: "newest" };

interface ListResult {
  key: string;
  data?: DocumentListResponse;
  error?: string;
}

// Contenedor de la página: guarda los filtros y la página actual, pide el listado a la API y
// reparte los datos y las acciones entre los componentes.
//
// El estado "cargando" no se guarda aparte: se deriva comparando la clave de la consulta actual
// con la del último resultado recibido. Así nunca se muestra un resultado de una consulta
// anterior como si fuera el actual, y las respuestas que llegan tarde se descartan (abort).
export function DocumentManager({ maxUploadMb }: { maxUploadMb: number }) {
  const [filters, setFilters] = useState<SearchFilters>(DEFAULT_FILTERS);
  const [page, setPage] = useState(1);
  const [reloadToken, setReloadToken] = useState(0);
  const [searchBarKey, setSearchBarKey] = useState(0);
  const [result, setResult] = useState<ListResult | null>(null);
  const [tags, setTags] = useState<{ tag: string; count: number }[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  const queryKey = JSON.stringify({ filters, page, reloadToken });
  const loading = result?.key !== queryKey;
  const data = result?.data;
  const filtered = Boolean(filters.q || filters.category || filters.tag || filters.metaKey);

  useEffect(() => {
    const controller = new AbortController();
    listDocuments({ ...filters, page, limit: PAGE_SIZE }, controller.signal)
      .then((list) => setResult({ key: queryKey, data: list }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setResult({
          key: queryKey,
          error: error instanceof Error ? error.message : "Error desconocido",
        });
      });
    return () => controller.abort();
  }, [filters, page, queryKey]);

  useEffect(() => {
    const controller = new AbortController();
    listTags(controller.signal)
      .then(setTags)
      .catch(() => {}); // el filtro por etiqueta es secundario: si falla, la lista queda vacía
    return () => controller.abort();
  }, [reloadToken]);

  const reload = () => setReloadToken((token) => token + 1);

  const changeFilters = useCallback((next: SearchFilters) => {
    setFilters(next);
    setPage(1);
  }, []);

  function clearFilters() {
    changeFilters(DEFAULT_FILTERS);
    setSearchBarKey((key) => key + 1); // reinicia el texto del buscador
  }

  function showNotice(text: string) {
    setNotice(text);
    setTimeout(() => setNotice((current) => (current === text ? null : current)), 4000);
  }

  function handleUploaded(doc: DocumentDTO) {
    showNotice(`"${doc.name}" se ha subido correctamente`);
    setPage(1);
    reload();
  }

  function handleChanged(doc: DocumentDTO) {
    showNotice(`"${doc.name}" se ha actualizado`);
    reload();
  }

  function handleDeleted(doc: DocumentDTO) {
    showNotice(`"${doc.name}" se ha eliminado`);
    // Si era el último de la página, vuelve a la anterior.
    if (data && data.items.length === 1 && page > 1) setPage(page - 1);
    reload();
  }

  let content;
  if (!data && loading) {
    content = <LoadingList />;
  } else if (!loading && result?.error) {
    content = <ErrorState message={result.error} onRetry={reload} />;
  } else if (data && data.total === 0) {
    content = <EmptyState filtered={filtered} onClear={clearFilters} />;
  } else if (data) {
    content = (
      <div className={loading ? "opacity-60 transition-opacity" : undefined} aria-busy={loading}>
        <DocumentList
          documents={data.items}
          onChanged={handleChanged}
          onDeleted={handleDeleted}
          onTagClick={(tag) => changeFilters({ ...filters, tag })}
          onMetadataClick={(metaKey, metaValue) =>
            changeFilters({ ...filters, metaKey, metaValue })
          }
        />
        <div className="mt-4">
          <Pagination
            page={data.page}
            totalPages={data.totalPages}
            total={data.total}
            onPageChange={setPage}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[22rem_1fr]">
      <section
        aria-labelledby="upload-title"
        className="h-fit rounded-lg border border-slate-200 bg-white p-5 shadow-sm"
      >
        <h2 id="upload-title" className="mb-4 text-lg font-semibold text-slate-900">
          Subir documento
        </h2>
        <UploadForm maxUploadMb={maxUploadMb} onUploaded={handleUploaded} />
      </section>

      <section aria-labelledby="list-title" className="min-w-0 space-y-4">
        <h2 id="list-title" className="text-lg font-semibold text-slate-900">
          Documentos
        </h2>
        <SearchBar key={searchBarKey} filters={filters} tags={tags} onChange={changeFilters} />
        {filters.metaKey && (
          <p className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
            Filtrando por metadato
            <span className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-indigo-800">
              <span className="font-medium">{filters.metaKey}:</span> {filters.metaValue}
            </span>
            <button
              type="button"
              onClick={() =>
                changeFilters({ ...filters, metaKey: undefined, metaValue: undefined })
              }
              className="text-indigo-700 underline hover:text-indigo-500"
            >
              Quitar filtro
            </button>
          </p>
        )}
        {notice && (
          <p role="status" className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            {notice}
          </p>
        )}
        {content}
      </section>
    </div>
  );
}
