import { SEED_FOLDERS } from '../data/seedData';
import type { BookmarkItem, DomainAlias, SortRule } from '../types/bookmark';
import { detectDuplicates } from './duplicateDetector';
import { MockChromeExtensionRuntime } from './mockChromeBookmarks';
import { buildSortPlan, findMatchingRule } from './ruleEngine';
import { parseAndNormalizeUrl } from './urlNormalizer';

export interface SyncBurstReport {
  totalCreated: number;
  autoMovedCount: number;
  remainingInInbox: number;
  uniqueFoldersCreated: number;
  duplicateFolderNamesDetected: number;
  durationMs: number;
  passed: boolean;
}

/**
 * Simulates rapid concurrent chrome.bookmarks.onCreated bursts (e.g. Chrome/Brave Sync or HTML import)
 * to verify serialized folder creation produces zero duplicate folders and zero unhandled rejections.
 */
export async function runSyncBurstSimulation(
  burstCount: number,
  rules: SortRule[],
): Promise<SyncBurstReport> {
  const start = performance.now();
  const runtime = new MockChromeExtensionRuntime({
    folders: SEED_FOLDERS.map((f) => ({ ...f })),
    bookmarks: [],
  });
  await runtime.storageLocal.set({ autoSortOnCreate: true });

  // Serialized queue identical to background.js
  let moveQueue = Promise.resolve();
  const pendingTasks: Array<Promise<void>> = [];

  runtime.bookmarks.onCreated.addListener((id, bm) => {
    const task = moveQueue.then(async () => {
      const stored = await runtime.storageLocal.get(['autoSortOnCreate']);
      if (!stored.autoSortOnCreate) return;
      const matched = findMatchingRule(bm, rules);
      if (matched) {
        await runtime.bookmarks.move(id, matched.targetFolderPath);
      }
    });
    moveQueue = task.catch(() => {});
    pendingTasks.push(task);
  });

  const initialFolderCount = runtime.state.folders.length;
  const sampleTemplates = [
    (i: number) => ({
      title: `PR #${100 + i} Sync Burst`,
      url: `https://github.com/org/repo/pull/${100 + i}`,
      tags: [] as string[],
      category: '',
    }),
    (i: number) => ({
      title: `Docs Panduan ${i}`,
      url: `https://react.dev/docs/hook-${i}`,
      tags: ['dokumentasi'],
      category: 'Pengembangan',
    }),
    (i: number) => ({
      title: `Desain Layar ${i}`,
      url: `https://figma.com/design/abc/screen-${i}`,
      tags: [] as string[],
      category: '',
    }),
    (i: number) => ({
      title: `Tautan Umum ${i}`,
      url: `https://contoh-berita.id/artikel/umum-${i}`,
      tags: [] as string[],
      category: '',
    }),
  ];

  // Fire all bookmark creations concurrently
  await Promise.all(
    Array.from({ length: burstCount }, (_, i) => {
      const tpl = sampleTemplates[i % sampleTemplates.length](i);
      return runtime.bookmarks.create({
        ...tpl,
        folderId: 'folder-inbox',
      });
    }),
  );

  await Promise.all(pendingTasks);

  const folderPathsLower = runtime.state.folders.map((f) => f.path.toLowerCase());
  const duplicateFolderNamesDetected =
    folderPathsLower.length - new Set(folderPathsLower).size;

  const remainingInInbox = runtime.state.bookmarks.filter(
    (b) => b.folderId === 'folder-inbox',
  ).length;
  const autoMovedCount = runtime.state.bookmarks.length - remainingInInbox;
  const durationMs = Math.max(0.1, Number((performance.now() - start).toFixed(2)));

  return {
    totalCreated: runtime.state.bookmarks.length,
    autoMovedCount,
    remainingInInbox,
    uniqueFoldersCreated: runtime.state.folders.length - initialFolderCount,
    duplicateFolderNamesDetected,
    durationMs,
    passed:
      runtime.state.bookmarks.length === burstCount &&
      duplicateFolderNamesDetected === 0 &&
      autoMovedCount > 0,
  };
}

export interface InternalUrlCheckItem {
  url: string;
  label: string;
  safelyIgnored: boolean;
  detail: string;
}

export function runInternalUrlResilienceCheck(rules: SortRule[]): InternalUrlCheckItem[] {
  const cases = [
    { url: 'chrome://extensions', label: 'Halaman internal Chrome' },
    { url: 'brave://bookmarks', label: 'Halaman internal Brave' },
    { url: 'chrome-extension://abcdefghijklmnop/popup.html', label: 'URL skema ekstensi' },
    { url: 'javascript:alert(1)', label: 'Bookmarklet / skema javascript:' },
    { url: 'file:///Users/demo/notes.html', label: 'Berkas lokal file://' },
    { url: 'about:blank', label: 'Tab kosong about:blank' },
    { url: 'https://example.com/%E0%A4%A/malformed', label: 'Percent-encoding rusak (valid host)' },
    { url: '   ', label: 'URL kosong / spasi' },
  ];

  return cases.map((c) => {
    try {
      const parsed = parseAndNormalizeUrl(c.url);
      const bm: BookmarkItem = {
        id: `res-${c.label}`,
        title: c.label,
        url: c.url,
        folderId: 'folder-inbox',
        tags: [],
        category: '',
        dateAdded: Date.now(),
      };
      const matched = findMatchingRule(bm, rules);
      const isExpectedSafe =
        c.url.startsWith('https://') ? parsed.valid : !parsed.valid && matched === null;
      return {
        url: c.url.trim() || '(kosong)',
        label: c.label,
        safelyIgnored: isExpectedSafe,
        detail: c.url.startsWith('https://')
          ? 'Ditangani tanpa crash meskipun percent-encoding tidak valid.'
          : 'Diabaikan dengan aman — tidak memicu pemindahan atau error.',
      };
    } catch (err) {
      return {
        url: c.url,
        label: c.label,
        safelyIgnored: false,
        detail: err instanceof Error ? err.message : 'Terjadi exception',
      };
    }
  });
}

export interface ScaleBenchmarkReport {
  bookmarkCount: number;
  ruleCount: number;
  sortMovesFound: number;
  duplicateGroupsFound: number;
  sortPlanMs: number;
  duplicateScanMs: number;
  totalMs: number;
  withinBudget: boolean;
}

/**
 * Generates deterministic large-scale bookmark datasets (500–3,000 items) and benchmarks
 * both buildSortPlan and detectDuplicates latency to verify extension stability at scale.
 */
export function runScaleBenchmark(
  bookmarkCount: number,
  rules: SortRule[],
  aliases: DomainAlias[],
): ScaleBenchmarkReport {
  const synthetic: BookmarkItem[] = [];
  const baseTs = Date.UTC(2026, 0, 1);

  for (let i = 0; i < bookmarkCount; i++) {
    if (i % 15 === 0) {
      synthetic.push({
        id: `bench-${i}`,
        title: `PR #${i} Optimasi`,
        url: `https://github.com/org/repo/pull/${i}`,
        folderId: 'folder-inbox',
        tags: [],
        category: '',
        dateAdded: baseTs + i * 1000,
      });
    } else if (i % 15 === 1) {
      // Paired cross-domain duplicate every 30 items
      const pairId = Math.floor(i / 30);
      const isMigrated = i % 30 === 1;
      synthetic.push({
        id: `bench-${i}`,
        title: `Artikel Riset ${pairId}`,
        url: isMigrated
          ? `https://x.com/researcher/status/${900000 + pairId}`
          : `https://twitter.com/researcher/status/${900000 + pairId}`,
        folderId: 'folder-inbox',
        tags: ['riset'],
        category: 'Riset',
        dateAdded: baseTs + i * 1000,
      });
    } else if (i % 15 === 2) {
      synthetic.push({
        id: `bench-${i}`,
        title: `Dokumentasi API ${i}`,
        url: `https://react.dev/docs/reference/hook-${i}`,
        folderId: 'folder-inbox',
        tags: ['dokumentasi'],
        category: 'Pengembangan',
        dateAdded: baseTs + i * 1000,
      });
    } else {
      synthetic.push({
        id: `bench-${i}`,
        title: `Referensi Web ${i}`,
        url: `https://situs-${i % 40}.example.org/topik/halaman-${i}?utm_source=bench`,
        folderId: 'folder-inbox',
        tags: [],
        category: '',
        dateAdded: baseTs + i * 1000,
      });
    }
  }

  const t0 = performance.now();
  const plan = buildSortPlan(synthetic, SEED_FOLDERS, rules);
  const t1 = performance.now();
  const dups = detectDuplicates(synthetic, {
    stripTrackingParams: true,
    minPathSegmentsForCrossDomain: 2,
    domainAliases: aliases,
  });
  const t2 = performance.now();

  const sortPlanMs = Math.max(0.1, Number((t1 - t0).toFixed(2)));
  const duplicateScanMs = Math.max(0.1, Number((t2 - t1).toFixed(2)));
  const totalMs = Number((sortPlanMs + duplicateScanMs).toFixed(2));

  return {
    bookmarkCount,
    ruleCount: rules.length,
    sortMovesFound: plan.moves.length,
    duplicateGroupsFound: dups.length,
    sortPlanMs,
    duplicateScanMs,
    totalMs,
    withinBudget: totalMs < 400,
  };
}
