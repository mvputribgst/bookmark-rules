import { useMemo, useState } from 'react';
import { CheckCircle2, Download, Play, ShieldCheck, XCircle } from 'lucide-react';
import { runExtensionTestSuite } from '../engine/extensionTests';
import {
  auditExtensionManifest,
  buildExtensionPackageFiles,
  CHROME_BRAVE_MANIFEST,
} from '../extension/manifestTemplate';
import type {
  DomainAlias,
  ExtensionSettings,
  SortPlan,
  SortRule,
  TestCaseResult,
} from '../types/bookmark';
import { buildZipArchive } from '../utils/zipBuilder';

interface TestingPackageViewProps {
  rules: SortRule[];
  categories: string[];
  tags: string[];
  domainAliases: DomainAlias[];
  settings: ExtensionSettings;
  sortPlan: SortPlan;
  duplicateCount: number;
  onToggleAutoSort: (enabled: boolean) => void;
  onOpenSortPreview: () => void;
  onNavigateDuplicates: () => void;
}

export function TestingPackageView({
  rules,
  categories,
  tags,
  domainAliases,
  settings,
  sortPlan,
  duplicateCount,
  onToggleAutoSort,
  onOpenSortPreview,
  onNavigateDuplicates,
}: TestingPackageViewProps) {
  const [results, setResults] = useState<TestCaseResult[]>([]);
  const [running, setRunning] = useState(false);
  const [downloadStatus, setDownloadStatus] = useState<string | null>(null);

  const manifestChecks = useMemo(() => auditExtensionManifest(), []);

  const handleRunTests = async () => {
    setRunning(true);
    const outcome = await runExtensionTestSuite();
    setResults(outcome);
    setRunning(false);
  };

  const handleDownloadExtensionZip = () => {
    const files = buildExtensionPackageFiles({
      rules,
      categories,
      tags,
      domainAliases,
      settings,
    });
    const zipBytes = buildZipArchive(files);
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
      `Berhasil membuat paket ZIP (${files.length} berkas Manifest V3, ${(zipBytes.length / 1024).toFixed(1)} KB) berisi aturan aktif Anda.`,
    );
  };

  const passedCount = results.filter((r) => r.passed).length;
  const failedCount = results.length - passedCount;
  const totalDuration = results.reduce((sum, r) => sum + r.durationMs, 0);

  return (
    <div className="space-y-6">
      {/* Top Split: Download MV3 Package + Live Chrome/Brave Popup Simulator */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-semibold text-slate-900">
                Paket Ekstensi Chrome &amp; Brave (Manifest V3)
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Unduh arsip ekstensi siap pasang lengkap dengan aturan sortir, alias domain, dan
                pengaturan lokal Anda saat ini.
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

          {downloadStatus && (
            <p
              role="status"
              className="px-3.5 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md"
            >
              {downloadStatus}
            </p>
          )}

          <div className="pt-3 border-t border-slate-200">
            <h3 className="text-xs font-semibold text-slate-800">
              Cara Memasang di Google Chrome / Brave Browser
            </h3>
            <ol className="mt-2 list-decimal pl-5 space-y-1 text-xs text-slate-600">
              <li>Ekstrak berkas <span className="font-mono text-slate-800">bookmark-rules-chrome-brave-mv3.zip</span> ke folder lokal.</li>
              <li>
                Buka <span className="font-mono text-slate-800">chrome://extensions</span> (Chrome)
                atau <span className="font-mono text-slate-800">brave://extensions</span> (Brave).
              </li>
              <li>Aktifkan <strong>Developer mode</strong> lalu klik <strong>Load unpacked</strong>.</li>
              <li>Pilih folder hasil ekstrak untuk mulai menggunakan Bookmark Rules secara lokal.</li>
            </ol>
          </div>

          {/* Privacy & Permission Audit */}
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

        {/* Live Chrome/Brave Toolbar Popup Simulator */}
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

          <div className="mx-auto w-full max-w-[360px] border border-slate-300 rounded-lg bg-slate-50 shadow-sm overflow-hidden">
            <div className="px-4 py-3 bg-white border-b border-slate-200 flex items-baseline justify-between">
              <span className="font-display text-sm font-bold text-slate-900">Bookmark Rules</span>
              <span className="text-[11px] text-slate-500">Lokal · Tanpa Pelacakan</span>
            </div>

            <div className="p-4 space-y-3">
              <label className="flex items-center justify-between gap-3 px-3 py-2.5 bg-white border border-slate-200 rounded-md text-xs text-slate-800 cursor-pointer">
                <span className="font-medium">Sortir otomatis saat tambah</span>
                <input
                  type="checkbox"
                  checked={settings.autoSortOnCreate}
                  onChange={(e) => onToggleAutoSort(e.target.checked)}
                  aria-label="Aktifkan sortir otomatis di simulasi popup"
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
              </label>

              <div className="grid grid-cols-2 gap-2 text-xs bg-white border border-slate-200 rounded-md p-3">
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
                  className="flex-1 px-3 py-2 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 whitespace-nowrap"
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
            </div>
          </div>
        </section>
      </div>

      {/* Interactive Extension Test Runner */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-slate-900">
              Rangkaian Pengujian Stabilitas Ekstensi
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Menguji normalisasi URL, prioritas aturan, deteksi duplikat lintas domain, simulasi{' '}
              <span className="font-mono">chrome.bookmarks.onCreated</span>, undo, keamanan JSON,
              dan audit Manifest V3.
            </p>
          </div>
          <button
            type="button"
            disabled={running}
            onClick={handleRunTests}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 self-start sm:self-center"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            {running ? 'Menjalankan...' : 'Jalankan Semua Pengujian'}
          </button>
        </div>

        {results.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-600">
            Klik <strong>Jalankan Semua Pengujian</strong> untuk memverifikasi 19 skenario
            pengujian otomatis ekstensi secara langsung.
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
                  {results.map((res) => (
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
          </>
        )}
      </section>
    </div>
  );
}
