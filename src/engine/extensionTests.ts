import {
  SEED_BOOKMARKS,
  SEED_CATEGORIES,
  SEED_DOMAIN_ALIASES,
  SEED_FOLDERS,
  SEED_RULES,
  SEED_SETTINGS,
  SEED_TAGS,
} from '../data/seedData';
import { auditExtensionManifest, buildExtensionPackageFiles } from '../extension/manifestTemplate';
import type { BookmarkItem, SortRule, TestCaseResult } from '../types/bookmark';
import { buildZipArchive } from '../utils/zipBuilder';
import { detectDuplicates } from './duplicateDetector';
import {
  applySortPlanMoves,
  createBookmarkWithAutoSort,
  MockChromeExtensionRuntime,
  undoSortHistory,
} from './mockChromeBookmarks';
import {
  buildSortPlan,
  findMatchingRule,
  matchesDomainPattern,
  matchesPathPattern,
  serializeRulesExport,
  validateAndParseRulesImport,
} from './ruleEngine';
import { normalizePathForCrossDomain, parseAndNormalizeUrl } from './urlNormalizer';

function assertCond(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(message);
  }
}

interface TestDefinition {
  id: string;
  suite: string;
  name: string;
  run: () => void | Promise<void>;
}

export const EXTENSION_TEST_DEFINITIONS: TestDefinition[] = [
  // Suite 1: Normalisasi URL
  {
    id: 'url-strip-tracking',
    suite: 'Normalisasi URL',
    name: 'Menghapus parameter pelacak utm_*, fbclid, dan menyamakan www/https',
    run: () => {
      const a = parseAndNormalizeUrl(
        'https://www.Example.com/docs/guide/?utm_source=x&fbclid=99&page=2',
      );
      const b = parseAndNormalizeUrl('http://example.com/docs/guide?page=2');
      assertCond(a.valid && b.valid, 'Kedua URL harus valid');
      assertCond(
        a.canonicalUrl === b.canonicalUrl,
        `URL kanonis tidak sama: ${a.canonicalUrl} vs ${b.canonicalUrl}`,
      );
    },
  },
  {
    id: 'url-reject-invalid',
    suite: 'Normalisasi URL',
    name: 'Menolak protokol berbahaya (javascript:) dan string kosong',
    run: () => {
      assertCond(!parseAndNormalizeUrl('javascript:alert(1)').valid, 'javascript: harus ditolak');
      assertCond(!parseAndNormalizeUrl('   ').valid, 'String kosong harus ditolak');
    },
  },
  {
    id: 'url-cross-domain-path',
    suite: 'Normalisasi URL',
    name: 'Menyamakan ekstensi .html dan trailing slash untuk komparasi lintas domain',
    run: () => {
      const p1 = normalizePathForCrossDomain('/docs/hooks-effect.html');
      const p2 = normalizePathForCrossDomain('/docs/hooks-effect/');
      assertCond(p1 === p2, `Path harus identik: ${p1} vs ${p2}`);
    },
  },

  // Suite 2: Mesin Aturan (Domain, Path, Tag, Kategori)
  {
    id: 'rule-domain-wildcard',
    suite: 'Mesin Aturan Sortir',
    name: 'Mencocokkan domain tepat, subdomain, dan pola wildcard (*.domain.com)',
    run: () => {
      assertCond(matchesDomainPattern('docs.github.com', '*.github.com'), 'Subdomain harus cocok');
      assertCond(matchesDomainPattern('github.com', 'github.com, gitlab.com'), 'Multi-domain cocok');
      assertCond(!matchesDomainPattern('evilgithub.com', 'github.com'), 'Domain mirip palsu harus ditolak');
    },
  },
  {
    id: 'rule-path-modes',
    suite: 'Mesin Aturan Sortir',
    name: 'Mendukung mode path prefix, contains, exact, dan glob (*)',
    run: () => {
      assertCond(matchesPathPattern('/docs/api/auth', '/docs/', 'prefix'), 'Prefix gagal');
      assertCond(matchesPathPattern('/org/repo/pull/42', '/*/pull/*', 'glob'), 'Glob gagal');
      assertCond(matchesPathPattern('/pricing', '/pricing', 'exact'), 'Exact gagal');
      assertCond(!matchesPathPattern('/pricing/pro', '/pricing', 'exact'), 'Exact tidak boleh cocok subpath');
    },
  },
  {
    id: 'rule-priority-order',
    suite: 'Mesin Aturan Sortir',
    name: 'Memilih aturan berdasarkan prioritas tertinggi (angka terkecil)',
    run: () => {
      const bm: BookmarkItem = {
        id: 'test-1',
        title: 'PR #12',
        url: 'https://github.com/org/repo/pull/12',
        folderId: 'folder-inbox',
        tags: ['riset'],
        category: 'Keuangan',
        dateAdded: Date.now(),
      };
      const matched = findMatchingRule(bm, SEED_RULES);
      assertCond(matched?.id === 'rule-gh-pr', `Harusnya cocok rule-gh-pr, dapat ${matched?.id}`);
    },
  },
  {
    id: 'rule-tag-and-category',
    suite: 'Mesin Aturan Sortir',
    name: 'Mengarahkan bookmark berdasarkan aturan tag dan kategori kustom',
    run: () => {
      const bmTag: BookmarkItem = {
        id: 't-tag',
        title: 'Catatan Keamanan',
        url: 'https://catatan-lokal.id/artikel/enkripsi',
        folderId: 'folder-inbox',
        tags: ['keamanan'],
        category: '',
        dateAdded: Date.now(),
      };
      const bmCat: BookmarkItem = {
        id: 't-cat',
        title: 'Laporan Pajak',
        url: 'https://pajak.go.id/layanan/spt',
        folderId: 'folder-inbox',
        tags: [],
        category: 'Keuangan',
        dateAdded: Date.now(),
      };
      assertCond(
        findMatchingRule(bmTag, SEED_RULES)?.targetFolderPath === 'Riset & Artikel',
        'Aturan tag gagal',
      );
      assertCond(
        findMatchingRule(bmCat, SEED_RULES)?.targetFolderPath === 'Keuangan & Belanja',
        'Aturan kategori gagal',
      );
    },
  },
  {
    id: 'rule-disabled-skipped',
    suite: 'Mesin Aturan Sortir',
    name: 'Mengabaikan aturan yang dinonaktifkan',
    run: () => {
      const disabledRules: SortRule[] = SEED_RULES.map((r) => ({ ...r, enabled: false }));
      const matched = findMatchingRule(SEED_BOOKMARKS[0], disabledRules);
      assertCond(matched === null, 'Aturan nonaktif tidak boleh mencocokkan bookmark');
    },
  },

  // Suite 3: Deteksi Duplikat Cerdas
  {
    id: 'dup-exact-tracking',
    suite: 'Deteksi Duplikat',
    name: 'Mendeteksi duplikat URL persis meskipun memiliki parameter utm_*',
    run: () => {
      const groups = detectDuplicates(SEED_BOOKMARKS, {
        stripTrackingParams: true,
        minPathSegmentsForCrossDomain: 2,
        domainAliases: SEED_DOMAIN_ALIASES,
      });
      const exactGroup = groups.find((g) => g.reason === 'exact_canonical');
      assertCond(Boolean(exactGroup), 'Harus menemukan grup duplikat URL kanonis');
      assertCond(exactGroup!.items.length === 2, 'Grup MDN harus berisi 2 item');
    },
  },
  {
    id: 'dup-domain-alias',
    suite: 'Deteksi Duplikat',
    name: 'Mendeteksi duplikat migrasi domain (twitter.com -> x.com & reactjs.org -> react.dev)',
    run: () => {
      const groups = detectDuplicates(SEED_BOOKMARKS, {
        stripTrackingParams: true,
        minPathSegmentsForCrossDomain: 2,
        domainAliases: SEED_DOMAIN_ALIASES,
      });
      const aliasGroups = groups.filter((g) => g.reason === 'domain_alias_path');
      assertCond(aliasGroups.length >= 3, `Harus menemukan minimal 3 grup migrasi domain, dapat ${aliasGroups.length}`);
    },
  },
  {
    id: 'dup-cross-domain-heuristic',
    suite: 'Deteksi Duplikat',
    name: 'Mendeteksi duplikat path identik di domain berbeda tanpa alias terdaftar',
    run: () => {
      const groups = detectDuplicates(SEED_BOOKMARKS, {
        stripTrackingParams: true,
        minPathSegmentsForCrossDomain: 2,
        domainAliases: SEED_DOMAIN_ALIASES,
      });
      const crossGroup = groups.find((g) => g.reason === 'cross_domain_same_path');
      assertCond(Boolean(crossGroup), 'Harus menemukan duplikat path lintas domain');
      assertCond(
        crossGroup!.sharedKey.includes('zero-telemetry-extension-guide'),
        'Path duplikat tidak sesuai',
      );
    },
  },
  {
    id: 'dup-no-root-false-positive',
    suite: 'Deteksi Duplikat',
    name: 'Tidak salah mendeteksi halaman root (/) atau /pricing di domain berbeda sebagai duplikat',
    run: () => {
      const safeItems: BookmarkItem[] = [
        { id: 's1', title: 'A', url: 'https://alpha.id/', folderId: 'f1', tags: [], category: '', dateAdded: 1 },
        { id: 's2', title: 'B', url: 'https://beta.id/', folderId: 'f1', tags: [], category: '', dateAdded: 2 },
        { id: 's3', title: 'C', url: 'https://alpha.id/pricing', folderId: 'f1', tags: [], category: '', dateAdded: 3 },
        { id: 's4', title: 'D', url: 'https://beta.id/pricing', folderId: 'f1', tags: [], category: '', dateAdded: 4 },
      ];
      const groups = detectDuplicates(safeItems, {
        stripTrackingParams: true,
        minPathSegmentsForCrossDomain: 2,
        domainAliases: [],
      });
      assertCond(groups.length === 0, `Tidak boleh ada false positive, ditemukan ${groups.length}`);
    },
  },

  // Suite 4: Simulasi Chrome/Brave API (Manual Confirm, Auto-Sort, Undo)
  {
    id: 'chrome-manual-dryrun-undo',
    suite: 'Simulasi API Chrome/Brave',
    name: 'Pratinjau sortir manual, eksekusi selektif, dan urungkan (Undo) ke folder semula',
    run: () => {
      const initialState = { folders: SEED_FOLDERS, bookmarks: SEED_BOOKMARKS };
      const plan = buildSortPlan(initialState.bookmarks, initialState.folders, SEED_RULES);
      assertCond(plan.moves.length >= 4, 'Pratinjau harus menemukan bookmark yang perlu disortir');

      const selectedIds = new Set([plan.moves[0].bookmarkId]);
      const originalFolderId = plan.moves[0].fromFolderId;
      const { nextState, historyEntry, appliedCount } = applySortPlanMoves(
        initialState,
        plan,
        selectedIds,
        'manual',
      );
      assertCond(appliedCount === 1, 'Hanya 1 bookmark terpilih yang boleh dipindahkan');
      assertCond(historyEntry !== null, 'Riwayat undo harus dibuat');

      const movedBm = nextState.bookmarks.find((b) => b.id === plan.moves[0].bookmarkId)!;
      assertCond(movedBm.folderId !== originalFolderId, 'Folder bookmark harus berpindah');

      const restored = undoSortHistory(nextState, historyEntry!);
      const restoredBm = restored.bookmarks.find((b) => b.id === plan.moves[0].bookmarkId)!;
      assertCond(restoredBm.folderId === originalFolderId, 'Undo harus mengembalikan folder asal');
    },
  },
  {
    id: 'chrome-autosort-oncreated',
    suite: 'Simulasi API Chrome/Brave',
    name: 'Listener chrome.bookmarks.onCreated otomatis memindahkan bookmark saat mode otomatis aktif',
    run: async () => {
      const runtime = new MockChromeExtensionRuntime({
        folders: SEED_FOLDERS,
        bookmarks: [],
      });
      await runtime.storageLocal.set({ autoSortOnCreate: true });

      runtime.bookmarks.onCreated.addListener(async (id, bm) => {
        const stored = await runtime.storageLocal.get(['autoSortOnCreate']);
        if (!stored.autoSortOnCreate) return;
        const matched = findMatchingRule(bm, SEED_RULES);
        if (matched) {
          await runtime.bookmarks.move(id, matched.targetFolderPath);
        }
      });

      const created = await runtime.bookmarks.create({
        title: 'PR #99: Fitur Baru',
        url: 'https://github.com/tim/app/pull/99',
        folderId: 'folder-inbox',
        tags: [],
        category: '',
      });
      // Wait microtask queue for async listener
      await new Promise((resolve) => setTimeout(resolve, 0));

      const updated = runtime.state.bookmarks.find((b) => b.id === created.id)!;
      assertCond(
        updated.folderId === 'folder-dev-pr',
        `Bookmark harus otomatis dipindah ke folder-dev-pr, dapat ${updated.folderId}`,
      );
    },
  },
  {
    id: 'chrome-manual-mode-keeps-inbox',
    suite: 'Simulasi API Chrome/Brave',
    name: 'Saat mode otomatis mati, bookmark baru tetap berada di Inbox menunggu sortir manual',
    run: () => {
      const outcome = createBookmarkWithAutoSort(
        { folders: SEED_FOLDERS, bookmarks: SEED_BOOKMARKS },
        {
          title: 'PR #777',
          url: 'https://github.com/tim/app/pull/777',
          folderId: 'folder-inbox',
          tags: [],
          category: '',
        },
        SEED_RULES,
        { ...SEED_SETTINGS, autoSortOnCreate: false },
      );
      assertCond(outcome.autoSortedByRule === null, 'Tidak boleh auto-sort saat toggle mati');
      assertCond(outcome.created.folderId === 'folder-inbox', 'Harus tetap di Inbox Bookmark');
    },
  },

  // Suite 5: Ekspor / Impor & Keamanan Privasi
  {
    id: 'io-roundtrip-export-import',
    suite: 'Ekspor, Impor & Keamanan',
    name: 'Siklus ekspor dan impor aturan JSON mempertahankan seluruh aturan dan pengaturan',
    run: () => {
      const json = serializeRulesExport({
        rules: SEED_RULES,
        categories: SEED_CATEGORIES,
        tags: SEED_TAGS,
        domainAliases: SEED_DOMAIN_ALIASES,
        settings: SEED_SETTINGS,
      });
      const parsed = validateAndParseRulesImport(json);
      assertCond(parsed.ok && Boolean(parsed.payload), `Impor valid gagal: ${parsed.error}`);
      assertCond(parsed.payload!.rules.length === SEED_RULES.length, 'Jumlah aturan harus utuh');
      assertCond(
        parsed.payload!.domainAliases.length === SEED_DOMAIN_ALIASES.length,
        'Alias domain harus utuh',
      );
    },
  },
  {
    id: 'io-reject-malformed-and-proto',
    suite: 'Ekspor, Impor & Keamanan',
    name: 'Menolak JSON rusak, skema tidak cocok, dan payload prototype pollution (__proto__)',
    run: () => {
      assertCond(!validateAndParseRulesImport('{ rusak').ok, 'JSON rusak harus ditolak');
      assertCond(
        !validateAndParseRulesImport('{"app":"other","schemaVersion":99,"rules":[]}').ok,
        'Skema tidak dikenal harus ditolak',
      );
      assertCond(
        !validateAndParseRulesImport(
          '{"app":"bookmark-rules-extension","schemaVersion":1,"rules":[],"__proto__":{"admin":true}}',
        ).ok,
        'Kunci __proto__ harus ditolak',
      );
    },
  },
  {
    id: 'security-manifest-privacy-audit',
    suite: 'Ekspor, Impor & Keamanan',
    name: 'Audit Manifest V3 memastikan izin minimal dan zero-network CSP (tanpa pelacakan)',
    run: () => {
      const checks = auditExtensionManifest();
      const failed = checks.filter((c) => !c.passed);
      assertCond(
        failed.length === 0,
        `Audit privasi gagal: ${failed.map((f) => f.label).join(', ')}`,
      );
    },
  },
  {
    id: 'package-zip-builder',
    suite: 'Ekspor, Impor & Keamanan',
    name: 'Generator paket ekstensi menghasilkan arsip ZIP valid dengan signature PK\\x03\\x04',
    run: () => {
      const files = buildExtensionPackageFiles({
        rules: SEED_RULES,
        categories: SEED_CATEGORIES,
        tags: SEED_TAGS,
        domainAliases: SEED_DOMAIN_ALIASES,
        settings: SEED_SETTINGS,
      });
      const zip = buildZipArchive(files);
      assertCond(zip.length > 500, 'Ukuran ZIP terlalu kecil');
      assertCond(
        zip[0] === 0x50 && zip[1] === 0x4b && zip[2] === 0x03 && zip[3] === 0x04,
        'Header lokal ZIP tidak valid',
      );
    },
  },
];

export async function runExtensionTestSuite(): Promise<TestCaseResult[]> {
  const results: TestCaseResult[] = [];
  for (const def of EXTENSION_TEST_DEFINITIONS) {
    const start = performance.now();
    try {
      await def.run();
      results.push({
        id: def.id,
        suite: def.suite,
        name: def.name,
        passed: true,
        durationMs: Math.max(0.1, Number((performance.now() - start).toFixed(2))),
        detail: 'Lulus semua asersi',
      });
    } catch (err) {
      results.push({
        id: def.id,
        suite: def.suite,
        name: def.name,
        passed: false,
        durationMs: Math.max(0.1, Number((performance.now() - start).toFixed(2))),
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return results;
}
