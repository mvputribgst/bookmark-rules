import { useMemo, useRef, useState, type FormEvent } from 'react';
import { CheckCircle2, Download, FileDown, Play, ShieldCheck, XCircle } from 'lucide-react';
import {
  EXTENSION_TEST_DEFINITIONS,
  runExtensionTestSuite,
} from '../engine/extensionTests';
import { extractHashtagsFromTitle, findMatchingRule } from '../engine/ruleEngine';
import {
  auditExtensionManifest,
  buildExtensionPackageFiles,
  CHROME_BRAVE_MANIFEST,
  EXTENSION_ZIP_ROOT_FOLDER,
} from '../extension/manifestTemplate';
import { MINIMAL_EXTENSION_DEFAULTS } from '../extension/minimalDefaults';
import type {
  DomainAlias,
  ExtensionSettings,
  SortPlan,
  SortRule,
  TestCaseResult,
} from '../types/bookmark';
import { paginateItems } from '../utils/pagination';
import { buildZipArchive } from '../utils/zipBuilder';
import { ExtensionQaSandbox } from './ExtensionQaSandbox';
import { Mv3BundleInspector } from './Mv3BundleInspector';
import { PaginationBar } from './PaginationBar';

const TEST_RESULTS_PAGE_SIZE_OPTIONS = [10, 20, 50] as const;

interface TestingPackageViewProps {
  rules: SortRule[];
  categories: string[];
  tags: string[];
  domainAliases: DomainAlias[];
  settings: ExtensionSettings;
  sortPlan: SortPlan;
  duplicateCount: number;
  onToggleAutoSort: (enabled: boolean) => void;
  onSaveFromPopup: (input: {
    title: string;
    url: string;
    tags: string[];
    category: string;
  }) => void;
  onOpenSortPreview: () => void;
  onNavigateRules: () => void;
  onNavigateDuplicates: () => void;
}

type QaSubTab = 'runner' | 'sandbox' | 'inspector' | 'package';

export function TestingPackageView({
  rules,
  categories,
  tags,
  domainAliases,
  settings,
  sortPlan,
  duplicateCount,
  onToggleAutoSort,
  onSaveFromPopup,
  onOpenSortPreview,
  onNavigateRules,
  onNavigateDuplicates,
}: TestingPackageViewProps) {
  const [subTab, setSubTab] = useState<QaSubTab>('runner');
  const [suiteFilter, setSuiteFilter] = useState<string>('all');
  const [results, setResults] = useState<TestCaseResult[]>([]);
  const [resultsPage, setResultsPage] = useState(1);
  const [resultsPageSize, setResultsPageSize] = useState<number>(10);
  const resultsTopRef = useRef<HTMLElement | null>(null);
  const [running, setRunning] = useState(false);
  const [downloadStatus, setDownloadStatus] = useState<string | null>(null);
  const [useMinimalDefaults, setUseMinimalDefaults] = useState(true);

  // Interactive 360px popup simulator state ("Simpan Tab Ini + Tag")
  const [simTitle, setSimTitle] = useState('Panduan Zero-Trust Ekstensi Chrome');
  const [simUrl, setSimUrl] = useState('https://security.example.dev/articles/zero-trust-mv3');
  const [simTagsInput, setSimTagsInput] = useState('keamanan');
  const [simCategory, setSimCategory] = useState('');
  const [simFeedback, setSimFeedback] = useState<string | null>(null);

  const simParsedTags = useMemo(() => {
    const typed = simTagsInput
      .split(',')
      .map((t) => t.trim().replace(/^#/, '').toLowerCase())
      .filter(Boolean);
    const fromTitle = extractHashtagsFromTitle(simTitle).extractedTags;
    return Array.from(new Set([...typed, ...fromTitle]));
  }, [simTagsInput, simTitle]);

  const simMatchedRule = useMemo(() => {
    const clean = extractHashtagsFromTitle(simTitle).cleanTitle || simTitle;
    return findMatchingRule(
      {
        id: 'sim-active-tab',
        title: clean,
        url: simUrl,
        folderId: settings.defaultInboxFolderId,
        tags: simParsedTags,
        category: simCategory,
        dateAdded: Date.now(),
      },
      rules,
    );
  }, [simTitle, simUrl, simParsedTags, simCategory, rules, settings.defaultInboxFolderId]);

  const handleToggleSimTag = (tag: string) => {
    const typed = simTagsInput
      .split(',')
      .map((t) => t.trim().replace(/^#/, '').toLowerCase())
      .filter(Boolean);
    const set = new Set(typed);
    if (set.has(tag)) set.delete(tag);
    else set.add(tag);
    setSimTagsInput(Array.from(set).join(', '));
  };

  const handleSimSaveSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!simUrl.trim() || !/^https?:\/\//i.test(simUrl.trim())) {
      setSimFeedback('Masukkan URL http:// atau https:// yang valid.');
      return;
    }
    onSaveFromPopup({
      title: simTitle.trim() || simUrl.trim(),
      url: simUrl.trim(),
      tags: simParsedTags,
      category: simCategory,
    });
    setSimFeedback(
      simMatchedRule
        ? `Tersimpan & diarahkan ke "${simMatchedRule.targetFolderPath}" (Aturan: ${simMatchedRule.name}).`
        : 'Tersimpan ke Inbox Bookmark bersama tag lokal Anda.',
    );
  };

  const manifestChecks = useMemo(() => auditExtensionManifest(), []);

  const suiteNames = useMemo(
    () => Array.from(new Set(EXTENSION_TEST_DEFINITIONS.map((d) => d.suite))),
    [],
  );

  const packageFiles = useMemo(
    () =>
      buildExtensionPackageFiles(
        useMinimalDefaults
          ? MINIMAL_EXTENSION_DEFAULTS
          : {
              rules,
              categories,
              tags,
              domainAliases,
              settings,
            },
      ),
    [useMinimalDefaults, rules, categories, tags, domainAliases, settings],
  );

  const resultsPagination = useMemo(
    () => paginateItems(results, resultsPage, resultsPageSize),
    [results, resultsPage, resultsPageSize],
  );

  const handleRunTests = async () => {
    setRunning(true);
    const outcome = await runExtensionTestSuite(suiteFilter);
    setResults(outcome);
    setResultsPage(1);
    setRunning(false);
  };

  const handleExportTestReport = () => {
    if (results.length === 0) return;
    const payload = {
      app: 'Bookmark Rules (Chrome & Brave MV3)',
      generatedAt: new Date().toISOString(),
      suiteFilter,
      summary: {
        total: results.length,
        passed: results.filter((r) => r.passed).length,
        failed: results.filter((r) => !r.passed).length,
        durationMs: Number(results.reduce((s, r) => s + r.durationMs, 0).toFixed(2)),
      },
      results,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bookmark-rules-laporan-uji-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadExtensionZip = () => {
    const zipBytes = buildZipArchive(packageFiles, {
      rootFolder: EXTENSION_ZIP_ROOT_FOLDER,
    });
    const buffer = zipBytes.buffer.slice(
      zipBytes.byteOffset,
      zipBytes.byteOffset + zipBytes.byteLength,
    ) as ArrayBuffer;
    const blob = new Blob([buffer], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'bookmark-rules-chrome-brave-mv3.zip';
    a.click();
    URL.revokeObjectURL(url);
    setDownloadStatus(
      `Berhasil membuat paket ZIP (${packageFiles.length} berkas tersusun dalam folder "${EXTENSION_ZIP_ROOT_FOLDER}/", ${(zipBytes.length / 1024).toFixed(1)} KB).`,
    );
  };

  const passedCount = results.filter((r) => r.passed).length;
  const failedCount = results.length - passedCount;
  const totalDuration = results.reduce((sum, r) => sum + r.durationMs, 0);

  return (
    <div className="space-y-6">
      {/* Sub-navigation bar for QA tools */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Alat pengujian dan paket ekstensi"
          className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'runner'}
            onClick={() => setSubTab('runner')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'runner'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Pengujian Otomatis ({EXTENSION_TEST_DEFINITIONS.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'sandbox'}
            onClick={() => setSubTab('sandbox')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'sandbox'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Simulator Chrome/Brave
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'inspector'}
            onClick={() => setSubTab('inspector')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'inspector'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Inspektor Bundel MV3
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'package'}
            onClick={() => setSubTab('package')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'package'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Paket &amp; Popup
          </button>
        </div>

        <button
          type="button"
          onClick={handleDownloadExtensionZip}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0 self-start sm:self-center"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          Unduh Ekstensi (.zip)
        </button>
      </div>

      {downloadStatus && (
        <p
          role="status"
          className="px-4 py-2.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md"
        >
          {downloadStatus}
        </p>
      )}

      {/* TAB 1: Automated Test Runner */}
      {subTab === 'runner' && (
        <section
          ref={resultsTopRef}
          className="bg-white border border-slate-200 rounded-lg overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-semibold text-slate-900">
                Rangkaian Pengujian Stabilitas Ekstensi ({EXTENSION_TEST_DEFINITIONS.length}{' '}
                Skenario · {suiteNames.length} Grup)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Menguji normalisasi URL, prioritas aturan, duplikat lintas domain, simulasi{' '}
                <span className="font-mono">chrome.bookmarks.onCreated</span> paralel, ketahanan{' '}
                <span className="font-mono">chrome://</span> &amp;{' '}
                <span className="font-mono">brave://</span>, linter CSP MV3, keamanan JSON, serta
                stres 1.500 bookmark.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <label htmlFor="suite-filter-select" className="sr-only">
                Filter grup pengujian
              </label>
              <select
                id="suite-filter-select"
                value={suiteFilter}
                onChange={(e) => {
                  setSuiteFilter(e.target.value);
                  setResultsPage(1);
                }}
                className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-md text-slate-700"
              >
                <option value="all">Semua Grup ({EXTENSION_TEST_DEFINITIONS.length})</option>
                {suiteNames.map((suite) => (
                  <option key={suite} value={suite}>
                    {suite}
                  </option>
                ))}
              </select>

              {results.length > 0 && (
                <button
                  type="button"
                  onClick={handleExportTestReport}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                >
                  <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
                  Laporan JSON
                </button>
              )}

              <button
                type="button"
                disabled={running}
                onClick={handleRunTests}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                {running ? 'Menjalankan...' : 'Jalankan Pengujian'}
              </button>
            </div>
          </div>

          {results.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-2">
              <p className="text-sm font-medium text-slate-900">
                Siap memverifikasi {EXTENSION_TEST_DEFINITIONS.length} skenario pengujian Chrome
                &amp; Brave.
              </p>
              <p className="text-xs text-slate-500">
                Klik <strong>Jalankan Pengujian</strong> di atas, atau jalankan lewat terminal CLI
                dengan <span className="font-mono text-slate-700">npm test</span>.
              </p>
            </div>
          ) : (
            <>
              <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-4 text-xs">
                <span className="font-semibold text-emerald-700 font-mono tabular-nums">
                  Lulus: {passedCount}/{results.length}
                </span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span
                  className={`font-mono tabular-nums ${
                    failedCount > 0 ? 'text-red-600 font-semibold' : 'text-slate-600'
                  }`}
                >
                  Gagal: {failedCount}
                </span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="font-mono tabular-nums text-slate-600">
                  Total waktu: {totalDuration.toFixed(1)} ms
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                      <th className="py-2.5 px-4 whitespace-nowrap">Grup Uji</th>
                      <th className="py-2.5 px-4">Skenario Pengujian</th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">Durasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {resultsPagination.items.map((res) => (
                      <tr key={res.id} className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          {res.passed ? (
                            <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Lulus
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-medium text-red-600">
                              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                              Gagal
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">{res.suite}</td>
                        <td className="py-2.5 px-4 text-slate-900">
                          <p>{res.name}</p>
                          {!res.passed && <p className="mt-0.5 text-red-600">{res.detail}</p>}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {res.durationMs.toFixed(2)} ms
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                pagination={resultsPagination}
                itemLabel="skenario"
                ariaLabel="Paginasi hasil pengujian otomatis"
                onPageChange={(nextPage) => {
                  setResultsPage(nextPage);
                  resultsTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }}
                pageSizeOptions={TEST_RESULTS_PAGE_SIZE_OPTIONS}
                onPageSizeChange={(nextSize) => {
                  setResultsPageSize(nextSize);
                  setResultsPage(1);
                }}
              />
            </>
          )}
        </section>
      )}

      {/* TAB 2: Interactive Chrome/Brave Event & Stress Sandbox */}
      {subTab === 'sandbox' && (
        <ExtensionQaSandbox rules={rules} domainAliases={domainAliases} />
      )}

      {/* TAB 3: Static MV3 Bundle Linter & File Inspector */}
      {subTab === 'inspector' && <Mv3BundleInspector packageFiles={packageFiles} />}

      {/* TAB 4: Package Download + Privacy Audit + Live Popup Simulator */}
      {subTab === 'package' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <section className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-semibold text-slate-900">
                  Paket Ekstensi Chrome &amp; Brave (Manifest V3)
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Unduh arsip ekstensi siap pasang lengkap dengan aturan sortir aktif, antrean
                  folder anti-duplikat, dan skrip pengujian mandiri.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadExtensionZip}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 whitespace-nowrap shrink-0 self-start"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Unduh Ekstensi (.zip)
              </button>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-md bg-slate-50 border border-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={useMinimalDefaults}
                onChange={(e) => setUseMinimalDefaults(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span className="text-xs text-slate-700 leading-relaxed">
                <strong className="font-semibold text-slate-900">
                  Gunakan bawaan minimal (Direkomendasikan)
                </strong>{' '}
                — Hanya menyertakan 1 contoh aturan dalam kondisi nonaktif agar ekstensi tidak
                membuat folder atau memindahkan bookmark tanpa persetujuan Anda. Hapus centang bila
                ingin menyertakan {rules.length} aturan aktif dari simulator ini.
              </span>
            </label>

            <div className="pt-3 border-t border-slate-200">
              <h3 className="text-xs font-semibold text-slate-800">
                Cara Memasang &amp; Menguji di Google Chrome / Brave Browser
              </h3>
              <ol className="mt-2 list-decimal pl-5 space-y-1 text-xs text-slate-600">
                <li>
                  Ekstrak berkas{' '}
                  <span className="font-mono text-slate-800">
                    bookmark-rules-chrome-brave-mv3.zip
                  </span>{' '}
                  — seluruh berkas otomatis tersusun dalam satu folder{' '}
                  <span className="font-mono text-slate-800">{EXTENSION_ZIP_ROOT_FOLDER}/</span>.
                </li>
                <li>
                  (Opsional) Jalankan{' '}
                  <span className="font-mono text-slate-800">
                    node tests/extension-self-test.mjs
                  </span>{' '}
                  di dalam folder tersebut untuk memverifikasi integritas lokal sebelum pemasangan.
                </li>
                <li>
                  Buka <span className="font-mono text-slate-800">chrome://extensions</span>{' '}
                  (Chrome) atau{' '}
                  <span className="font-mono text-slate-800">brave://extensions</span> (Brave).
                </li>
                <li>
                  Aktifkan <strong>Developer mode</strong> lalu klik <strong>Load unpacked</strong>{' '}
                  dan pilih folder{' '}
                  <span className="font-mono text-slate-800">{EXTENSION_ZIP_ROOT_FOLDER}</span>.
                </li>
                <li>
                  Klik ikon <strong>Bookmark Rules</strong> di toolbar lalu klik{' '}
                  <strong>Buka Pengaturan Aturan, Tag &amp; Impor/Ekspor</strong> untuk mengelola
                  aturan langsung di browser Anda.
                </li>
              </ol>
            </div>

            <div className="pt-4 border-t border-slate-200 space-y-2.5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                <h3 className="text-xs font-semibold text-slate-900">
                  Audit Privasi &amp; Izin Manifest V3
                </h3>
              </div>
              <ul className="divide-y divide-slate-200 border border-slate-200 rounded-md">
                {manifestChecks.map((chk) => (
                  <li key={chk.id} className="px-3.5 py-2.5 flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium text-slate-900">{chk.label}</p>
                      <p className="text-xs text-slate-500">{chk.detail}</p>
                    </div>
                    <span
                      className={`text-xs font-medium whitespace-nowrap ${
                        chk.passed ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {chk.passed ? 'Lulus' : 'Gagal'}
                    </span>
                  </li>
                ))}
              </ul>
              <details className="text-xs text-slate-600">
                <summary className="cursor-pointer font-medium text-slate-700 hover:text-slate-900">
                  Lihat isi manifest.json
                </summary>
                <pre className="mt-2 p-3 bg-slate-50 border border-slate-200 rounded-md font-mono text-[11px] overflow-x-auto text-slate-700">
                  {JSON.stringify(CHROME_BRAVE_MANIFEST, null, 2)}
                </pre>
              </details>
            </div>
          </section>

          <section className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Simulasi Popup Toolbar Chrome &amp; Brave
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Pratinjau langsung popup 360px ekstensi yang terhubung ke state bookmark dan aturan
                aktif Anda.
              </p>
            </div>

            <div className="mx-auto w-full max-w-[380px] border border-slate-300 rounded-lg bg-slate-50 shadow-sm overflow-hidden">
              <div className="px-4 py-3 bg-white border-b border-slate-200 flex items-baseline justify-between">
                <span className="font-display text-sm font-bold text-slate-900">
                  Bookmark Rules
                </span>
                <span className="text-[11px] text-slate-500">Lokal · Tanpa Pelacakan</span>
              </div>

              <div className="p-4 space-y-3">
                {/* Interactive Save Active Tab Card */}
                <form
                  onSubmit={handleSimSaveSubmit}
                  className="bg-white border border-slate-200 rounded-md p-3 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900">Simpan Tab Ini</span>
                    <span className="font-mono text-[10px] text-blue-700 font-medium">
                      Alt+Shift+D
                    </span>
                  </div>

                  <div>
                    <label htmlFor="sim-tab-title" className="block text-[11px] text-slate-600">
                      Judul (mendukung #tag di akhir judul)
                    </label>
                    <input
                      id="sim-tab-title"
                      type="text"
                      value={simTitle}
                      onChange={(e) => {
                        setSimTitle(e.target.value);
                        setSimFeedback(null);
                      }}
                      className="mt-1 w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label htmlFor="sim-tab-url" className="block text-[11px] text-slate-600">
                      URL Tab Aktif
                    </label>
                    <input
                      id="sim-tab-url"
                      type="text"
                      value={simUrl}
                      onChange={(e) => {
                        setSimUrl(e.target.value);
                        setSimFeedback(null);
                      }}
                      className="mt-1 w-full px-2.5 py-1.5 font-mono text-[11px] text-slate-700 border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label htmlFor="sim-tab-tags" className="block text-[11px] text-slate-600">
                      Tag (pisah koma atau klik cepat)
                    </label>
                    <input
                      id="sim-tab-tags"
                      type="text"
                      value={simTagsInput}
                      onChange={(e) => {
                        setSimTagsInput(e.target.value);
                        setSimFeedback(null);
                      }}
                      placeholder="riset, keamanan"
                      className="mt-1 w-full px-2.5 py-1.5 font-mono text-xs border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {tags.slice(0, 6).map((t) => {
                        const active = simParsedTags.includes(t);
                        return (
                          <button
                            key={t}
                            type="button"
                            onClick={() => handleToggleSimTag(t)}
                            className={`px-1.5 py-0.5 font-mono text-[10px] rounded border transition-colors ${
                              active
                                ? 'bg-blue-50 border-blue-600 text-blue-700 font-semibold'
                                : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            #{t}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label htmlFor="sim-tab-cat" className="block text-[11px] text-slate-600">
                      Kategori (opsional)
                    </label>
                    <select
                      id="sim-tab-cat"
                      value={simCategory}
                      onChange={(e) => setSimCategory(e.target.value)}
                      className="mt-1 w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="">Tanpa kategori</option>
                      {categories.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <p
                    className={`px-2.5 py-1.5 rounded border text-[11px] ${
                      simMatchedRule
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    {simMatchedRule
                      ? `Cocok aturan "${simMatchedRule.name}" → ${simMatchedRule.targetFolderPath}`
                      : 'Belum ada aturan cocok → simpan di Inbox Bookmark'}
                  </p>

                  <button
                    type="submit"
                    className="w-full px-3 py-2 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700"
                  >
                    Simpan Tab ke Bookmark
                  </button>

                  {simFeedback && (
                    <p role="status" className="text-[11px] font-medium text-emerald-700">
                      {simFeedback}
                    </p>
                  )}
                </form>

                <label className="flex items-center justify-between gap-3 px-3 py-2 bg-white border border-slate-200 rounded-md text-xs text-slate-800 cursor-pointer">
                  <span className="font-medium">Sortir otomatis saat Ctrl+D</span>
                  <input
                    type="checkbox"
                    checked={settings.autoSortOnCreate}
                    onChange={(e) => onToggleAutoSort(e.target.checked)}
                    aria-label="Aktifkan sortir otomatis di simulasi popup"
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2 text-xs bg-white border border-slate-200 rounded-md p-2.5">
                  <div>
                    <p className="text-slate-500">Siap dipindah</p>
                    <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-blue-600">
                      {sortPlan.moves.length}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Grup duplikat</p>
                    <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-slate-900">
                      {duplicateCount}
                    </p>
                  </div>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={onOpenSortPreview}
                    className="flex-1 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                  >
                    Pratinjau &amp; Sortir
                  </button>
                  <button
                    type="button"
                    onClick={onNavigateDuplicates}
                    className="flex-1 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                  >
                    Cek Duplikat
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onNavigateRules}
                  className="w-full px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                >
                  Buka Pengaturan Aturan, Tag &amp; Impor/Ekspor
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
