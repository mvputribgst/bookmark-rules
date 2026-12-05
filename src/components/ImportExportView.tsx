import { useState, type ChangeEvent } from 'react';
import { Check, Copy, Download, Upload } from 'lucide-react';
import { serializeRulesExport, validateAndParseRulesImport } from '../engine/ruleEngine';
import type {
  DomainAlias,
  ExtensionSettings,
  RuleExportPayload,
  SortRule,
} from '../types/bookmark';

interface ImportExportViewProps {
  rules: SortRule[];
  categories: string[];
  tags: string[];
  domainAliases: DomainAlias[];
  settings: ExtensionSettings;
  onApplyImport: (payload: RuleExportPayload, mode: 'merge' | 'replace') => void;
}

export function ImportExportView({
  rules,
  categories,
  tags,
  domainAliases,
  settings,
  onApplyImport,
}: ImportExportViewProps) {
  const [importText, setImportText] = useState('');
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const exportJson = serializeRulesExport({
    rules,
    categories,
    tags,
    domainAliases,
    settings,
  });

  const handleDownloadJson = () => {
    const blob = new Blob([exportJson], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `bookmark-rules-aturan-${dateStamp}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(exportJson);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored silently if clipboard denied in headless environment
    }
  };

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setImportText(content);
      setImportError(null);
      setImportSuccess(null);
    };
    reader.readAsText(file);
  };

  const handleImportSubmit = () => {
    setImportError(null);
    setImportSuccess(null);

    const validation = validateAndParseRulesImport(importText);
    if (!validation.ok || !validation.payload) {
      setImportError(validation.error ?? 'Gagal memvalidasi berkas impor.');
      return;
    }

    onApplyImport(validation.payload, importMode);
    setImportSuccess(
      `Berhasil mengimpor ${validation.payload.rules.length} aturan, ${validation.payload.domainAliases.length} alias domain, dan ${validation.payload.tags.length} tag (${
        importMode === 'merge' ? 'digabungkan' : 'menimpa konfigurasi sebelumnya'
      }).`,
    );
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
      {/* Export Panel */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Ekspor Aturan &amp; Konfigurasi</h2>
            <p className="mt-1 text-xs text-slate-500">
              Simpan cadangan aturan sortir, kategori, tag, alias domain, dan pengaturan lokal dalam
              format JSON.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyJson}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  Tersalin
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Salin JSON
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Unduh JSON
            </button>
          </div>
        </div>

        <div className="text-xs text-slate-600 flex flex-wrap gap-3">
          <span>
            Aturan: <strong className="font-mono tabular-nums text-slate-900">{rules.length}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Kategori:{' '}
            <strong className="font-mono tabular-nums text-slate-900">{categories.length}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Tag: <strong className="font-mono tabular-nums text-slate-900">{tags.length}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Alias Domain:{' '}
            <strong className="font-mono tabular-nums text-slate-900">
              {domainAliases.length}
            </strong>
          </span>
        </div>

        <div>
          <label htmlFor="export-json-preview" className="sr-only">
            Pratinjau konfigurasi JSON untuk diekspor
          </label>
          <textarea
            id="export-json-preview"
            readOnly
            value={exportJson}
            rows={16}
            className="w-full p-3 font-mono text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-md focus:outline-none"
          />
        </div>
      </section>

      {/* Import Panel */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Impor Aturan dari Berkas JSON</h2>
          <p className="mt-1 text-xs text-slate-500">
            Validasi skema ketat menolak JSON rusak atau kunci tidak aman sebelum mengubah
            konfigurasi Anda.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap">
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Pilih Berkas .json
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleFileUpload}
              className="sr-only"
            />
          </label>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            <button
              type="button"
              onClick={() => setImportMode('merge')}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                importMode === 'merge'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Gabungkan
            </button>
            <button
              type="button"
              onClick={() => setImportMode('replace')}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                importMode === 'replace'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Timpa Semua
            </button>
          </div>
        </div>

        <div>
          <label htmlFor="import-json-input" className="block text-xs font-medium text-slate-700">
            Tempel JSON Konfigurasi Bookmark Rules
          </label>
          <textarea
            id="import-json-input"
            value={importText}
            onChange={(e) => {
              setImportText(e.target.value);
              setImportError(null);
            }}
            rows={12}
            placeholder='{"schemaVersion": 1, "app": "bookmark-rules-extension", "rules": [...]}'
            className="mt-1.5 w-full p-3 font-mono text-xs text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        {importError && (
          <div
            role="alert"
            className="px-3.5 py-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md"
          >
            {importError}
          </div>
        )}

        {importSuccess && (
          <div
            role="status"
            className="px-3.5 py-2.5 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md"
          >
            {importSuccess}
          </div>
        )}

        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setImportText(exportJson);
              setImportError(null);
              setImportSuccess(null);
            }}
            className="text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            Muat contoh dari konfigurasi aktif
          </button>

          <button
            type="button"
            onClick={handleImportSubmit}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 whitespace-nowrap"
          >
            Validasi &amp; Impor Aturan
          </button>
        </div>
      </section>
    </div>
  );
}
