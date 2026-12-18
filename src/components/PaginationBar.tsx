import { useMemo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { buildPageNumbers, type PaginationResult } from '../utils/pagination';

interface PaginationBarProps<T> {
  pagination: PaginationResult<T>;
  itemLabel: string;
  ariaLabel: string;
  onPageChange: (page: number) => void;
  pageSizeOptions?: readonly number[];
  onPageSizeChange?: (pageSize: number) => void;
  variant?: 'embedded' | 'card';
  compact?: boolean;
}

export function PaginationBar<T>({
  pagination,
  itemLabel,
  ariaLabel,
  onPageChange,
  pageSizeOptions,
  onPageSizeChange,
  variant = 'embedded',
  compact = false,
}: PaginationBarProps<T>) {
  const pageTokens = useMemo(
    () => buildPageNumbers(pagination.currentPage, pagination.totalPages),
    [pagination.currentPage, pagination.totalPages],
  );

  if (pagination.totalItems === 0) {
    return null;
  }

  const containerClass =
    variant === 'card'
      ? 'bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3'
      : `border-t border-slate-200 bg-slate-50/70 ${
          compact ? 'px-6 py-2.5' : 'px-4 py-3'
        } flex flex-col sm:flex-row sm:items-center justify-between gap-3`;

  const goTo = (page: number) => {
    const clamped = Math.min(Math.max(1, page), pagination.totalPages);
    if (clamped !== pagination.currentPage) {
      onPageChange(clamped);
    }
  };

  return (
    <nav aria-label={ariaLabel} className={containerClass}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600">
        <p className="font-mono tabular-nums">
          Menampilkan{' '}
          <span className="font-semibold text-slate-900">
            {pagination.startIndex}–{pagination.endIndex}
          </span>{' '}
          dari <span className="font-semibold text-slate-900">{pagination.totalItems}</span>{' '}
          {itemLabel}
          <span className="text-slate-400"> · </span>
          Hal.{' '}
          <span className="font-semibold text-slate-900">{pagination.currentPage}</span>/
          <span className="font-semibold text-slate-900">{pagination.totalPages}</span>
        </p>

        {pageSizeOptions && pageSizeOptions.length > 0 && onPageSizeChange && (
          <label className="inline-flex items-center gap-1.5">
            <span>Per halaman:</span>
            <select
              aria-label={`Jumlah ${itemLabel} per halaman`}
              value={pagination.pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {pageSizeOptions.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          disabled={!pagination.hasPrev}
          onClick={() => goTo(pagination.currentPage - 1)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
        >
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Sebelumnya
        </button>

        {pageTokens.map((token, idx) =>
          token === 'ellipsis' ? (
            <span
              key={`ellipsis-${idx}`}
              className="px-1.5 py-1 text-xs text-slate-400 select-none"
              aria-hidden="true"
            >
              …
            </span>
          ) : (
            <button
              key={token}
              type="button"
              onClick={() => goTo(token)}
              aria-current={token === pagination.currentPage ? 'page' : undefined}
              aria-label={`Halaman ${token}`}
              className={`min-w-8 px-2.5 py-1.5 text-xs font-mono tabular-nums font-medium rounded-md border transition-colors ${
                token === pagination.currentPage
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {token}
            </button>
          ),
        )}

        <button
          type="button"
          disabled={!pagination.hasNext}
          onClick={() => goTo(pagination.currentPage + 1)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
        >
          Berikutnya
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
