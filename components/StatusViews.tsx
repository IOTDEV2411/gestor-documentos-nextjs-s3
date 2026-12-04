// Estados intermedios del listado: cargando, error y vacío.

export function LoadingList() {
  return (
    <ul className="space-y-3" aria-busy="true" aria-label="Cargando documentos">
      {[0, 1, 2].map((key) => (
        <li key={key} className="animate-pulse rounded-lg border border-slate-200 bg-white p-4">
          <div className="h-4 w-1/3 rounded bg-slate-200" />
          <div className="mt-2 h-3 w-1/2 rounded bg-slate-100" />
          <div className="mt-4 h-7 w-48 rounded bg-slate-100" />
        </li>
      ))}
    </ul>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-6 text-center">
      <p className="font-medium text-red-800">No se pudieron cargar los documentos</p>
      <p className="mt-1 text-sm text-red-700">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-4 rounded-md bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-600"
      >
        Reintentar
      </button>
    </div>
  );
}

export function EmptyState({ filtered, onClear }: { filtered: boolean; onClear: () => void }) {
  return (
    <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center">
      {filtered ? (
        <>
          <p className="font-medium text-slate-800">Ningún documento coincide con la búsqueda</p>
          <button
            type="button"
            onClick={onClear}
            className="mt-3 text-sm font-medium text-indigo-600 hover:underline"
          >
            Quitar filtros
          </button>
        </>
      ) : (
        <>
          <p className="font-medium text-slate-800">Todavía no hay documentos</p>
          <p className="mt-1 text-sm text-slate-500">Sube el primero con el formulario.</p>
        </>
      )}
    </div>
  );
}
