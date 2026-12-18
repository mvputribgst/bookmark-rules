import { useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  FolderSearch,
  Plus,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import type { FolderAnalysisResult } from '../engine/folderAnalyzer';
import { normalizeFolderPath } from '../engine/ruleEngine';
import {
  findAllMatchingRules,
  validateDraftRule,
  type ConflictGraphData,
  type RuleValidationIssue,
  type RuleValidationReport,
} from '../engine/ruleValidator';
import type { RuleMatchType, SortRule } from '../types/bookmark';
import { paginateItems } from '../utils/pagination';
import { FolderAnalyzerPanel } from './FolderAnalyzerPanel';
import { PaginationBar } from './PaginationBar';
import { RuleConflictGraph } from './RuleConflictGraph';

const RULES_PAGE_SIZE_OPTIONS = [5, 10, 25, 50] as const;

interface RulesViewProps {
  rules: SortRule[];
  categories: string[];
  tags: string[];
  validationReport: RuleValidationReport;
  conflictGraph: ConflictGraphData;
  folderAnalysis: FolderAnalysisResult;
  onAddRule: (rule: Omit<SortRule, 'id' | 'priority'>) => void;
  onAddMultipleRules: (rules: Array<Omit<SortRule, 'id' | 'priority'>>) => void;
  onToggleRule: (id: string) => void;
  onDeleteRule: (id: string) => void;
  onMovePriority: (id: string, direction: 'up' | 'down') => void;
  onMoveRuleAbove: (ruleId: string, targetRuleId: string) => void;
  onNormalizePriorities: () => void;
  onAddCategory: (category: string) => void;
  onAddTag: (tag: string) => void;
}

const SEVERITY_LABEL: Record<RuleValidationIssue['severity'], string> = {
  error: 'Error',
  conflict: 'Konflik',
  warning: 'Peringatan',
};

export function RulesView({
  rules,
  categories,
  tags,
  validationReport,
  conflictGraph,
  folderAnalysis,
  onAddRule,
  onAddMultipleRules,
  onToggleRule,
  onDeleteRule,
  onMovePriority,
  onMoveRuleAbove,
  onNormalizePriorities,
  onAddCategory,
  onAddTag,
}: RulesViewProps) {
  const [activeSubTab, setActiveSubTab] = useState<'rules' | 'analyzer'>('rules');
  const [name, setName] = useState('');
  const [domainPattern, setDomainPattern] = useState('');
  const [pathPattern, setPathPattern] = useState('');
  const [pathMatchType, setPathMatchType] = useState<RuleMatchType>('contains');
  const [titleKeyword, setTitleKeyword] = useState('');
  const [matchTagsInput, setMatchTagsInput] = useState('');
  const [matchCategory, setMatchCategory] = useState('');
  const [targetFolderPath, setTargetFolderPath] = useState('');
  const [assignTagsInput, setAssignTagsInput] = useState('');
  const [assignCategory, setAssignCategory] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [formNotice, setFormNotice] = useState<string | null>(null);

  // Taxonomy quick-add
  const [newCategory, setNewCategory] = useState('');
  const [newTag, setNewTag] = useState('');

  // Live URL tester
  const [testUrl, setTestUrl] = useState('https://github.com/bookmark-rules/core/pull/88');
  const [testTitle, setTestTitle] = useState('Pull Request Fitur Baru');
  const [testTag, setTestTag] = useState('');

  // Pagination for rules list
  const [rulesPage, setRulesPage] = useState(1);
  const [rulesPageSize, setRulesPageSize] = useState<number>(10);
  const rulesTopRef = useRef<HTMLElement | null>(null);

  const orderedRules = useMemo(
    () => [...rules].sort((a, b) => a.priority - b.priority),
    [rules],
  );

  const rulesPagination = useMemo(
    () => paginateItems(orderedRules, rulesPage, rulesPageSize),
    [orderedRules, rulesPage, rulesPageSize],
  );

  const handleMovePriorityWithPageFollow = (
    ruleId: string,
    globalIndex: number,
    direction: 'up' | 'down',
  ) => {
    const targetGlobalIndex = direction === 'up' ? globalIndex - 1 : globalIndex + 1;
    if (targetGlobalIndex < 0 || targetGlobalIndex >= orderedRules.length) return;
    onMovePriority(ruleId, direction);
    const targetPage = Math.floor(targetGlobalIndex / rulesPageSize) + 1;
    if (targetPage !== rulesPagination.currentPage) {
      setRulesPage(targetPage);
    }
  };

  // Live automatic validation for the rule currently being typed
  const parsedDraftMatchTags = useMemo(
    () =>
      matchTagsInput
        .split(',')
        .map((t) => t.trim().replace(/^#/, '').toLowerCase())
        .filter(Boolean),
    [matchTagsInput],
  );

  const hasTypedAnyCondition = Boolean(
    domainPattern.trim() ||
      pathPattern.trim() ||
      titleKeyword.trim() ||
      parsedDraftMatchTags.length > 0 ||
      matchCategory.trim(),
  );

  const liveDraftIssues = useMemo(() => {
    if (!hasTypedAnyCondition) return [];
    const draftRule: SortRule = {
      id: '__draft__',
      name: name.trim() || 'Aturan Baru',
      enabled: true,
      priority: orderedRules.length + 1,
      domainPattern: domainPattern.trim(),
      pathPattern: pathPattern.trim(),
      pathMatchType,
      titleKeyword: titleKeyword.trim(),
      matchTags: parsedDraftMatchTags,
      matchCategory: matchCategory.trim(),
      targetFolderPath: normalizeFolderPath(targetFolderPath) || 'Folder Baru',
      assignTags: [],
      assignCategory: assignCategory.trim(),
    };
    return validateDraftRule(draftRule, orderedRules).filter(
      (issue) => issue.code !== 'missing_name' && issue.code !== 'missing_target',
    );
  }, [
    hasTypedAnyCondition,
    name,
    orderedRules,
    domainPattern,
    pathPattern,
    pathMatchType,
    titleKeyword,
    parsedDraftMatchTags,
    matchCategory,
    targetFolderPath,
    assignCategory,
  ]);

  const liveTestMatches = useMemo(
    () =>
      findAllMatchingRules(
        {
          id: 'live-test',
          title: testTitle,
          url: testUrl,
          folderId: 'folder-inbox',
          tags: testTag ? [testTag.replace(/^#/, '').trim().toLowerCase()] : [],
          category: '',
          dateAdded: Date.now(),
        },
        orderedRules,
      ),
    [testTitle, testUrl, testTag, orderedRules],
  );

  const liveTestMatch = liveTestMatches[0] ?? null;
  const shadowedTestMatches = liveTestMatches.slice(1);

  const handleQuickFix = (issue: RuleValidationIssue) => {
    if (issue.suggestedAction === 'move_above_related' && issue.relatedRuleId) {
      onMoveRuleAbove(issue.ruleId, issue.relatedRuleId);
      setFormNotice(`Prioritas "${issue.ruleName}" dinaikkan untuk menyelesaikan konflik.`);
    } else if (issue.suggestedAction === 'disable_rule') {
      onToggleRule(issue.ruleId);
      setFormNotice(`Aturan "${issue.ruleName}" dinonaktifkan.`);
    } else if (issue.suggestedAction === 'fix_priority') {
      onNormalizePriorities();
      setFormNotice('Nomor prioritas aturan berhasil dirapikan secara berurutan.');
    }
  };

  const handleSubmitRule = (e: FormEvent) => {
    e.preventDefault();
    setFormNotice(null);

    if (!name.trim()) {
      setFormError('Nama aturan wajib diisi.');
      return;
    }
    const cleanTarget = normalizeFolderPath(targetFolderPath);
    if (!cleanTarget) {
      setFormError('Folder tujuan wajib diisi (contoh: Pengembangan / API).');
      return;
    }

    if (!hasTypedAnyCondition) {
      setFormError(
        'Isi minimal satu kondisi pencocokan (Domain, Path, Kata Kunci Judul, Tag, atau Kategori).',
      );
      return;
    }

    const blockingSyntaxError = liveDraftIssues.find((issue) => issue.severity === 'error');
    if (blockingSyntaxError) {
      setFormError(`${blockingSyntaxError.title}: ${blockingSyntaxError.message}`);
      return;
    }

    const assignTags = assignTagsInput
      .split(',')
      .map((t) => t.trim().replace(/^#/, '').toLowerCase())
      .filter(Boolean);

    const draftConflicts = liveDraftIssues.filter((i) => i.severity === 'conflict').length;

    onAddRule({
      name: name.trim(),
      enabled: true,
      domainPattern: domainPattern.trim(),
      pathPattern: pathPattern.trim(),
      pathMatchType,
      titleKeyword: titleKeyword.trim(),
      matchTags: parsedDraftMatchTags,
      matchCategory: matchCategory.trim(),
      targetFolderPath: cleanTarget,
      assignTags,
      assignCategory: assignCategory.trim(),
    });

    setName('');
    setDomainPattern('');
    setPathPattern('');
    setTitleKeyword('');
    setMatchTagsInput('');
    setMatchCategory('');
    setTargetFolderPath('');
    setAssignTagsInput('');
    setAssignCategory('');
    setFormError(null);
    setFormNotice(
      draftConflicts > 0
        ? `Aturan "${name.trim()}" disimpan dengan ${draftConflicts} konflik terdeteksi. Lihat panel Validasi Otomatis di atas untuk menyesuaikannya.`
        : `Aturan "${name.trim()}" lulus validasi dan ditambahkan ke daftar prioritas.`,
    );
  };

  const handleCreateCategory = (e: FormEvent) => {
    e.preventDefault();
    if (!newCategory.trim()) return;
    onAddCategory(newCategory.trim());
    setNewCategory('');
  };

  const handleCreateTag = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = newTag.trim().replace(/^#/, '').toLowerCase();
    if (!cleaned) return;
    onAddTag(cleaned);
    setNewTag('');
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation bar: Rules & Conflicts vs Natural Folder Analyzer */}
      <div
        role="tablist"
        aria-label="Submenu pengaturan aturan"
        className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'rules'}
          onClick={() => setActiveSubTab('rules')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-md transition-colors ${
            activeSubTab === 'rules'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <SlidersHorizontal className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Aturan &amp; Konflik</span>
          {validationReport.conflictCount > 0 && (
            <span
              className={`font-mono text-xs tabular-nums ${
                activeSubTab === 'rules' ? 'text-amber-300' : 'text-amber-700 font-semibold'
              }`}
            >
              ({validationReport.conflictCount})
            </span>
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'analyzer'}
          onClick={() => setActiveSubTab('analyzer')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-md transition-colors ${
            activeSubTab === 'analyzer'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <FolderSearch className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Analisis Folder Alami</span>
          {folderAnalysis.proposals.length > 0 && (
            <span
              className={`font-mono text-xs tabular-nums ${
                activeSubTab === 'analyzer' ? 'text-blue-200' : 'text-blue-700 font-semibold'
              }`}
            >
              ({folderAnalysis.proposals.length} Usulan)
            </span>
          )}
        </button>
      </div>

      {activeSubTab === 'analyzer' ? (
        <FolderAnalyzerPanel
          analysis={folderAnalysis}
          onPromoteProposal={onAddRule}
          onPromoteAllClean={onAddMultipleRules}
        />
      ) : (
        <>
          {/* Automatic Rule Validation & Conflict Detection Summary */}
          <section
            aria-label="Validasi otomatis dan deteksi konflik aturan"
            className={`rounded-lg border overflow-hidden ${
              validationReport.isHealthy
                ? 'bg-white border-slate-200'
            : validationReport.errorCount > 0
              ? 'bg-white border-red-200'
              : 'bg-white border-amber-200'
        }`}
      >
        <div className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            {validationReport.isHealthy ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
            ) : validationReport.errorCount > 0 ? (
              <ShieldAlert className="h-5 w-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900">
                {validationReport.isHealthy
                  ? 'Validasi Otomatis: Semua Aturan Valid & Bebas Konflik'
                  : 'Validasi Otomatis: Ditemukan Masalah atau Konflik Aturan'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                {validationReport.isHealthy
                  ? `Memeriksa ${rules.length} aturan secara real-time — pola domain, path, dan urutan prioritas sudah bersih.`
                  : 'Aturan diperiksa otomatis setiap kali Anda mengubah, menambah, atau mengatur prioritas.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4 text-xs font-mono tabular-nums shrink-0">
            <span className={validationReport.errorCount > 0 ? 'text-red-700 font-semibold' : 'text-slate-500'}>
              {validationReport.errorCount} Error
            </span>
            <span className={validationReport.conflictCount > 0 ? 'text-amber-700 font-semibold' : 'text-slate-500'}>
              {validationReport.conflictCount} Konflik
            </span>
            <span className={validationReport.warningCount > 0 ? 'text-slate-800 font-semibold' : 'text-slate-500'}>
              {validationReport.warningCount} Peringatan
            </span>
          </div>
        </div>

        {!validationReport.isHealthy && (
          <div className="border-t border-slate-200 divide-y divide-slate-200 bg-slate-50/60">
            {validationReport.issues.map((issue) => (
              <div
                key={issue.id}
                className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`font-semibold uppercase tracking-wide ${
                        issue.severity === 'error'
                          ? 'text-red-700'
                          : issue.severity === 'conflict'
                            ? 'text-amber-700'
                            : 'text-slate-700'
                      }`}
                    >
                      {SEVERITY_LABEL[issue.severity]}
                    </span>
                    <span className="text-slate-300" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-semibold text-slate-900">{issue.ruleName}</span>
                    <span className="text-slate-400">—</span>
                    <span className="font-medium text-slate-800">{issue.title}</span>
                  </div>
                  <p className="text-xs text-slate-600">{issue.message}</p>
                  <p className="text-xs text-slate-500">Saran: {issue.suggestion}</p>
                </div>

                {issue.suggestedAction && (
                  <div className="shrink-0">
                    <button
                      type="button"
                      onClick={() => handleQuickFix(issue)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-100 whitespace-nowrap"
                    >
                      {issue.suggestedAction === 'move_above_related'
                        ? 'Naikkan di Atas Aturan Konflik'
                        : issue.suggestedAction === 'fix_priority'
                          ? 'Rapikan Prioritas'
                          : 'Nonaktifkan Aturan'}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Focused Rule Conflict Graph & Pair List */}
      <RuleConflictGraph graph={conflictGraph} onQuickFix={handleQuickFix} />

      {/* Natural Folder Discovery Callout when proposals are available */}
      {folderAnalysis.proposals.length > 0 && (
        <div className="bg-white border border-blue-200 rounded-lg px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <FolderSearch className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-xs text-slate-700">
              Terdeteksi{' '}
              <span className="font-semibold text-slate-900">
                {folderAnalysis.proposals.length} pola folder bookmark alami
              </span>{' '}
              yang belum memiliki aturan resmi (seperti{' '}
              {folderAnalysis.proposals
                .slice(0, 2)
                .map((p) => `"${p.targetFolderPath}"`)
                .join(' dan ')}
              ).
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveSubTab('analyzer')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md whitespace-nowrap shrink-0 self-start sm:self-center"
          >
            <span>Tinjau Usulan Aturan</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Rules Priority Table */}
      <section
        ref={rulesTopRef}
        className="bg-white border border-slate-200 rounded-lg overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Daftar Aturan Sortir</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Dievaluasi berurutan dari prioritas #1. Aturan pertama yang cocok menentukan folder
              tujuan.
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums text-slate-600">
            {rules.filter((r) => r.enabled).length} aktif / {rules.length} total
          </span>
        </div>

        {orderedRules.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-500">
            Belum ada aturan sortir. Buat aturan pertama Anda di formulir bawah.
          </div>
        ) : (
          <>
            <div className="divide-y divide-slate-200">
              {rulesPagination.items.map((rule, localIndex) => {
                const globalIndex =
                  (rulesPagination.currentPage - 1) * rulesPagination.pageSize + localIndex;
                const conditions: string[] = [];
                if (rule.domainPattern) conditions.push(`Domain: ${rule.domainPattern}`);
                if (rule.pathPattern)
                  conditions.push(`Path (${rule.pathMatchType}): ${rule.pathPattern}`);
                if (rule.titleKeyword) conditions.push(`Judul: ${rule.titleKeyword}`);
                if (rule.matchTags.length > 0)
                  conditions.push(`Tag: ${rule.matchTags.map((t) => `#${t}`).join(', ')}`);
                if (rule.matchCategory) conditions.push(`Kategori: ${rule.matchCategory}`);

                const ruleIssues = validationReport.issuesByRuleId[rule.id] ?? [];
                const hasError = ruleIssues.some((i) => i.severity === 'error');
                const hasConflict = ruleIssues.some((i) => i.severity === 'conflict');

                return (
                  <div
                    key={rule.id}
                    className={`px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                      hasError
                        ? 'border-l-2 border-l-red-500 bg-red-50/20'
                        : hasConflict
                          ? 'border-l-2 border-l-amber-500 bg-amber-50/20'
                          : rule.enabled
                            ? 'bg-white'
                            : 'bg-slate-50/70 opacity-75'
                    }`}
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      <span className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-400 w-7 shrink-0">
                        #{globalIndex + 1}
                      </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h3 className="text-sm font-semibold text-slate-900 truncate">
                          {rule.name}
                        </h3>
                        {!rule.enabled && (
                          <span className="text-xs text-slate-500 font-medium">Nonaktif</span>
                        )}
                        {hasError && (
                          <span className="text-xs font-semibold text-red-700">
                            · Perlu Perbaikan
                          </span>
                        )}
                        {!hasError && hasConflict && (
                          <span className="text-xs font-semibold text-amber-700">
                            · Konflik Terdeteksi
                          </span>
                        )}
                      </div>
                      <p className="mt-1 font-mono text-xs text-slate-600 break-words">
                        {conditions.join(' · ') || 'Tanpa kondisi pencocokan'}
                      </p>
                      <p className="mt-1 text-xs text-slate-600">
                        Folder tujuan:{' '}
                        <span className="font-medium text-slate-900">{rule.targetFolderPath}</span>
                        {rule.assignTags.length > 0 && (
                          <span> · Auto-tag: {rule.assignTags.map((t) => `#${t}`).join(', ')}</span>
                        )}
                        {rule.assignCategory && <span> · Kategori: {rule.assignCategory}</span>}
                      </p>

                      {ruleIssues.length > 0 && (
                        <div className="mt-2 space-y-1">
                          {ruleIssues.map((issue) => (
                            <p
                              key={issue.id}
                              className={`text-xs ${
                                issue.severity === 'error'
                                  ? 'text-red-700'
                                  : issue.severity === 'conflict'
                                    ? 'text-amber-800'
                                    : 'text-slate-600'
                              }`}
                            >
                              <span className="font-semibold">{issue.title}:</span> {issue.message}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 mr-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={() => onToggleRule(rule.id)}
                        aria-label={`Aktifkan aturan ${rule.name}`}
                        className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span>Aktif</span>
                    </label>
                      <button
                        type="button"
                        disabled={globalIndex === 0}
                        onClick={() => handleMovePriorityWithPageFollow(rule.id, globalIndex, 'up')}
                        aria-label={`Naikkan prioritas ${rule.name}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-35"
                      >
                        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={globalIndex === orderedRules.length - 1}
                        onClick={() =>
                          handleMovePriorityWithPageFollow(rule.id, globalIndex, 'down')
                        }
                        aria-label={`Turunkan prioritas ${rule.name}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-35"
                      >
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteRule(rule.id)}
                        aria-label={`Hapus aturan ${rule.name}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <PaginationBar
              pagination={rulesPagination}
              itemLabel="aturan"
              ariaLabel="Paginasi daftar aturan sortir"
              onPageChange={(nextPage) => {
                setRulesPage(nextPage);
                rulesTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
              }}
              pageSizeOptions={RULES_PAGE_SIZE_OPTIONS}
              onPageSizeChange={(nextSize) => {
                setRulesPageSize(nextSize);
                setRulesPage(1);
              }}
            />
          </>
        )}
      </section>

      {/* Create Rule Form + Live URL Tester */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="text-base font-semibold text-slate-900">Buat Aturan Baru</h2>
          <p className="mt-1 text-xs text-slate-500">
            Pola domain, path, dan potensi konflik dengan aturan yang ada divalidasi otomatis saat
            Anda mengetik.
          </p>

          <form onSubmit={handleSubmitRule} className="mt-4 space-y-4">
            {formError && (
              <div
                role="alert"
                className="px-3.5 py-2.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-md"
              >
                {formError}
              </div>
            )}
            {formNotice && (
              <div
                role="status"
                className="px-3.5 py-2.5 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md"
              >
                {formNotice}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="rule-name" className="block text-xs font-medium text-slate-700">
                  Nama Aturan
                </label>
                <input
                  id="rule-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Dokumentasi Go & Rust"
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label htmlFor="rule-target" className="block text-xs font-medium text-slate-700">
                  Folder Tujuan (gunakan / untuk subfolder)
                </label>
                <input
                  id="rule-target"
                  type="text"
                  value={targetFolderPath}
                  onChange={(e) => setTargetFolderPath(e.target.value)}
                  placeholder="Pengembangan / Backend"
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-1">
                <label htmlFor="rule-domain" className="block text-xs font-medium text-slate-700">
                  Domain (pisah koma)
                </label>
                <input
                  id="rule-domain"
                  type="text"
                  value={domainPattern}
                  onChange={(e) => setDomainPattern(e.target.value)}
                  placeholder="github.com, *.rust-lang.org"
                  className="mt-1 w-full px-3 py-2 font-mono text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="sm:col-span-1">
                <label htmlFor="rule-path" className="block text-xs font-medium text-slate-700">
                  Pola Path
                </label>
                <input
                  id="rule-path"
                  type="text"
                  value={pathPattern}
                  onChange={(e) => setPathPattern(e.target.value)}
                  placeholder="/docs/ atau /*/issues"
                  className="mt-1 w-full px-3 py-2 font-mono text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="sm:col-span-1">
                <label htmlFor="rule-path-mode" className="block text-xs font-medium text-slate-700">
                  Mode Pencocokan Path
                </label>
                <select
                  id="rule-path-mode"
                  value={pathMatchType}
                  onChange={(e) => setPathMatchType(e.target.value as RuleMatchType)}
                  className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="contains">Mengandung (contains)</option>
                  <option value="prefix">Diawali (prefix)</option>
                  <option value="glob">Wildcard (glob *)</option>
                  <option value="exact">Persis (exact)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="rule-title-kw" className="block text-xs font-medium text-slate-700">
                  Kata Kunci Judul
                </label>
                <input
                  id="rule-title-kw"
                  type="text"
                  value={titleKeyword}
                  onChange={(e) => setTitleKeyword(e.target.value)}
                  placeholder="tutorial, panduan"
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label htmlFor="rule-match-tags" className="block text-xs font-medium text-slate-700">
                  Cocokkan Tag
                </label>
                <input
                  id="rule-match-tags"
                  type="text"
                  value={matchTagsInput}
                  onChange={(e) => setMatchTagsInput(e.target.value)}
                  placeholder="riset, keamanan"
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label
                  htmlFor="rule-match-category"
                  className="block text-xs font-medium text-slate-700"
                >
                  Cocokkan Kategori
                </label>
                <select
                  id="rule-match-category"
                  value={matchCategory}
                  onChange={(e) => setMatchCategory(e.target.value)}
                  className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">Apa saja</option>
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Live Pre-Save Validation & Conflict Preview */}
            {liveDraftIssues.length > 0 && (
              <div
                role="status"
                aria-label="Hasil pratinjau validasi aturan"
                className={`p-3.5 rounded-md border space-y-2 text-xs ${
                  liveDraftIssues.some((i) => i.severity === 'error')
                    ? 'bg-red-50 border-red-200 text-red-800'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                <p className="font-semibold">
                  Pratinjau Validasi Otomatis ({liveDraftIssues.length} temuan sebelum disimpan):
                </p>
                <ul className="space-y-1.5">
                  {liveDraftIssues.map((issue) => (
                    <li key={issue.id}>
                      <span className="font-semibold">
                        [{SEVERITY_LABEL[issue.severity]}] {issue.title}:
                      </span>{' '}
                      {issue.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
              <div>
                <label htmlFor="rule-assign-tags" className="block text-xs font-medium text-slate-700">
                  Auto-Tambahkan Tag (Opsional)
                </label>
                <input
                  id="rule-assign-tags"
                  type="text"
                  value={assignTagsInput}
                  onChange={(e) => setAssignTagsInput(e.target.value)}
                  placeholder="dokumentasi, arsip"
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label htmlFor="rule-assign-cat" className="block text-xs font-medium text-slate-700">
                  Auto-Tetapkan Kategori (Opsional)
                </label>
                <select
                  id="rule-assign-cat"
                  value={assignCategory}
                  onChange={(e) => setAssignCategory(e.target.value)}
                  className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">Biarkan seperti semula</option>
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 whitespace-nowrap"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Simpan Aturan
              </button>
            </div>
          </form>
        </section>

        {/* Right Column: Live URL Rule Tester + Taxonomy Manager */}
        <div className="xl:col-span-5 space-y-6">
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3.5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Uji Pola URL Langsung</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Periksa aturan mana yang menang serta apakah ada aturan lain yang juga cocok
                (tumpang tindih).
              </p>
            </div>

            <div>
              <label htmlFor="tester-url" className="block text-xs font-medium text-slate-700">
                URL Uji
              </label>
              <input
                id="tester-url"
                type="text"
                value={testUrl}
                onChange={(e) => setTestUrl(e.target.value)}
                className="mt-1 w-full px-3 py-2 font-mono text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="tester-title" className="block text-xs font-medium text-slate-700">
                  Judul Uji
                </label>
                <input
                  id="tester-title"
                  type="text"
                  value={testTitle}
                  onChange={(e) => setTestTitle(e.target.value)}
                  className="mt-1 w-full px-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label htmlFor="tester-tag" className="block text-xs font-medium text-slate-700">
                  Tag Uji
                </label>
                <input
                  id="tester-tag"
                  type="text"
                  value={testTag}
                  onChange={(e) => setTestTag(e.target.value)}
                  placeholder="riset"
                  className="mt-1 w-full px-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="p-3.5 rounded-md bg-slate-50 border border-slate-200 text-xs space-y-2">
              {liveTestMatch ? (
                <>
                  <div className="space-y-1">
                    <p className="font-semibold text-emerald-700">
                      Aturan terpilih: {liveTestMatch.name}
                    </p>
                    <p className="text-slate-700">
                      Folder tujuan:{' '}
                      <span className="font-medium text-slate-900">
                        {liveTestMatch.targetFolderPath}
                      </span>
                    </p>
                  </div>
                  {shadowedTestMatches.length > 0 && (
                    <div className="pt-2 border-t border-slate-200 text-amber-800 space-y-1">
                      <p className="font-semibold">
                        Juga cocok dengan {shadowedTestMatches.length} aturan lain (dilewati):
                      </p>
                      {shadowedTestMatches.map((m) => (
                        <p key={m.id}>
                          · {m.name} → {m.targetFolderPath}
                        </p>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <p className="text-slate-600">
                  Belum ada aturan aktif yang cocok. Bookmark ini akan tetap di Inbox.
                </p>
              )}
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Kategori &amp; Tag Kustom</h2>

            <div>
              <p className="text-xs font-medium text-slate-700">Daftar Kategori</p>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                {categories.join(' · ')}
              </p>
              <form onSubmit={handleCreateCategory} className="mt-2 flex gap-2">
                <label htmlFor="new-category-input" className="sr-only">
                  Tambah kategori baru
                </label>
                <input
                  id="new-category-input"
                  type="text"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  placeholder="Nama kategori baru"
                  className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
                >
                  Tambah
                </button>
              </form>
            </div>

            <div className="pt-3 border-t border-slate-200">
              <p className="text-xs font-medium text-slate-700">Daftar Tag</p>
              <p className="mt-1 font-mono text-xs text-slate-600 leading-relaxed">
                {tags.map((t) => `#${t}`).join(' · ')}
              </p>
              <form onSubmit={handleCreateTag} className="mt-2 flex gap-2">
                <label htmlFor="new-tag-input" className="sr-only">
                  Tambah tag baru
                </label>
                <input
                  id="new-tag-input"
                  type="text"
                  value={newTag}
                  onChange={(e) => setNewTag(e.target.value)}
                  placeholder="nama-tag"
                  className="flex-1 px-3 py-1.5 font-mono text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
                >
                  Tambah
                </button>
              </form>
            </div>
          </section>
        </div>
      </div>
        </>
      )}
    </div>
  );
}
