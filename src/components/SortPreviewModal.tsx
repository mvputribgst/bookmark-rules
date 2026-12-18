import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, FolderPlus, X } from 'lucide-react';
import type { SortPlan } from '../types/bookmark';
import { paginateItems } from '../utils/pagination';
import { PaginationBar } from './PaginationBar';

const MODAL_PAGE_SIZE_OPTIONS = [10, 15, 25, 50] as const;

interface SortPreviewModalProps {
  open: boolean;
  plan: SortPlan;
  onClose: () => void;
  onConfirmApply: (selectedBookmarkIds: Set<string>) => void;
}

export function SortPreviewModal({
  open,
  plan,
  onClose,
  onConfirmApply,
}: SortPreviewModalProps) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(15);
  const scrollListRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      setSelectedIds(new Set(plan.moves.map((m) => m.bookmarkId)));
      setCurrentPage(1);
    }
  }, [open, plan]);

  const pagination = useMemo(
    () => paginateItems(plan.moves, currentPage, pageSize),
    [plan.moves, currentPage, pageSize],
  );

  if (!open) return null;

  const toggleId = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (selectedIds.size === plan.moves.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(plan.moves.map((m) => m.bookmarkId)));
    }
  };

  const allSelected = plan.moves.length > 0 && selectedIds.size === plan.moves.length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sort-preview-title"
    >
      <div className="w-full max-w-3xl max-h-[86vh] flex flex-col bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden">
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="sort-preview-title" className="text-lg font-semibold text-slate-900">
              Konfirmasi Perubahan Sortir
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Tinjau daftar bookmark yang akan dipindahkan sebelum perubahan diterapkan.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela konfirmasi sortir"
            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-2">
            <span>
              Siap dipindah:{' '}
              <strong className="font-mono tabular-nums text-slate-900">
                {selectedIds.size}/{plan.moves.length}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Tetap di folder asal:{' '}
              <strong className="font-mono tabular-nums text-slate-900">
                {plan.unchangedCount}
              </strong>
            </span>
            {plan.foldersToCreate.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-blue-700 font-medium">
                  <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  Folder baru: {plan.foldersToCreate.join(', ')}
                </span>
              </>
            )}
          </div>
          {plan.moves.length > 0 && (
            <button
              type="button"
              onClick={toggleAll}
              className="text-blue-700 hover:text-blue-900 font-medium whitespace-nowrap"
            >
              {allSelected ? 'Batalkan semua pilihan' : 'Pilih semua'}
            </button>
          )}
        </div>

        <div ref={scrollListRef} className="flex-1 overflow-y-auto divide-y divide-slate-200">
          {plan.moves.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-medium text-slate-900">
                Semua bookmark sudah berada di folder yang sesuai.
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Tambahkan aturan baru atau ubah pola domain/path di menu Aturan &amp; Tag untuk
                menyortir bookmark lainnya.
              </p>
            </div>
          ) : (
            pagination.items.map((move) => {
              const checked = selectedIds.has(move.bookmarkId);
              return (
                <label
                  key={move.bookmarkId}
                  className="flex items-start gap-3.5 px-6 py-3.5 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleId(move.bookmarkId)}
                    aria-label={`Pilih pemindahan ${move.title}`}
                    className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-slate-900 truncate">{move.title}</p>
                    <p className="mt-0.5 font-mono text-xs text-slate-500 truncate">{move.url}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="text-slate-500">{move.fromFolderPath}</span>
                      <ArrowRight className="h-3.5 w-3.5 text-blue-600 shrink-0" aria-hidden="true" />
                      <span className="font-medium text-slate-900">{move.toFolderPath}</span>
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-slate-600">Aturan: {move.matchedRuleName}</span>
                      {move.tagsToAdd.length > 0 && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-blue-700">
                            +Tag: {move.tagsToAdd.map((t) => `#${t}`).join(', ')}
                          </span>
                        </>
                      )}
                      {move.categoryToSet && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-blue-700">Kategori: {move.categoryToSet}</span>
                        </>
                      )}
                    </div>
                  </div>
                </label>
              );
            })
          )}
        </div>

        <PaginationBar
          pagination={pagination}
          itemLabel="pemindahan"
          ariaLabel="Paginasi pratinjau pemindahan bookmark"
          compact
          onPageChange={(nextPage) => {
            setCurrentPage(nextPage);
            scrollListRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          pageSizeOptions={MODAL_PAGE_SIZE_OPTIONS}
          onPageSizeChange={(nextSize) => {
            setPageSize(nextSize);
            setCurrentPage(1);
          }}
        />

        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-200 bg-slate-50">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={selectedIds.size === 0}
            onClick={() => onConfirmApply(selectedIds)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
          >
            <Check className="h-4 w-4" aria-hidden="true" />
            Terapkan Perubahan ({selectedIds.size})
          </button>
        </div>
      </div>
    </div>
  );
}
