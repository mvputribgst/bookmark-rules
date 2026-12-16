import { useMemo, useState } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, FolderSearch, Plus, RefreshCw } from 'lucide-react';
import type { FolderAnalysisResult } from '../engine/folderAnalyzer';
import { normalizeFolderPath } from '../engine/ruleEngine';
import type { FolderRuleProposal, SortRule } from '../types/bookmark';
import { buildPageNumbers, paginateItems } from '../utils/pagination';

interface FolderAnalyzerPanelProps {
  analysis: FolderAnalysisResult;
  onPromoteProposal: (rule: Omit<SortRule, 'id' | 'priority'>) => void;
  onPromoteAllClean: (rules: Array<Omit<SortRule, 'id' | 'priority'>>) => void;
}

interface ProposalDraftOverride {
  proposedName?: string;
  domainPattern?: string;
  pathPattern?: string;
  targetFolderPath?: string;
}

export function FolderAnalyzerPanel({
  analysis,
  onPromoteProposal,
  onPromoteAllClean,
}: FolderAnalyzerPanelProps) {
  const [overrides, setOverrides] = useState<Record<string, ProposalDraftOverride>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 5;

  const pagination = useMemo(
    () => paginateItems(analysis.proposals, currentPage, pageSize),
    [analysis.proposals, currentPage],
  );

  const pageTokens = useMemo(
    () => buildPageNumbers(pagination.currentPage, pagination.totalPages),
    [pagination.currentPage, pagination.totalPages],
  );

  const getEffective = (p: FolderRuleProposal) => {
    const ov = overrides[p.id];
    return {
      proposedName: ov?.proposedName ?? p.proposedName,
      domainPattern: ov?.domainPattern ?? p.domainPattern,
      pathPattern: ov?.pathPattern ?? p.pathPattern,
      targetFolderPath: ov?.targetFolderPath ?? p.targetFolderPath,
    };
  };

  const toRulePayload = (p: FolderRuleProposal): Omit<SortRule, 'id' | 'priority'> => {
    const eff = getEffective(p);
    return {
      name: eff.proposedName.trim() || p.proposedName,
      enabled: true,
      domainPattern: eff.domainPattern.trim(),
      pathPattern: eff.pathPattern.trim(),
      pathMatchType: p.pathMatchType,
      titleKeyword: p.titleKeyword,
      matchTags: p.matchTags,
      matchCategory: p.matchCategory,
      targetFolderPath: normalizeFolderPath(eff.targetFolderPath) || p.targetFolderPath,
      assignTags: p.assignTags,
      assignCategory: p.assignCategory,
    };
  };

  const cleanProposals = analysis.proposals.filter((p) => p.conflictCount === 0);

  const handlePromoteOne = (p: FolderRuleProposal) => {
    const payload = toRulePayload(p);
    onPromoteProposal(payload);
    setNotice(
      `Usulan "${payload.name}" berhasil dijadikan aturan resmi menuju folder "${payload.targetFolderPath}".`,
    );
  };

  const handlePromoteAll = () => {
    if (cleanProposals.length === 0) return;
    const payloads = cleanProposals.map(toRulePayload);
    onPromoteAllClean(payloads);
    setNotice(`${payloads.length} usulan aturan bebas konflik berhasil diresmikan.`);
  };

  return (
    <div className="space-y-6">
      {/* Summary Header Card */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <FolderSearch className="h-5 w-5 text-blue-600 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900">
                Analisis Struktur Folder Alami → Usulan Aturan Resmi
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Memindai folder bookmark yang sudah Anda susun secara alami untuk mendeteksi pola
                domain, path, tag, atau kategori berulang dan mengubahnya menjadi aturan resmi
                dalam satu klik.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {cleanProposals.length > 1 && (
              <button
                type="button"
                onClick={handlePromoteAll}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Resmikan Semua ({cleanProposals.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setOverrides({});
                setNotice('Struktur folder alami dipindai ulang berdasarkan bookmark terbaru.');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Pindai Ulang
            </button>
          </div>
        </div>

        <div className="mt-4 pt-4 border-t border-slate-200 grid grid-cols-3 gap-6 max-w-xl">
          <div>
            <p className="text-xs text-slate-500">Folder Dianalisis</p>
            <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-slate-900">
              {analysis.analyzedFolders}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Sudah Tercakup Aturan</p>
            <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-emerald-600">
              {analysis.alreadyCoveredFolders}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Usulan Aturan Baru</p>
            <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-blue-600">
              {analysis.proposals.length}
            </p>
          </div>
        </div>

        {notice && (
          <p
            role="status"
            className="mt-4 px-3.5 py-2.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md"
          >
            {notice}
          </p>
        )}
      </section>

      {/* Proposals List */}
      {analysis.proposals.length === 0 ? (
        <section className="bg-white border border-slate-200 rounded-lg px-6 py-12 text-center space-y-2">
          <CheckCircle2 className="h-7 w-7 text-emerald-600 mx-auto" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-slate-900">
            Seluruh Folder Alami Sudah Tercakup Aturan Resmi
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Tambahkan minimal 2 bookmark ke folder baru di luar Inbox untuk memunculkan rekomendasi
            pola aturan otomatis.
          </p>
        </section>
      ) : (
        <div className="space-y-4">
          {pagination.items.map((proposal) => {
            const eff = getEffective(proposal);
            return (
              <article
                key={proposal.id}
                className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-slate-900 text-sm">
                        Folder Alami: {proposal.targetFolderPath}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-blue-700">
                        Keyakinan {proposal.confidence}% ({proposal.matchedCount}/
                        {proposal.totalInFolder} bookmark)
                      </span>
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span
                        className={
                          proposal.conflictCount === 0
                            ? 'font-medium text-emerald-700'
                            : 'font-medium text-amber-700'
                        }
                      >
                        {proposal.conflictCount === 0
                          ? 'Bebas Konflik'
                          : `${proposal.conflictCount} Potensi Konflik`}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      Pola terdeteksi: {proposal.signals.join(' · ')}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => handlePromoteOne(proposal)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 whitespace-nowrap shrink-0 self-start"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Jadikan Aturan Resmi
                  </button>
                </div>

                {/* Quick Editable Rule Fields Before Promotion */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-slate-100">
                  <div>
                    <label
                      htmlFor={`prop-name-${proposal.id}`}
                      className="block text-[11px] font-medium text-slate-600"
                    >
                      Nama Aturan Usulan
                    </label>
                    <input
                      id={`prop-name-${proposal.id}`}
                      type="text"
                      value={eff.proposedName}
                      onChange={(e) =>
                        setOverrides((prev) => ({
                          ...prev,
                          [proposal.id]: { ...prev[proposal.id], proposedName: e.target.value },
                        }))
                      }
                      className="mt-1 w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor={`prop-domain-${proposal.id}`}
                      className="block text-[11px] font-medium text-slate-600"
                    >
                      Pola Domain
                    </label>
                    <input
                      id={`prop-domain-${proposal.id}`}
                      type="text"
                      value={eff.domainPattern}
                      onChange={(e) =>
                        setOverrides((prev) => ({
                          ...prev,
                          [proposal.id]: { ...prev[proposal.id], domainPattern: e.target.value },
                        }))
                      }
                      placeholder="(opsional)"
                      className="mt-1 w-full px-2.5 py-1.5 font-mono text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor={`prop-path-${proposal.id}`}
                      className="block text-[11px] font-medium text-slate-600"
                    >
                      Pola Path ({proposal.pathMatchType})
                    </label>
                    <input
                      id={`prop-path-${proposal.id}`}
                      type="text"
                      value={eff.pathPattern}
                      onChange={(e) =>
                        setOverrides((prev) => ({
                          ...prev,
                          [proposal.id]: { ...prev[proposal.id], pathPattern: e.target.value },
                        }))
                      }
                      placeholder="(opsional)"
                      className="mt-1 w-full px-2.5 py-1.5 font-mono text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor={`prop-target-${proposal.id}`}
                      className="block text-[11px] font-medium text-slate-600"
                    >
                      Folder Tujuan
                    </label>
                    <input
                      id={`prop-target-${proposal.id}`}
                      type="text"
                      value={eff.targetFolderPath}
                      onChange={(e) =>
                        setOverrides((prev) => ({
                          ...prev,
                          [proposal.id]: {
                            ...prev[proposal.id],
                            targetFolderPath: e.target.value,
                          },
                        }))
                      }
                      className="mt-1 w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

                {/* Sample Bookmarks Backing the Proposal */}
                <div className="p-3 rounded-md bg-slate-50 border border-slate-200 space-y-1">
                  <p className="text-[11px] font-medium text-slate-600">
                    Contoh bookmark di folder ini yang cocok:
                  </p>
                  {proposal.sampleBookmarks.map((bm) => (
                    <p key={bm.id} className="text-xs text-slate-700 truncate">
                      · <span className="font-medium text-slate-900">{bm.title}</span>{' '}
                      <span className="font-mono text-[11px] text-slate-500">({bm.url})</span>
                    </p>
                  ))}
                </div>
              </article>
            );
          })}

          {pagination.totalPages > 1 && (
            <nav
              aria-label="Paginasi usulan aturan folder alami"
              className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <p className="text-xs font-mono tabular-nums text-slate-600">
                Menampilkan{' '}
                <span className="font-semibold text-slate-900">
                  {pagination.startIndex}–{pagination.endIndex}
                </span>{' '}
                dari <span className="font-semibold text-slate-900">{pagination.totalItems}</span>{' '}
                usulan · Halaman {pagination.currentPage}/{pagination.totalPages}
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={!pagination.hasPrev}
                  onClick={() => setCurrentPage(Math.max(1, pagination.currentPage - 1))}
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
                      onClick={() => setCurrentPage(token)}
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
                  onClick={() =>
                    setCurrentPage(Math.min(pagination.totalPages, pagination.currentPage + 1))
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  Berikutnya
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </nav>
          )}
        </div>
      )}
    </div>
  );
}
