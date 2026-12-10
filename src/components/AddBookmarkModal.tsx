import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { extractHashtagsFromTitle, findMatchingRule } from '../engine/ruleEngine';
import { parseAndNormalizeUrl } from '../engine/urlNormalizer';
import type { BookmarkFolder, SortRule } from '../types/bookmark';

interface AddBookmarkModalProps {
  open: boolean;
  folders: BookmarkFolder[];
  categories: string[];
  availableTags: string[];
  rules: SortRule[];
  autoSortOnCreate: boolean;
  defaultFolderId: string;
  onClose: () => void;
  onAdd: (input: {
    title: string;
    url: string;
    folderId: string;
    tags: string[];
    category: string;
  }) => void;
}

export function AddBookmarkModal({
  open,
  folders,
  categories,
  availableTags,
  rules,
  autoSortOnCreate,
  defaultFolderId,
  onClose,
  onAdd,
}: AddBookmarkModalProps) {
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [folderId, setFolderId] = useState(defaultFolderId);
  const [category, setCategory] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const parsedTags = tagsInput
    .split(',')
    .map((t) => t.trim().replace(/^#/, '').toLowerCase())
    .filter(Boolean);

  const { cleanTitle, extractedTags } = extractHashtagsFromTitle(title);
  const effectiveTags = Array.from(new Set([...parsedTags, ...extractedTags]));

  const previewMatch =
    url.trim().length > 3
      ? findMatchingRule(
          {
            id: 'preview',
            title: cleanTitle || 'Bookmark Baru',
            url: url.trim(),
            folderId,
            tags: effectiveTags,
            category,
            dateAdded: Date.now(),
          },
          rules,
        )
      : null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Judul bookmark wajib diisi.');
      return;
    }
    const parsedUrl = parseAndNormalizeUrl(url);
    if (!parsedUrl.valid) {
      setError('Masukkan URL http:// atau https:// yang valid.');
      return;
    }

    onAdd({
      title: title.trim(),
      url: /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`,
      folderId,
      tags: parsedTags,
      category,
    });

    setTitle('');
    setUrl('');
    setCategory('');
    setTagsInput('');
    setError(null);
    onClose();
  };

  const toggleSuggestedTag = (tag: string) => {
    const current = new Set(parsedTags);
    if (current.has(tag)) current.delete(tag);
    else current.add(tag);
    setTagsInput(Array.from(current).join(', '));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-bm-title"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 id="add-bm-title" className="text-lg font-semibold text-slate-900">
            Tambah Bookmark Baru
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup form tambah bookmark"
            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-md"
            >
              {error}
            </div>
          )}

          <div>
            <label htmlFor="bm-title-input" className="block text-sm font-medium text-slate-700">
              Judul Bookmark
            </label>
            <input
              id="bm-title-input"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setError(null);
              }}
              placeholder="Contoh: Panduan Privasi Browser #keamanan"
              className="mt-1.5 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
            {extractedTags.length > 0 && (
              <p className="mt-1 text-xs text-blue-700 font-mono">
                Tag terdeteksi dari judul: {extractedTags.map((t) => `#${t}`).join(', ')}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="bm-url-input" className="block text-sm font-medium text-slate-700">
              URL Tautan
            </label>
            <input
              id="bm-url-input"
              type="text"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                setError(null);
              }}
              placeholder="https://github.com/org/repo/pull/510"
              className="mt-1.5 w-full px-3 py-2 font-mono text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="bm-folder-select" className="block text-sm font-medium text-slate-700">
                Folder Awal
              </label>
              <select
                id="bm-folder-select"
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
                className="mt-1.5 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.path}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="bm-category-select"
                className="block text-sm font-medium text-slate-700"
              >
                Kategori (Opsional)
              </label>
              <select
                id="bm-category-select"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1.5 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">Tanpa kategori</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="bm-tags-input" className="block text-sm font-medium text-slate-700">
              Tag (pisahkan dengan koma)
            </label>
            <input
              id="bm-tags-input"
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="riset, keamanan"
              className="mt-1.5 w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {availableTags.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {availableTags.map((tag) => {
                  const active = parsedTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleSuggestedTag(tag)}
                      className={`px-2 py-1 text-xs rounded border transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-blue-50 border-blue-300 text-blue-700 font-medium'
                          : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      #{tag}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-700">
            {autoSortOnCreate ? (
              previewMatch ? (
                <p>
                  <strong>Sortir Otomatis Aktif:</strong> Cocok dengan aturan{' '}
                  <span className="font-medium text-blue-700">{previewMatch.name}</span> — akan
                  langsung masuk ke folder{' '}
                  <span className="font-medium text-slate-900">
                    {previewMatch.targetFolderPath}
                  </span>
                  .
                </p>
              ) : (
                <p>
                  <strong>Sortir Otomatis Aktif:</strong> Belum ada aturan yang cocok, bookmark akan
                  disimpan di folder awal yang dipilih.
                </p>
              )
            ) : (
              <p>
                <strong>Mode Manual Aktif:</strong> Bookmark akan disimpan di folder awal dan baru
                dipindahkan ketika Anda mengklik Pratinjau &amp; Sortir.
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 whitespace-nowrap"
            >
              Simpan Bookmark
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
