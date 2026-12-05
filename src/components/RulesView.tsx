import { useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { findMatchingRule, normalizeFolderPath } from '../engine/ruleEngine';
import type { RuleMatchType, SortRule } from '../types/bookmark';

interface RulesViewProps {
  rules: SortRule[];
  categories: string[];
  tags: string[];
  onAddRule: (rule: Omit<SortRule, 'id' | 'priority'>) => void;
  onToggleRule: (id: string) => void;
  onDeleteRule: (id: string) => void;
  onMovePriority: (id: string, direction: 'up' | 'down') => void;
  onAddCategory: (category: string) => void;
  onAddTag: (tag: string) => void;
}

export function RulesView({
  rules,
  categories,
  tags,
  onAddRule,
  onToggleRule,
  onDeleteRule,
  onMovePriority,
  onAddCategory,
  onAddTag,
}: RulesViewProps) {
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

  const orderedRules = [...rules].sort((a, b) => a.priority - b.priority);

  const liveTestMatch = findMatchingRule(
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
  );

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

    const matchTags = matchTagsInput
      .split(',')
      .map((t) => t.trim().replace(/^#/, '').toLowerCase())
      .filter(Boolean);

    const hasCondition = Boolean(
      domainPattern.trim() ||
        pathPattern.trim() ||
        titleKeyword.trim() ||
        matchTags.length > 0 ||
        matchCategory.trim(),
    );

    if (!hasCondition) {
      setFormError(
        'Isi minimal satu kondisi pencocokan (Domain, Path, Kata Kunci Judul, Tag, atau Kategori).',
      );
      return;
    }

    const assignTags = assignTagsInput
      .split(',')
      .map((t) => t.trim().replace(/^#/, '').toLowerCase())
      .filter(Boolean);

    onAddRule({
      name: name.trim(),
      enabled: true,
      domainPattern: domainPattern.trim(),
      pathPattern: pathPattern.trim(),
      pathMatchType,
      titleKeyword: titleKeyword.trim(),
      matchTags,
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
    setFormNotice(`Aturan "${name.trim()}" ditambahkan ke daftar prioritas.`);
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
      {/* Rules Priority Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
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
          <div className="divide-y divide-slate-200">
            {orderedRules.map((rule, index) => {
              const conditions: string[] = [];
              if (rule.domainPattern) conditions.push(`Domain: ${rule.domainPattern}`);
              if (rule.pathPattern)
                conditions.push(`Path (${rule.pathMatchType}): ${rule.pathPattern}`);
              if (rule.titleKeyword) conditions.push(`Judul: ${rule.titleKeyword}`);
              if (rule.matchTags.length > 0)
                conditions.push(`Tag: ${rule.matchTags.map((t) => `#${t}`).join(', ')}`);
              if (rule.matchCategory) conditions.push(`Kategori: ${rule.matchCategory}`);

              return (
                <div
                  key={rule.id}
                  className={`px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                    rule.enabled ? 'bg-white' : 'bg-slate-50/70 opacity-75'
                  }`}
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <span className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-400 w-6 shrink-0">
                      #{index + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2.5">
                        <h3 className="text-sm font-semibold text-slate-900 truncate">
                          {rule.name}
                        </h3>
                        {!rule.enabled && (
                          <span className="text-xs text-slate-500 font-medium">Nonaktif</span>
                        )}
                      </div>
                      <p className="mt-1 font-mono text-xs text-slate-600 break-words">
                        {conditions.join(' · ')}
                      </p>
                      <p className="mt-1 text-xs text-slate-600">
                        Folder tujuan:{' '}
                        <span className="font-medium text-slate-900">{rule.targetFolderPath}</span>
                        {rule.assignTags.length > 0 && (
                          <span> · Auto-tag: {rule.assignTags.map((t) => `#${t}`).join(', ')}</span>
                        )}
                        {rule.assignCategory && <span> · Kategori: {rule.assignCategory}</span>}
                      </p>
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
                      disabled={index === 0}
                      onClick={() => onMovePriority(rule.id, 'up')}
                      aria-label={`Naikkan prioritas ${rule.name}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-35"
                    >
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={index === orderedRules.length - 1}
                      onClick={() => onMovePriority(rule.id, 'down')}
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
        )}
      </section>

      {/* Create Rule Form + Live URL Tester */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="text-base font-semibold text-slate-900">Buat Aturan Baru</h2>
          <p className="mt-1 text-xs text-slate-500">
            Gabungkan pola domain, path, tag, atau kategori untuk mengarahkan bookmark otomatis.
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
                Periksa aturan mana yang akan menangkap sebuah URL sebelum diterapkan.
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

            <div className="p-3.5 rounded-md bg-slate-50 border border-slate-200 text-xs">
              {liveTestMatch ? (
                <div className="space-y-1">
                  <p className="font-semibold text-emerald-700">
                    Cocok dengan aturan: {liveTestMatch.name}
                  </p>
                  <p className="text-slate-700">
                    Folder tujuan:{' '}
                    <span className="font-medium text-slate-900">
                      {liveTestMatch.targetFolderPath}
                    </span>
                  </p>
                </div>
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
    </div>
  );
}
