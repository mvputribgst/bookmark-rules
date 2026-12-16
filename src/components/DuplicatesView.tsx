import { useMemo, useRef, useState, type FormEvent } from 'react';
import { Check, ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { parseAndNormalizeUrl } from '../engine/urlNormalizer';
import type {
  BookmarkFolder,
  DomainAlias,
  DuplicateGroup,
  DuplicateReason,
  ExtensionSettings,
} from '../types/bookmark';
import { buildPageNumbers, paginateItems } from '../utils/pagination';

interface DuplicatesViewProps {
  groups: DuplicateGroup[];
  folders: BookmarkFolder[];
  domainAliases: DomainAlias[];
  settings: ExtensionSettings;
  onResolveGroup: (keepId: string, removeIds: string[]) => void;
  onAddAlias: (fromDomain: string, toDomain: string, note: string) => void;
  onDeleteAlias: (id: string) => void;
  onUpdateSettings: (patch: Partial<ExtensionSettings>) => void;
}

type FilterMode = 'all' | 'cross_domain' | 'exact';

const PAGE_SIZE_OPTIONS = [3, 5, 10, 25, 50] as const;

export function DuplicatesView({
  groups,
  folders,
  domainAliases,
  settings,
  onResolveGroup,
  onAddAlias,
  onDeleteAlias,
  onUpdateSettings,
}: DuplicatesViewProps) {
  const [filter, setFilter] = useState<FilterMode>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(5);
  const [keepChoices, setKeepChoices] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const listTopRef = useRef<HTMLDivElement | null>(null);

  // New alias form
  const [fromDomain, setFromDomain] = useState('');
  const [toDomain, setToDomain] = useState('');
  const [aliasNote, setAliasNote] = useState('');
  const [aliasError, setAliasError] = useState<string | null>(null);

  const folderMap = useMemo(() => new Map(folders.map((f) => [f.id, f.path])), [folders]);

  const filteredGroups = useMemo(() => {
    if (filter === 'all') return groups;
    if (filter === 'exact') return groups.filter((g) => g.reason === 'exact_canonical');
    return groups.filter(
      (g) => g.reason === 'domain_alias_path' || g.reason === 'cross_domain_same_path',
    );
  }, [groups, filter]);

  const pagination = useMemo(
    () => paginateItems(filteredGroups, currentPage, pageSize),
    [filteredGroups, currentPage, pageSize],
  );

  const pageTokens = useMemo(
    () => buildPageNumbers(pagination.currentPage, pagination.totalPages),
    [pagination.currentPage, pagination.totalPages],
  );

  const handleSelectFilter = (nextFilter: FilterMode) => {
    setFilter(nextFilter);
    setCurrentPage(1);
  };

  const handlePageSizeChange = (nextSize: number) => {
    setPageSize(nextSize);
    setCurrentPage(1);
  };

  const handlePageChange = (nextPage: number) => {
    const clamped = Math.min(Math.max(1, nextPage), pagination.totalPages);
    setCurrentPage(clamped);
    listTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const crossDomainCount = groups.filter(
    (g) => g.reason === 'domain_alias_path' || g.reason === 'cross_domain_same_path',
  ).length;
  const exactCount = groups.filter((g) => g.reason === 'exact_canonical').length;

  const getKeepId = (group: DuplicateGroup) => keepChoices[group.id] ?? group.recommendedKeepId;

  const handleCleanGroup = (group: DuplicateGroup) => {
    const keepId = getKeepId(group);
    const removeIds = group.items.filter((i) => i.id !== keepId).map((i) => i.id);
    if (removeIds.length === 0) return;
    onResolveGroup(keepId, removeIds);
    setNotice(
      `Menghapus ${removeIds.length} bookmark duplikat dan mempertahankan 1 tautan utama.`,
    );
  };

  const handleAddAliasSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanFrom = fromDomain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    const cleanTo = toDomain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    if (!cleanFrom || !cleanTo || cleanFrom === cleanTo) {
      setAliasError('Masukkan dua domain berbeda (contoh: twitter.com dan x.com).');
      return;
    }
    onAddAlias(cleanFrom, cleanTo, aliasNote.trim());
    setFromDomain('');
    setToDomain('');
    setAliasNote('');
    setAliasError(null);
  };

  const getReasonHeading = (reason: DuplicateReason): string => {
    if (reason === 'exact_canonical') return 'URL Kanonis Persis';
    if (reason === 'domain_alias_path') return 'Migrasi Domain Terdaftar';
    return 'Path Sama di Domain Berbeda';
  };

  return (
    <div className="space-y-6">
      {/* Header & Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Pemindai Duplikat Cerdas (Lintas Domain &amp; Kanonis)
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Mendeteksi tautan ganda walaupun domain telah berubah (misalnya migrasi domain atau
              subdomain lama) selama struktur path-nya sama.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start shrink-0">
            <button
              type="button"
              onClick={() => handleSelectFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                filter === 'all'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Semua ({groups.length})
            </button>
            <button
              type="button"
              onClick={() => handleSelectFilter('cross_domain')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                filter === 'cross_domain'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Lintas Domain ({crossDomainCount})
            </button>
            <button
              type="button"
              onClick={() => handleSelectFilter('exact')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                filter === 'exact'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              URL Persis ({exactCount})
            </button>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center gap-6 text-xs text-slate-700">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.stripTrackingParams}
              onChange={(e) => onUpdateSettings({ stripTrackingParams: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>Abaikan parameter pelacak (utm_*, fbclid, ref)</span>
          </label>

          <label className="inline-flex items-center gap-2">
            <span>Kedalaman segmen path minimum lintas domain:</span>
            <select
              aria-label="Kedalaman segmen path minimum"
              value={settings.minPathSegmentsForCrossDomain}
              onChange={(e) =>
                onUpdateSettings({ minPathSegmentsForCrossDomain: Number(e.target.value) })
              }
              className="px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded"
            >
              <option value={1}>1 segmen</option>
              <option value={2}>2 segmen (Disarankan)</option>
              <option value={3}>3 segmen (Ketat)</option>
            </select>
          </label>
        </div>

        {notice && (
          <p role="status" className="text-sm text-emerald-700 font-medium">
            {notice}
          </p>
        )}
      </div>

      {/* Duplicate Groups List */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div ref={listTopRef} className="xl:col-span-8 space-y-4">
          {filteredGroups.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
              <p className="font-mono tabular-nums">
                Menampilkan{' '}
                <span className="font-semibold text-slate-900">
                  {pagination.startIndex}–{pagination.endIndex}
                </span>{' '}
                dari <span className="font-semibold text-slate-900">{pagination.totalItems}</span>{' '}
                grup duplikat
              </p>
              <label className="inline-flex items-center gap-2">
                <span>Per halaman:</span>
                <select
                  aria-label="Jumlah grup duplikat per halaman"
                  value={pageSize}
                  onChange={(e) => handlePageSizeChange(Number(e.target.value))}
                  className="px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {PAGE_SIZE_OPTIONS.map((size) => (
                    <option key={size} value={size}>
                      {size} grup
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          {filteredGroups.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg px-6 py-12 text-center">
              <p className="text-sm font-medium text-slate-900">
                Tidak ada duplikat ditemukan pada kategori ini.
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Seluruh tautan bookmark Anda sudah bersih dan unik.
              </p>
            </div>
          ) : (
            pagination.items.map((group) => {
              const keepId = getKeepId(group);
              const removeCount = group.items.length - 1;

              return (
                <article
                  key={group.id}
                  className="bg-white border border-slate-200 rounded-lg overflow-hidden"
                >
                  <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-900">
                        {getReasonHeading(group.reason)}
                        <span className="font-normal text-slate-500"> · {group.reasonLabel}</span>
                      </p>
                      <p
                        className="mt-0.5 font-mono text-xs text-slate-600 truncate"
                        title={group.sharedKey}
                      >
                        Kunci bersama: {group.sharedKey}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCleanGroup(group)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 whitespace-nowrap shrink-0 self-start sm:self-center"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      Hapus {removeCount} Duplikat
                    </button>
                  </div>

                  <div className="divide-y divide-slate-200">
                    {group.items.map((item) => {
                      const isKept = keepId === item.id;
                      const isRecommended = group.recommendedKeepId === item.id;
                      const parsed = parseAndNormalizeUrl(item.url);
                      const folderPath = folderMap.get(item.folderId) ?? 'Inbox Bookmark';

                      return (
                        <label
                          key={item.id}
                          className={`flex items-start gap-3.5 px-5 py-3.5 cursor-pointer transition-colors ${
                            isKept ? 'bg-blue-50/40' : 'hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="radio"
                            name={`keep-${group.id}`}
                            checked={isKept}
                            onChange={() =>
                              setKeepChoices((prev) => ({ ...prev, [group.id]: item.id }))
                            }
                            aria-label={`Pertahankan ${item.title}`}
                            className="mt-1 h-4 w-4 border-slate-300 text-blue-600 focus:ring-blue-500"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-medium text-slate-900">
                                {item.title}
                              </span>
                              <span className="text-xs text-slate-400" aria-hidden="true">
                                ·
                              </span>
                              <span
                                className={`text-xs font-medium ${
                                  isKept ? 'text-emerald-700' : 'text-red-600'
                                }`}
                              >
                                {isKept ? 'Dipertahankan' : 'Akan dihapus'}
                              </span>
                              {isRecommended && (
                                <>
                                  <span className="text-xs text-slate-400" aria-hidden="true">
                                    ·
                                  </span>
                                  <span className="text-xs text-blue-700">Disarankan</span>
                                </>
                              )}
                            </div>
                            <p className="mt-0.5 font-mono text-xs text-slate-600 break-all">
                              <span className="font-semibold text-slate-900">
                                {parsed.hostname}
                              </span>
                              <span>{parsed.pathname}</span>
                              {parsed.search && (
                                <span className="text-slate-400">{parsed.search}</span>
                              )}
                            </p>
                            <p className="mt-1 text-xs text-slate-500">
                              Folder: {folderPath}
                              {item.tags.length > 0 &&
                                ` · ${item.tags.map((t) => `#${t}`).join(' ')}`}
                            </p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </article>
              );
            })
          )}

          {filteredGroups.length > 0 && (
            <nav
              aria-label="Paginasi temuan duplikat"
              className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <p className="text-xs font-mono tabular-nums text-slate-600">
                Halaman <span className="font-semibold text-slate-900">{pagination.currentPage}</span>{' '}
                dari <span className="font-semibold text-slate-900">{pagination.totalPages}</span>
              </p>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={!pagination.hasPrev}
                  onClick={() => handlePageChange(pagination.currentPage - 1)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Sebelumnya
                </button>

                {pageTokens.map((token, idx) =>
                  token === 'ellipsis' ? (
                    <span
                      key={`ellipsis-${idx}`}
                      className="px-2 py-1 text-xs text-slate-400 select-none"
                      aria-hidden="true"
                    >
                      …
                    </span>
                  ) : (
                    <button
                      key={token}
                      type="button"
                      onClick={() => handlePageChange(token)}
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
                  onClick={() => handlePageChange(pagination.currentPage + 1)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  Berikutnya
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </nav>
          )}
        </div>

        {/* Domain Migration Alias Panel */}
        <aside className="xl:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Alias Migrasi Domain</h3>
            <p className="mt-1 text-xs text-slate-500">
              Pasangkan domain lama dan baru agar path singkat seperti <span className="font-mono">/docs/intro</span> tetap terdeteksi sebagai duplikat.
            </p>
          </div>

          <ul className="divide-y divide-slate-200 border-t border-b border-slate-200">
            {domainAliases.map((alias) => (
              <li key={alias.id} className="py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-mono text-xs text-slate-900 truncate">
                    {alias.fromDomain} → {alias.toDomain}
                  </p>
                  {alias.note && <p className="text-xs text-slate-500 truncate">{alias.note}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteAlias(alias.id)}
                  aria-label={`Hapus alias ${alias.fromDomain} ke ${alias.toDomain}`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>

          <form onSubmit={handleAddAliasSubmit} className="space-y-3">
            {aliasError && (
              <p role="alert" className="text-xs text-red-600">
                {aliasError}
              </p>
            )}
            <div>
              <label htmlFor="alias-from" className="block text-xs font-medium text-slate-700">
                Domain Lama
              </label>
              <input
                id="alias-from"
                type="text"
                value={fromDomain}
                onChange={(e) => setFromDomain(e.target.value)}
                placeholder="lama.contoh.id"
                className="mt-1 w-full px-3 py-1.5 font-mono text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label htmlFor="alias-to" className="block text-xs font-medium text-slate-700">
                Domain Baru
              </label>
              <input
                id="alias-to"
                type="text"
                value={toDomain}
                onChange={(e) => setToDomain(e.target.value)}
                placeholder="baru.contoh.id"
                className="mt-1 w-full px-3 py-1.5 font-mono text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label htmlFor="alias-note" className="block text-xs font-medium text-slate-700">
                Catatan (Opsional)
              </label>
              <input
                id="alias-note"
                type="text"
                value={aliasNote}
                onChange={(e) => setAliasNote(e.target.value)}
                placeholder="Migrasi rebranding"
                className="mt-1 w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Tambah Alias Domain
            </button>
          </form>
        </aside>
      </div>
    </div>
  );
}
