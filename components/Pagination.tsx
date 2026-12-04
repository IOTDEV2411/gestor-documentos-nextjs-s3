"use client";

interface Props {
  page: number;
  totalPages: number;
  total: number;
  onPageChange: (page: number) => void;
}

const buttonClass =
  "rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40";

export function Pagination({ page, totalPages, total, onPageChange }: Props) {
  return (
    <nav className="flex items-center justify-between gap-2" aria-label="Paginación">
      <p className="text-sm text-slate-500">
        {total} {total === 1 ? "documento" : "documentos"} · página {page} de {totalPages}
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          className={buttonClass}
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Anterior
        </button>
        <button
          type="button"
          className={buttonClass}
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Siguiente
        </button>
      </div>
    </nav>
  );
}
