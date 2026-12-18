import { useMemo, useRef, useState } from 'react';
import { Folder, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import type { WeeklySortSummary } from '../engine/sortStats';
import { parseAndNormalizeUrl } from '../engine/urlNormalizer';
import type {
  BookmarkFolder,
  BookmarkItem,
  ExtensionSettings,
  SortHistoryEntry,
  SortPlan,
} from '../types/bookmark';
import { paginateItems } from '../utils/pagination';
import { PaginationBar } from './PaginationBar';
import { WeeklyAutoSortChart } from './WeeklyAutoSortChart';

const BOOKMARK_PAGE_SIZE_OPTIONS = [10, 20, 50, 100] as const;

interface BookmarksViewProps {
  bookmarks: BookmarkItem[];
  folders: BookmarkFolder[];
  categories: string[];
  settings: ExtensionSettings;
  sortPlan: SortPlan;
  weeklySortSummary: WeeklySortSummary;
  lastHistory: SortHistoryEntry | null;
  statusBanner: string | null;
  onToggleAutoSort: (enabled: boolean) => void;
  onOpenAddModal: () => void;
  onOpenSortPreview: () => void;
  onUndoLastSort: () => void;
  onDeleteBookmark: (id: string) => void;
}

export function BookmarksView({
  bookmarks,
  folders,
  categories,
  settings,
  sortPlan,
  weeklySortSummary,
  lastHistory,
  statusBanner,
  onToggleAutoSort,
  onOpenAddModal,
  onOpenSortPreview,
  onUndoLastSort,
  onDeleteBookmark,
}: BookmarksViewProps) {
  const [selectedFolderId, setSelectedFolderId] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(10);
  const tableTopRef = useRef<HTMLElement | null>(null);

  const folderMap = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders]);
  const pendingMoveMap = useMemo(
    () => new Map(sortPlan.moves.map((m) => [m.bookmarkId, m])),
    [sortPlan.moves],
  );

  const folderCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const bm of bookmarks) {
      counts.set(bm.folderId, (counts.get(bm.folderId) ?? 0) + 1);
    }
    return counts;
  }, [bookmarks]);

  const filteredBookmarks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return bookmarks.filter((bm) => {
      if (selectedFolderId !== 'all' && bm.folderId !== selectedFolderId) return false;
      if (selectedCategory !== 'all' && bm.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        bm.title.toLowerCase().includes(q) ||
        bm.url.toLowerCase().includes(q) ||
        bm.tags.some((t) => t.toLowerCase().includes(q)) ||
        bm.category.toLowerCase().includes(q)
      );
    });
  }, [bookmarks, selectedFolderId, selectedCategory, searchQuery]);

  const pagination = useMemo(
    () => paginateItems(filteredBookmarks, currentPage, pageSize),
    [filteredBookmarks, currentPage, pageSize],
  );

  const handleSelectFolder = (folderId: string) => {
    setSelectedFolderId(folderId);
    setCurrentPage(1);
  };

  const handleSelectCategory = (category: string) => {
    setSelectedCategory(category);
    setCurrentPage(1);
  };

  const handleSearchChange = (query: string) => {
    setSearchQuery(query);
    setCurrentPage(1);
  };

  const handlePageChange = (nextPage: number) => {
    setCurrentPage(nextPage);
    tableTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const handlePageSizeChange = (nextSize: number) => {
    setPageSize(nextSize);
    setCurrentPage(1);
  };

  const inboxCount = folderCounts.get(settings.defaultInboxFolderId) ?? 0;

  return (
    <div className="space-y-6">
      {/* Summary Strip + Mode Controls */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="grid grid-cols-3 gap-6 sm:gap-10">
            <div>
              <p className="text-xs text-slate-500">Total Bookmark</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
                {bookmarks.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Di Inbox</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
                {inboxCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Siap Disortir</p>
              <p
                className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
                  sortPlan.moves.length > 0 ? 'text-blue-600' : 'text-emerald-600'
                }`}
              >
                {sortPlan.moves.length}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-3 md:pt-0 border-t md:border-t-0 border-slate-200">
            <label className="inline-flex items-center gap-2.5 px-3 py-2 rounded-md border border-slate-200 bg-slate-50 text-sm text-slate-800 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={settings.autoSortOnCreate}
                onChange={(e) => onToggleAutoSort(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span className="font-medium whitespace-nowrap">
                Sortir Otomatis saat Tambah
              </span>
            </label>

            <button
              type="button"
              onClick={onOpenAddModal}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Tambah Bookmark
            </button>
          </div>
        </div>

        {(statusBanner || lastHistory) && (
          <div className="mt-4 pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-sm">
            <p className="text-slate-700" role="status">
              {statusBanner ?? lastHistory?.summary}
            </p>
            {lastHistory && (
              <button
                type="button"
                onClick={onUndoLastSort}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Urungkan Sortir Terakhir
              </button>
            )}
          </div>
        )}
      </div>

      {/* Weekly Auto-Sort Recharts Visualization */}
      <WeeklyAutoSortChart summary={weeklySortSummary} />

      {/* Main Split: Folder Tree + Bookmark Table */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Folder Filter Column */}
        <section
          aria-label="Daftar folder bookmark"
          className="xl:col-span-3 bg-white border border-slate-200 rounded-lg overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Folder Bookmark</h2>
          </div>
          <div className="p-2 space-y-0.5">
            <button
              type="button"
              onClick={() => handleSelectFolder('all')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-md text-sm transition-colors ${
                selectedFolderId === 'all'
                  ? 'bg-blue-50 text-blue-700 font-medium'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span className="truncate">Semua Folder</span>
              <span className="font-mono text-xs tabular-nums">{bookmarks.length}</span>
            </button>

            {folders.map((folder) => {
              const count = folderCounts.get(folder.id) ?? 0;
              const isSelected = selectedFolderId === folder.id;
              const isChild = Boolean(folder.parentId);
              return (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => handleSelectFolder(folder.id)}
                  className={`w-full flex items-center justify-between gap-2 py-2 pr-3 rounded-md text-sm transition-colors ${
                    isChild ? 'pl-6' : 'pl-3'
                  } ${
                    isSelected
                      ? 'bg-blue-50 text-blue-700 font-medium'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Folder
                      className={`h-4 w-4 shrink-0 ${
                        isSelected ? 'text-blue-600' : 'text-slate-400'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{folder.name}</span>
                  </span>
                  <span className="font-mono text-xs tabular-nums text-slate-500">{count}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Bookmark List Table */}
        <section
          ref={tableTopRef}
          aria-label="Daftar bookmark"
          className="xl:col-span-9 bg-white border border-slate-200 rounded-lg overflow-hidden"
        >
          <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                aria-hidden="true"
              />
              <label htmlFor="bookmark-search" className="sr-only">
                Cari bookmark berdasarkan judul, domain, atau tag
              </label>
              <input
                id="bookmark-search"
                type="search"
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="Cari judul, domain, path, atau tag..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <label htmlFor="category-filter" className="sr-only">
                Filter kategori
              </label>
              <select
                id="category-filter"
                value={selectedCategory}
                onChange={(e) => handleSelectCategory(e.target.value)}
                className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="all">Semua Kategori</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredBookmarks.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <p className="text-sm font-medium text-slate-900">
                Tidak ada bookmark yang cocok dengan filter ini.
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Ubah kata kunci pencarian atau tambahkan bookmark baru.
              </p>
              {(searchQuery || selectedFolderId !== 'all' || selectedCategory !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedFolderId('all');
                    setSelectedCategory('all');
                    setCurrentPage(1);
                  }}
                  className="mt-4 px-3.5 py-2 text-sm font-medium text-blue-700 bg-blue-50 rounded-md hover:bg-blue-100"
                >
                  Reset Filter
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full lg:table-fixed text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-4 lg:w-[44%]">Bookmark &amp; Tautan</th>
                      <th className="py-2.5 px-3 lg:w-[22%]">Folder Saat Ini</th>
                      <th className="py-2.5 px-3 lg:w-[26%]">Status Aturan</th>
                      <th className="py-2.5 px-3 lg:w-[8%] text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {pagination.items.map((bm) => {
                    const folder = folderMap.get(bm.folderId);
                    const pendingMove = pendingMoveMap.get(bm.id);
                    const parsed = parseAndNormalizeUrl(bm.url);

                    return (
                      <tr key={bm.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 min-w-0">
                          <p className="font-medium text-slate-900 truncate" title={bm.title}>
                            {bm.title}
                          </p>
                          <p
                            className="mt-0.5 font-mono text-xs text-slate-500 truncate"
                            title={bm.url}
                          >
                            {parsed.valid ? `${parsed.hostname}${parsed.pathname}` : bm.url}
                          </p>
                          {(bm.category || bm.tags.length > 0) && (
                            <p className="mt-1 text-xs text-slate-500 truncate">
                              {[bm.category, ...bm.tags.map((t) => `#${t}`)]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          )}
                        </td>

                        <td className="py-3 px-3 text-xs text-slate-700 align-top">
                          <span className="block leading-relaxed">
                            {folder?.path ?? 'Inbox Bookmark'}
                          </span>
                        </td>

                        <td className="py-3 px-3 text-xs align-top">
                          {pendingMove ? (
                            <button
                              type="button"
                              onClick={onOpenSortPreview}
                              className="text-left text-blue-700 hover:underline font-medium leading-relaxed"
                            >
                              Pindah → {pendingMove.toFolderPath}
                            </button>
                          ) : (
                            <span className="text-slate-500">Sesuai</span>
                          )}
                        </td>

                        <td className="py-3 px-3 text-right align-top">
                          <button
                            type="button"
                            onClick={() => onDeleteBookmark(bm.id)}
                            aria-label={`Hapus bookmark ${bm.title}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                pagination={pagination}
                itemLabel="bookmark"
                ariaLabel="Paginasi daftar bookmark"
                onPageChange={handlePageChange}
                pageSizeOptions={BOOKMARK_PAGE_SIZE_OPTIONS}
                onPageSizeChange={handlePageSizeChange}
              />
            </>
          )}
        </section>
      </div>
    </div>
  );
}
