import { useState } from 'react';
import { CheckCircle2, Gauge, Layers, Play, ShieldAlert, XCircle } from 'lucide-react';
import {
  runInternalUrlResilienceCheck,
  runScaleBenchmark,
  runSyncBurstSimulation,
  type InternalUrlCheckItem,
  type ScaleBenchmarkReport,
  type SyncBurstReport,
} from '../engine/extensionSandbox';
import type { DomainAlias, SortRule } from '../types/bookmark';

interface ExtensionQaSandboxProps {
  rules: SortRule[];
  domainAliases: DomainAlias[];
}

export function ExtensionQaSandbox({ rules, domainAliases }: ExtensionQaSandboxProps) {
  const [burstCount, setBurstCount] = useState(25);
  const [burstReport, setBurstReport] = useState<SyncBurstReport | null>(null);
  const [burstRunning, setBurstRunning] = useState(false);

  const [urlChecks, setUrlChecks] = useState<InternalUrlCheckItem[] | null>(null);

  const [scaleSize, setScaleSize] = useState(1500);
  const [benchReport, setBenchReport] = useState<ScaleBenchmarkReport | null>(null);

  const handleRunBurst = async () => {
    setBurstRunning(true);
    const result = await runSyncBurstSimulation(burstCount, rules);
    setBurstReport(result);
    setBurstRunning(false);
  };

  const handleRunUrlResilience = () => {
    setUrlChecks(runInternalUrlResilienceCheck(rules));
  };

  const handleRunBenchmark = () => {
    setBenchReport(runScaleBenchmark(scaleSize, rules, domainAliases));
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
        {/* Tool 1: Chrome/Brave Sync Burst Concurrency Simulator */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-blue-600 shrink-0" aria-hidden="true" />
                <h2 className="text-base font-semibold text-slate-900">
                  Simulasi Concurrency Chrome/Brave Sync
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Memicu event <span className="font-mono">chrome.bookmarks.onCreated</span> serentak
                dalam sandbox terisolasi untuk memastikan antrean folder tidak membuat folder ganda.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700">
              <span>Jumlah event paralel:</span>
              <select
                aria-label="Jumlah event paralel sync burst"
                value={burstCount}
                onChange={(e) => setBurstCount(Number(e.target.value))}
                className="px-2.5 py-1.5 font-mono text-xs bg-white border border-slate-300 rounded-md"
              >
                <option value={15}>15 bookmark</option>
                <option value={25}>25 bookmark</option>
                <option value={60}>60 bookmark</option>
              </select>
            </label>

            <button
              type="button"
              disabled={burstRunning}
              onClick={handleRunBurst}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              {burstRunning ? 'Menjalankan...' : 'Jalankan Simulasi Burst'}
            </button>
          </div>

          {burstReport && (
            <div className="pt-3 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span
                  className={`inline-flex items-center gap-1.5 font-semibold ${
                    burstReport.passed ? 'text-emerald-700' : 'text-red-600'
                  }`}
                >
                  {burstReport.passed ? (
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <XCircle className="h-4 w-4" aria-hidden="true" />
                  )}
                  {burstReport.passed
                    ? 'Stabil — 0 folder duplikat terbentuk'
                    : 'Terdeteksi anomali concurrency'}
                </span>
                <span className="font-mono tabular-nums text-slate-500">
                  {burstReport.durationMs.toFixed(2)} ms
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-md p-3">
                <div>
                  <p className="text-slate-500">Total Masuk</p>
                  <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900">
                    {burstReport.totalCreated}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Otomatis Pindah</p>
                  <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-blue-600">
                    {burstReport.autoMovedCount}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Folder Duplikat</p>
                  <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-emerald-700">
                    {burstReport.duplicateFolderNamesDetected}
                  </p>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Tool 2: Stress & Scale Latency Benchmark */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Gauge className="h-4 w-4 text-blue-600 shrink-0" aria-hidden="true" />
              <h2 className="text-base font-semibold text-slate-900">
                Uji Stres &amp; Performa Skala Besar
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Mengukur kecepatan sortir dan pemindaian duplikat lintas domain terhadap ratusan hingga
              ribuan bookmark sintetis (target anggaran &lt; 400 ms).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700">
              <span>Ukuran dataset:</span>
              <select
                aria-label="Ukuran dataset uji stres"
                value={scaleSize}
                onChange={(e) => setScaleSize(Number(e.target.value))}
                className="px-2.5 py-1.5 font-mono text-xs bg-white border border-slate-300 rounded-md"
              >
                <option value={500}>500 bookmark</option>
                <option value={1500}>1.500 bookmark</option>
                <option value={3000}>3.000 bookmark</option>
              </select>
            </label>

            <button
              type="button"
              onClick={handleRunBenchmark}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              Jalankan Uji Stres
            </button>
          </div>

          {benchReport && (
            <div className="pt-3 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span
                  className={`inline-flex items-center gap-1.5 font-semibold ${
                    benchReport.withinBudget ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  {benchReport.withinBudget
                    ? 'Responsif dalam batas anggaran (< 400 ms)'
                    : 'Selesai di atas 400 ms'}
                </span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  Total: {benchReport.totalMs.toFixed(2)} ms
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-md p-3">
                <div>
                  <p className="text-slate-500">Evaluasi Sortir</p>
                  <p className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900">
                    {benchReport.sortPlanMs.toFixed(2)} ms
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Scan Duplikat</p>
                  <p className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900">
                    {benchReport.duplicateScanMs.toFixed(2)} ms
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Pindah Cocok</p>
                  <p className="mt-0.5 font-mono font-semibold tabular-nums text-blue-600">
                    {benchReport.sortMovesFound}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Grup Duplikat</p>
                  <p className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900">
                    {benchReport.duplicateGroupsFound}
                  </p>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Tool 3: Internal & Malformed URL Resilience Tester */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-blue-600 shrink-0" aria-hidden="true" />
              <h2 className="text-base font-semibold text-slate-900">
                Uji Ketahanan URL Internal Chrome/Brave &amp; Kasus Ekstrem
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Memastikan URL khusus seperti <span className="font-mono">chrome://</span>,{' '}
              <span className="font-mono">brave://</span>, bookmarklet{' '}
              <span className="font-mono">javascript:</span>, dan encoding rusak tidak pernah
              membuat service worker crash.
            </p>
          </div>
          <button
            type="button"
            onClick={handleRunUrlResilience}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap shrink-0 self-start sm:self-center"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            Uji 8 Kasus URL Khusus
          </button>
        </div>

        {urlChecks ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-4">Kasus &amp; URL</th>
                  <th className="py-2.5 px-4">Hasil Penanganan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {urlChecks.map((item) => (
                  <tr key={item.label} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      {item.safelyIgnored ? (
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Aman
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-medium text-red-600">
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          Gagal
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4">
                      <p className="font-medium text-slate-900">{item.label}</p>
                      <p className="font-mono text-[11px] text-slate-500 break-all">{item.url}</p>
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">{item.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-6 py-8 text-center text-xs text-slate-500">
            Klik <strong>Uji 8 Kasus URL Khusus</strong> untuk memverifikasi ketahanan parser URL
            dan aturan terhadap tautan internal Chrome/Brave.
          </div>
        )}
      </section>
    </div>
  );
}
