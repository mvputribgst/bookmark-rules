import { useMemo, useState } from 'react';
import { CheckCircle2, FileCode2, ShieldCheck, XCircle } from 'lucide-react';
import { validateMv3ExtensionBundle } from '../engine/mv3Validator';
import type { ZipFileEntry } from '../utils/zipBuilder';

interface Mv3BundleInspectorProps {
  packageFiles: ZipFileEntry[];
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function Mv3BundleInspector({ packageFiles }: Mv3BundleInspectorProps) {
  const report = useMemo(() => validateMv3ExtensionBundle(packageFiles), [packageFiles]);
  const [selectedFile, setSelectedFile] = useState<string>('manifest.json');

  const activeFileEntry = useMemo(
    () => packageFiles.find((f) => f.name === selectedFile) ?? packageFiles[0],
    [packageFiles, selectedFile],
  );

  const activeFilePreview = useMemo(() => {
    if (!activeFileEntry) return { kind: 'text' as const, content: '' };
    if (activeFileEntry.content instanceof Uint8Array && /\.png$/i.test(activeFileEntry.name)) {
      return {
        kind: 'png' as const,
        dataUrl: `data:image/png;base64,${uint8ArrayToBase64(activeFileEntry.content)}`,
        bytes: activeFileEntry.content.byteLength,
      };
    }
    return {
      kind: 'text' as const,
      content:
        typeof activeFileEntry.content === 'string'
          ? activeFileEntry.content
          : new TextDecoder().decode(activeFileEntry.content),
    };
  }, [activeFileEntry]);

  const passedChecks = report.checks.filter((c) => c.passed).length;

  return (
    <div className="space-y-6">
      {/* Static Validation & Browser Compatibility */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
              <h2 className="text-base font-semibold text-slate-900">
                Linter Statis &amp; Validasi Manifest V3
              </h2>
            </div>
            <span className="font-mono text-xs font-semibold tabular-nums text-emerald-700">
              {passedChecks}/{report.checks.length} Lulus
            </span>
          </div>

          <ul className="divide-y divide-slate-200">
            {report.checks.map((chk) => (
              <li key={chk.id} className="px-5 py-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-900">{chk.label}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{chk.detail}</p>
                </div>
                {chk.passed ? (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 whitespace-nowrap shrink-0">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Lulus
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-red-600 whitespace-nowrap shrink-0">
                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    Gagal
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              Matriks Kompatibilitas Browser
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Verifikasi API Manifest V3 untuk Chrome, Brave, dan turunan Chromium.
            </p>
          </div>
          <ul className="divide-y divide-slate-200">
            {report.browserCompatibility.map((row) => (
              <li key={row.browser} className="px-5 py-3.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900">{row.browser}</span>
                  <span className="font-mono text-xs text-slate-600 tabular-nums">
                    {row.minVersion} ·{' '}
                    <strong className={row.compatible ? 'text-emerald-700' : 'text-red-600'}>
                      {row.compatible ? 'Siap' : 'Perlu perbaikan'}
                    </strong>
                  </span>
                </div>
                <p className="text-xs text-slate-500">{row.note}</p>
              </li>
            ))}
          </ul>
          <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 text-xs text-slate-600 space-y-1">
            <p className="font-medium text-slate-800">Uji CLI Lokal setelah Ekstrak ZIP</p>
            <p className="font-mono text-[11px] text-slate-700">
              node tests/extension-self-test.mjs
            </p>
          </div>
        </section>
      </div>

      {/* Bundle File Inspector */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileCode2 className="h-4 w-4 text-blue-600 shrink-0" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900">
              Inspektor Berkas Paket Ekstensi ({report.files.length} Berkas)
            </h2>
          </div>
          <span className="font-mono text-xs tabular-nums text-slate-500">
            Total:{' '}
            {(report.files.reduce((sum, f) => sum + f.sizeBytes, 0) / 1024).toFixed(1)} KB
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12">
          <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 divide-y divide-slate-200 max-h-[460px] overflow-y-auto">
            {report.files.map((file) => {
              const isSelected = selectedFile === file.name;
              return (
                <button
                  key={file.name}
                  type="button"
                  onClick={() => setSelectedFile(file.name)}
                  className={`w-full px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors ${
                    isSelected ? 'bg-blue-50 text-blue-800' : 'hover:bg-slate-50 text-slate-800'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-medium truncate">{file.name}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500 font-mono tabular-nums">
                      {file.isBinary ? 'Aset biner PNG' : `${file.lineCount} baris`} ·{' '}
                      {(file.sizeBytes / 1024).toFixed(1)} KB
                    </p>
                  </div>
                  <span
                    className={`text-[11px] font-medium whitespace-nowrap ${
                      file.hasUnsafePatterns ? 'text-red-600' : 'text-emerald-700'
                    }`}
                  >
                    {file.hasUnsafePatterns ? 'Peringatan' : 'Bersih'}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-8 bg-slate-50 p-4 overflow-x-auto">
            <div className="mb-2 flex items-center justify-between text-xs text-slate-600">
              <span className="font-mono font-semibold text-slate-800">{selectedFile}</span>
              <span>Hanya baca · Siap diunduh dalam paket ZIP</span>
            </div>
            {activeFilePreview.kind === 'png' ? (
              <div className="p-6 bg-white border border-slate-200 rounded-md flex flex-col items-center justify-center gap-3 min-h-[220px]">
                <img
                  src={activeFilePreview.dataUrl}
                  alt={`Pratinjau ${selectedFile}`}
                  className="border border-slate-200 rounded-md bg-slate-50 p-2"
                />
                <p className="font-mono text-xs text-slate-500 tabular-nums">
                  PNG RGBA resmi · {(activeFilePreview.bytes / 1024).toFixed(1)} KB
                </p>
              </div>
            ) : (
              <pre className="p-3.5 bg-white border border-slate-200 rounded-md font-mono text-[11px] leading-relaxed text-slate-800 max-h-96 overflow-auto">
                {activeFilePreview.content}
              </pre>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
