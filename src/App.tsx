import { useEffect, useMemo, useState } from 'react';
import { FolderSync, Menu } from 'lucide-react';
import { AddBookmarkModal } from './components/AddBookmarkModal';
import { BookmarksView } from './components/BookmarksView';
import { DuplicatesView } from './components/DuplicatesView';
import { FolderAnalyzerPanel } from './components/FolderAnalyzerPanel';
import { ImportExportView } from './components/ImportExportView';
import { RulesView } from './components/RulesView';
import { Sidebar } from './components/Sidebar';
import { SortPreviewModal } from './components/SortPreviewModal';
import { TestingPackageView } from './components/TestingPackageView';
import {
  SEED_BOOKMARKS,
  SEED_CATEGORIES,
  SEED_DOMAIN_ALIASES,
  SEED_FOLDERS,
  SEED_RULES,
  SEED_SETTINGS,
  SEED_TAGS,
} from './data/seedData';
import { detectDuplicates } from './engine/duplicateDetector';
import { analyzeNaturalFolders } from './engine/folderAnalyzer';
import {
  applySortPlanMoves,
  createBookmarkWithAutoSort,
  undoSortHistory,
} from './engine/mockChromeBookmarks';
import { buildSortPlan } from './engine/ruleEngine';
import { buildConflictGraph, validateRuleset } from './engine/ruleValidator';
import {
  buildLast7DaysSummary,
  buildSeedDailySortStats,
  recordSortActivity,
} from './engine/sortStats';
import type {
  ActiveTab,
  BookmarkFolder,
  BookmarkItem,
  DailySortStat,
  DomainAlias,
  ExtensionSettings,
  RuleExportPayload,
  SortHistoryEntry,
  SortRule,
} from './types/bookmark';

const STORAGE_KEY = 'bookmark_rules_local_state_v1';
const LEGACY_STORAGE_KEY = 'marka_local_state_v1';

interface PersistedWorkspace {
  folders: BookmarkFolder[];
  bookmarks: BookmarkItem[];
  rules: SortRule[];
  categories: string[];
  tags: string[];
  domainAliases: DomainAlias[];
  settings: ExtensionSettings;
  dailySortStats: DailySortStat[];
}

function loadInitialWorkspace(): PersistedWorkspace {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedWorkspace>;
      if (Array.isArray(parsed.bookmarks) && Array.isArray(parsed.rules) && Array.isArray(parsed.folders)) {
        return {
          folders: parsed.folders,
          bookmarks: parsed.bookmarks,
          rules: parsed.rules,
          categories: Array.isArray(parsed.categories) ? parsed.categories : SEED_CATEGORIES,
          tags: Array.isArray(parsed.tags) ? parsed.tags : SEED_TAGS,
          domainAliases: Array.isArray(parsed.domainAliases)
            ? parsed.domainAliases
            : SEED_DOMAIN_ALIASES,
          settings: parsed.settings ? { ...SEED_SETTINGS, ...parsed.settings } : SEED_SETTINGS,
          dailySortStats:
            Array.isArray(parsed.dailySortStats) && parsed.dailySortStats.length > 0
              ? parsed.dailySortStats
              : buildSeedDailySortStats(),
        };
      }
    }
  } catch {
    // Fall back cleanly to deterministic seed data
  }

  return {
    folders: SEED_FOLDERS,
    bookmarks: SEED_BOOKMARKS,
    rules: SEED_RULES,
    categories: SEED_CATEGORIES,
    tags: SEED_TAGS,
    domainAliases: SEED_DOMAIN_ALIASES,
    settings: SEED_SETTINGS,
    dailySortStats: buildSeedDailySortStats(),
  };
}

const TAB_TITLES: Record<ActiveTab, string> = {
  bookmarks: 'Bookmark & Sortir',
  rules: 'Aturan & Tag',
  analyzer: 'Analisis Folder Alami',
  duplicates: 'Deteksi Duplikat',
  'import-export': 'Impor & Ekspor',
  testing: 'Pengujian & Paket',
};

export default function App() {
  const [workspace, setWorkspace] = useState<PersistedWorkspace>(() => loadInitialWorkspace());
  const [activeTab, setActiveTab] = useState<ActiveTab>('bookmarks');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [sortModalOpen, setSortModalOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [lastHistory, setLastHistory] = useState<SortHistoryEntry | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));
    } catch {
      // Ignore quota errors in restricted sandboxes
    }
  }, [workspace]);

  const sortPlan = useMemo(
    () => buildSortPlan(workspace.bookmarks, workspace.folders, workspace.rules),
    [workspace.bookmarks, workspace.folders, workspace.rules],
  );

  const duplicateGroups = useMemo(
    () =>
      detectDuplicates(workspace.bookmarks, {
        stripTrackingParams: workspace.settings.stripTrackingParams,
        minPathSegmentsForCrossDomain: workspace.settings.minPathSegmentsForCrossDomain,
        domainAliases: workspace.domainAliases,
      }),
    [workspace.bookmarks, workspace.settings, workspace.domainAliases],
  );

  const ruleValidation = useMemo(
    () => validateRuleset(workspace.rules),
    [workspace.rules],
  );

  const conflictGraph = useMemo(
    () => buildConflictGraph(workspace.rules, ruleValidation),
    [workspace.rules, ruleValidation],
  );

  const weeklySortSummary = useMemo(
    () => buildLast7DaysSummary(workspace.dailySortStats),
    [workspace.dailySortStats],
  );

  const folderAnalysis = useMemo(
    () =>
      analyzeNaturalFolders({
        folders: workspace.folders,
        bookmarks: workspace.bookmarks,
        existingRules: workspace.rules,
        inboxFolderId: workspace.settings.defaultInboxFolderId,
      }),
    [
      workspace.folders,
      workspace.bookmarks,
      workspace.rules,
      workspace.settings.defaultInboxFolderId,
    ],
  );

  const handleConfirmSort = (selectedIds: Set<string>) => {
    const { nextState, historyEntry, appliedCount } = applySortPlanMoves(
      { folders: workspace.folders, bookmarks: workspace.bookmarks },
      sortPlan,
      selectedIds,
      'manual',
    );
    if (appliedCount > 0) {
      setWorkspace((prev) => ({
        ...prev,
        folders: nextState.folders,
        bookmarks: nextState.bookmarks,
        dailySortStats: recordSortActivity(prev.dailySortStats, { manual: appliedCount }),
      }));
      setLastHistory(historyEntry);
      setStatusBanner(`${appliedCount} bookmark berhasil disortir sesuai aturan.`);
    }
    setSortModalOpen(false);
  };

  const handleUndoLastSort = () => {
    if (!lastHistory) return;
    const restored = undoSortHistory(
      { folders: workspace.folders, bookmarks: workspace.bookmarks },
      lastHistory,
    );
    setWorkspace((prev) => ({
      ...prev,
      folders: restored.folders,
      bookmarks: restored.bookmarks,
      dailySortStats: recordSortActivity(
        prev.dailySortStats,
        lastHistory.mode === 'auto'
          ? { auto: -lastHistory.movedCount }
          : { manual: -lastHistory.movedCount },
        lastHistory.timestamp,
      ),
    }));
    setStatusBanner('Perubahan sortir terakhir berhasil diurungkan.');
    setLastHistory(null);
  };

  const handleAddBookmark = (input: {
    title: string;
    url: string;
    folderId: string;
    tags: string[];
    category: string;
  }) => {
    const outcome = createBookmarkWithAutoSort(
      { folders: workspace.folders, bookmarks: workspace.bookmarks },
      input,
      workspace.rules,
      workspace.settings,
    );

    setWorkspace((prev) => ({
      ...prev,
      folders: outcome.nextState.folders,
      bookmarks: outcome.nextState.bookmarks,
      tags: Array.from(new Set([...prev.tags, ...outcome.created.tags])),
      dailySortStats: outcome.autoSortedByRule
        ? recordSortActivity(prev.dailySortStats, { auto: 1 })
        : prev.dailySortStats,
    }));

    if (outcome.autoSortedByRule) {
      setLastHistory(outcome.historyEntry);
      setStatusBanner(
        `Bookmark "${outcome.created.title}" otomatis masuk ke "${outcome.destinationFolderPath}" (Aturan: ${outcome.autoSortedByRule.name}).`,
      );
    } else {
      setStatusBanner(
        `Bookmark "${outcome.created.title}" disimpan di "${outcome.destinationFolderPath}".`,
      );
    }
  };

  const handleDeleteBookmark = (id: string) => {
    setWorkspace((prev) => ({
      ...prev,
      bookmarks: prev.bookmarks.filter((b) => b.id !== id),
    }));
  };

  const handleToggleAutoSort = (enabled: boolean) => {
    setWorkspace((prev) => ({
      ...prev,
      settings: { ...prev.settings, autoSortOnCreate: enabled },
    }));
    setStatusBanner(
      enabled
        ? 'Sortir otomatis aktif: bookmark baru akan langsung masuk ke folder aturan yang cocok.'
        : 'Mode manual aktif: bookmark baru disimpan di Inbox hingga Anda menyortir secara manual.',
    );
  };

  const handleAddRule = (newRule: Omit<SortRule, 'id' | 'priority'>) => {
    setWorkspace((prev) => {
      const maxPriority = prev.rules.reduce((max, r) => Math.max(max, r.priority), 0);
      const created: SortRule = {
        ...newRule,
        id: `rule-${Date.now()}`,
        priority: maxPriority + 1,
      };
      return {
        ...prev,
        rules: [...prev.rules, created],
      };
    });
  };

  const handleAddMultipleRules = (newRules: Array<Omit<SortRule, 'id' | 'priority'>>) => {
    if (newRules.length === 0) return;
    setWorkspace((prev) => {
      const baseTime = Date.now();
      const maxPriority = prev.rules.reduce((max, r) => Math.max(max, r.priority), 0);
      const createdRules: SortRule[] = newRules.map((rule, idx) => ({
        ...rule,
        id: `rule-${baseTime}-${idx}`,
        priority: maxPriority + idx + 1,
      }));
      return {
        ...prev,
        rules: [...prev.rules, ...createdRules],
      };
    });
  };

  const handleToggleRule = (id: string) => {
    setWorkspace((prev) => ({
      ...prev,
      rules: prev.rules.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)),
    }));
  };

  const handleDeleteRule = (id: string) => {
    setWorkspace((prev) => ({
      ...prev,
      rules: prev.rules.filter((r) => r.id !== id),
    }));
  };

  const handleMovePriority = (id: string, direction: 'up' | 'down') => {
    setWorkspace((prev) => {
      const ordered = [...prev.rules].sort((a, b) => a.priority - b.priority);
      const idx = ordered.findIndex((r) => r.id === id);
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (idx < 0 || swapIdx < 0 || swapIdx >= ordered.length) return prev;
      const copy = [...ordered];
      [copy[idx], copy[swapIdx]] = [copy[swapIdx], copy[idx]];
      const reindexed = copy.map((r, i) => ({ ...r, priority: i + 1 }));
      return { ...prev, rules: reindexed };
    });
  };

  const handleMoveRuleAbove = (ruleId: string, targetRuleId: string) => {
    setWorkspace((prev) => {
      const ordered = [...prev.rules].sort((a, b) => a.priority - b.priority);
      const fromIdx = ordered.findIndex((r) => r.id === ruleId);
      const targetIdx = ordered.findIndex((r) => r.id === targetRuleId);
      if (fromIdx < 0 || targetIdx < 0 || fromIdx <= targetIdx) return prev;
      const [moved] = ordered.splice(fromIdx, 1);
      ordered.splice(targetIdx, 0, moved);
      return {
        ...prev,
        rules: ordered.map((r, i) => ({ ...r, priority: i + 1 })),
      };
    });
  };

  const handleNormalizePriorities = () => {
    setWorkspace((prev) => {
      const ordered = [...prev.rules].sort((a, b) => a.priority - b.priority);
      return {
        ...prev,
        rules: ordered.map((r, i) => ({ ...r, priority: i + 1 })),
      };
    });
  };

  const handleResolveDuplicateGroup = (_keepId: string, removeIds: string[]) => {
    const removeSet = new Set(removeIds);
    setWorkspace((prev) => ({
      ...prev,
      bookmarks: prev.bookmarks.filter((b) => !removeSet.has(b.id)),
    }));
  };

  const handleApplyImport = (payload: RuleExportPayload, mode: 'merge' | 'replace') => {
    setWorkspace((prev) => {
      if (mode === 'replace') {
        return {
          ...prev,
          rules: payload.rules,
          categories: payload.categories.length > 0 ? payload.categories : prev.categories,
          tags: payload.tags.length > 0 ? payload.tags : prev.tags,
          domainAliases: payload.domainAliases,
          settings: payload.settings,
        };
      }

      const existingIds = new Set(prev.rules.map((r) => r.id));
      const mergedRules = [
        ...prev.rules,
        ...payload.rules
          .filter((r) => !existingIds.has(r.id))
          .map((r, idx) => ({ ...r, priority: prev.rules.length + idx + 1 })),
      ];

      const existingAliasKeys = new Set(
        prev.domainAliases.map((a) => `${a.fromDomain}->${a.toDomain}`),
      );
      const mergedAliases = [
        ...prev.domainAliases,
        ...payload.domainAliases.filter(
          (a) => !existingAliasKeys.has(`${a.fromDomain}->${a.toDomain}`),
        ),
      ];

      return {
        ...prev,
        rules: mergedRules,
        categories: Array.from(new Set([...prev.categories, ...payload.categories])),
        tags: Array.from(new Set([...prev.tags, ...payload.tags])),
        domainAliases: mergedAliases,
      };
    });
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        counts={{
          bookmarks: workspace.bookmarks.length,
          rules: workspace.rules.length,
          ruleIssues: ruleValidation.errorCount + ruleValidation.conflictCount,
          analyzerProposals: folderAnalysis.proposals.length,
          duplicates: duplicateGroups.length,
          pendingMoves: sortPlan.moves.length,
        }}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean SaaS Top Bar: Breadcrumb on left, 1 primary CTA on right */}
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden inline-flex h-10 w-10 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900 shrink-0"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 hidden sm:inline whitespace-nowrap">
                Bookmark Rules
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-display text-base font-semibold text-slate-900 truncate">
                {TAB_TITLES[activeTab]}
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSortModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
          >
            <FolderSync className="h-4 w-4" aria-hidden="true" />
            <span>
              Pratinjau &amp; Sortir
              {sortPlan.moves.length > 0 ? ` (${sortPlan.moves.length})` : ''}
            </span>
          </button>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {activeTab === 'bookmarks' && (
            <BookmarksView
              bookmarks={workspace.bookmarks}
              folders={workspace.folders}
              categories={workspace.categories}
              settings={workspace.settings}
              sortPlan={sortPlan}
              weeklySortSummary={weeklySortSummary}
              lastHistory={lastHistory}
              statusBanner={statusBanner}
              onToggleAutoSort={handleToggleAutoSort}
              onOpenAddModal={() => setAddModalOpen(true)}
              onOpenSortPreview={() => setSortModalOpen(true)}
              onUndoLastSort={handleUndoLastSort}
              onDeleteBookmark={handleDeleteBookmark}
            />
          )}

          {activeTab === 'rules' && (
            <RulesView
              rules={workspace.rules}
              categories={workspace.categories}
              tags={workspace.tags}
              validationReport={ruleValidation}
              conflictGraph={conflictGraph}
              folderAnalysis={folderAnalysis}
              onAddRule={handleAddRule}
              onAddMultipleRules={handleAddMultipleRules}
              onToggleRule={handleToggleRule}
              onDeleteRule={handleDeleteRule}
              onMovePriority={handleMovePriority}
              onMoveRuleAbove={handleMoveRuleAbove}
              onNormalizePriorities={handleNormalizePriorities}
              onAddCategory={(cat) =>
                setWorkspace((prev) => ({
                  ...prev,
                  categories: Array.from(new Set([...prev.categories, cat])),
                }))
              }
              onAddTag={(tag) =>
                setWorkspace((prev) => ({
                  ...prev,
                  tags: Array.from(new Set([...prev.tags, tag])),
                }))
              }
            />
          )}

          {activeTab === 'analyzer' && (
            <FolderAnalyzerPanel
              analysis={folderAnalysis}
              onPromoteProposal={handleAddRule}
              onPromoteAllClean={handleAddMultipleRules}
            />
          )}

          {activeTab === 'duplicates' && (
            <DuplicatesView
              groups={duplicateGroups}
              folders={workspace.folders}
              domainAliases={workspace.domainAliases}
              settings={workspace.settings}
              onResolveGroup={handleResolveDuplicateGroup}
              onAddAlias={(fromDomain, toDomain, note) =>
                setWorkspace((prev) => ({
                  ...prev,
                  domainAliases: [
                    ...prev.domainAliases,
                    { id: `alias-${Date.now()}`, fromDomain, toDomain, note },
                  ],
                }))
              }
              onDeleteAlias={(id) =>
                setWorkspace((prev) => ({
                  ...prev,
                  domainAliases: prev.domainAliases.filter((a) => a.id !== id),
                }))
              }
              onUpdateSettings={(patch) =>
                setWorkspace((prev) => ({
                  ...prev,
                  settings: { ...prev.settings, ...patch },
                }))
              }
            />
          )}

          {activeTab === 'import-export' && (
            <ImportExportView
              rules={workspace.rules}
              categories={workspace.categories}
              tags={workspace.tags}
              domainAliases={workspace.domainAliases}
              settings={workspace.settings}
              onApplyImport={handleApplyImport}
            />
          )}

          {activeTab === 'testing' && (
            <TestingPackageView
              rules={workspace.rules}
              categories={workspace.categories}
              tags={workspace.tags}
              domainAliases={workspace.domainAliases}
              settings={workspace.settings}
              sortPlan={sortPlan}
              duplicateCount={duplicateGroups.length}
              onToggleAutoSort={handleToggleAutoSort}
              onSaveFromPopup={(input) => {
                const outcome = createBookmarkWithAutoSort(
                  { folders: workspace.folders, bookmarks: workspace.bookmarks },
                  {
                    ...input,
                    folderId: workspace.settings.defaultInboxFolderId,
                  },
                  workspace.rules,
                  { ...workspace.settings, autoSortOnCreate: true },
                );
                setWorkspace((prev) => ({
                  ...prev,
                  folders: outcome.nextState.folders,
                  bookmarks: outcome.nextState.bookmarks,
                  tags: Array.from(new Set([...prev.tags, ...outcome.created.tags])),
                  dailySortStats: outcome.autoSortedByRule
                    ? recordSortActivity(prev.dailySortStats, { auto: 1 })
                    : prev.dailySortStats,
                }));
                if (outcome.autoSortedByRule) {
                  setLastHistory(outcome.historyEntry);
                }
              }}
              onOpenSortPreview={() => setSortModalOpen(true)}
              onNavigateRules={() => setActiveTab('rules')}
              onNavigateDuplicates={() => setActiveTab('duplicates')}
            />
          )}
        </main>
      </div>

      <SortPreviewModal
        open={sortModalOpen}
        plan={sortPlan}
        onClose={() => setSortModalOpen(false)}
        onConfirmApply={handleConfirmSort}
      />

      <AddBookmarkModal
        open={addModalOpen}
        folders={workspace.folders}
        categories={workspace.categories}
        availableTags={workspace.tags}
        rules={workspace.rules}
        autoSortOnCreate={workspace.settings.autoSortOnCreate}
        defaultFolderId={workspace.settings.defaultInboxFolderId}
        onClose={() => setAddModalOpen(false)}
        onAdd={handleAddBookmark}
      />
    </div>
  );
}
