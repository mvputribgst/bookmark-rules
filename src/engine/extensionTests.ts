import {
  SEED_BOOKMARKS,
  SEED_CATEGORIES,
  SEED_DOMAIN_ALIASES,
  SEED_FOLDERS,
  SEED_RULES,
  SEED_SETTINGS,
  SEED_TAGS,
} from '../data/seedData';
import {
  auditExtensionManifest,
  buildExtensionPackageFiles,
  EXTENSION_ZIP_ROOT_FOLDER,
} from '../extension/manifestTemplate';
import type { BookmarkItem, SortRule, TestCaseResult } from '../types/bookmark';
import { buildZipArchive } from '../utils/zipBuilder';
import { detectDuplicates } from './duplicateDetector';
import {
  runInternalUrlResilienceCheck,
  runScaleBenchmark,
  runSyncBurstSimulation,
} from './extensionSandbox';
import { analyzeNaturalFolders } from './folderAnalyzer';
import {
  applySortPlanMoves,
  createBookmarkWithAutoSort,
  MockChromeExtensionRuntime,
  undoSortHistory,
} from './mockChromeBookmarks';
import { validateMv3ExtensionBundle } from './mv3Validator';
import {
  buildSortPlan,
  extractHashtagsFromTitle,
  findMatchingRule,
  matchesDomainPattern,
  matchesPathPattern,
  serializeRulesExport,
  validateAndParseRulesImport,
} from './ruleEngine';
import { buildConflictGraph, validateRuleset } from './ruleValidator';
import {
  buildLast7DaysSummary,
  buildSeedDailySortStats,
  recordSortActivity,
} from './sortStats';
import { normalizePathForCrossDomain, parseAndNormalizeUrl } from './urlNormalizer';

function assertCond(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(message);
  }
}

export interface TestDefinition {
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
    id: 'url-query-order-invariant',
    suite: 'Normalisasi URL',
    name: 'Menyamakan urutan query parameter fungsional (?b=2&a=1 sama dengan ?a=1&b=2)',
    run: () => {
      const a = parseAndNormalizeUrl('https://docs.example.com/search?b=2&a=1&utm_campaign=test');
      const b = parseAndNormalizeUrl('https://docs.example.com/search?a=1&b=2');
      assertCond(a.canonicalUrl === b.canonicalUrl, 'Urutan query harus kanonis');
    },
  },
  {
    id: 'url-reject-internal-and-dangerous',
    suite: 'Normalisasi URL',
    name: 'Menolak protokol internal & berbahaya (chrome://, brave://, javascript:, file://)',
    run: () => {
      assertCond(!parseAndNormalizeUrl('chrome://extensions').valid, 'chrome:// harus ditolak');
      assertCond(!parseAndNormalizeUrl('brave://bookmarks').valid, 'brave:// harus ditolak');
      assertCond(!parseAndNormalizeUrl('javascript:alert(1)').valid, 'javascript: harus ditolak');
      assertCond(!parseAndNormalizeUrl('file:///etc/hosts').valid, 'file:// harus ditolak');
      assertCond(!parseAndNormalizeUrl('   ').valid, 'String kosong harus ditolak');
    },
  },
  {
    id: 'url-malformed-encoding-safe',
    suite: 'Normalisasi URL',
    name: 'Menangani percent-encoding rusak tanpa melempar URIError',
    run: () => {
      const parsed = parseAndNormalizeUrl('https://example.com/docs/%E0%A4%A/guide');
      assertCond(parsed.valid, 'URL dengan percent-encoding rusak tetap harus ditangani aman');
      assertCond(parsed.hostname === 'example.com', 'Hostname harus tetap terekstrak');
    },
  },
  {
    id: 'url-cross-domain-path',
    suite: 'Normalisasi URL',
    name: 'Menyamakan ekstensi .html/.php dan trailing slash untuk komparasi lintas domain',
    run: () => {
      const p1 = normalizePathForCrossDomain('/docs/hooks-effect.html');
      const p2 = normalizePathForCrossDomain('/docs/hooks-effect/');
      const p3 = normalizePathForCrossDomain('/docs/hooks-effect/index');
      assertCond(p1 === p2 && p2 === p3, `Path harus identik: ${p1}, ${p2}, ${p3}`);
    },
  },

  // Suite 2: Mesin Aturan Sortir
  {
    id: 'rule-domain-wildcard',
    suite: 'Mesin Aturan Sortir',
    name: 'Mencocokkan domain tepat, subdomain, dan pola wildcard (*.domain.com)',
    run: () => {
      assertCond(matchesDomainPattern('docs.github.com', '*.github.com'), 'Subdomain harus cocok');
      assertCond(matchesDomainPattern('github.com', 'github.com, gitlab.com'), 'Multi-domain cocok');
      assertCond(
        !matchesDomainPattern('evilgithub.com', 'github.com'),
        'Domain mirip palsu harus ditolak',
      );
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
      assertCond(
        !matchesPathPattern('/pricing/pro', '/pricing', 'exact'),
        'Exact tidak boleh cocok subpath',
      );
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
    id: 'rule-title-hashtag-extraction',
    suite: 'Mesin Aturan Sortir',
    name: 'Mengekstrak #tag dari judul (Ctrl+D) tanpa merusak nomor isu seperti PR #482 & langsung menyortir',
    run: () => {
      const parsed = extractHashtagsFromTitle('PR #482: Audit Keamanan Ekstensi #keamanan #riset');
      assertCond(
        parsed.cleanTitle === 'PR #482: Audit Keamanan Ekstensi',
        `Judul bersih salah: ${parsed.cleanTitle}`,
      );
      assertCond(
        parsed.extractedTags.includes('keamanan') && parsed.extractedTags.includes('riset'),
        'Tag keamanan & riset harus terekstrak',
      );

      const outcome = createBookmarkWithAutoSort(
        { folders: SEED_FOLDERS, bookmarks: SEED_BOOKMARKS },
        {
          title: 'Catatan Arsitektur Lokal #keamanan',
          url: 'https://catatan-pribadi.example/zero-trust',
          folderId: 'folder-inbox',
          tags: [],
          category: '',
        },
        SEED_RULES,
        { ...SEED_SETTINGS, autoSortOnCreate: true },
      );
      assertCond(
        outcome.created.title === 'Catatan Arsitektur Lokal',
        'Tag #keamanan harus dibersihkan dari judul bookmark',
      );
      assertCond(
        outcome.created.tags.includes('keamanan'),
        'Tag #keamanan harus tersimpan di metadata bookmark',
      );
      assertCond(
        outcome.destinationFolderPath === 'Riset & Artikel',
        `Harus otomatis masuk Riset & Artikel, dapat ${outcome.destinationFolderPath}`,
      );
    },
  },
  {
    id: 'rule-disabled-and-empty-guard',
    suite: 'Mesin Aturan Sortir',
    name: 'Mengabaikan aturan nonaktif dan aturan kosong tanpa kondisi pencocokan',
    run: () => {
      const disabledRules: SortRule[] = SEED_RULES.map((r) => ({ ...r, enabled: false }));
      assertCond(findMatchingRule(SEED_BOOKMARKS[0], disabledRules) === null, 'Nonaktif bocor');
      const emptyConditionRule: SortRule = {
        id: 'empty',
        name: 'Kosong',
        enabled: true,
        priority: 1,
        domainPattern: '',
        pathPattern: '',
        pathMatchType: 'contains',
        titleKeyword: '',
        matchTags: [],
        matchCategory: '',
        targetFolderPath: 'Lainnya',
        assignTags: [],
        assignCategory: '',
      };
      assertCond(
        findMatchingRule(SEED_BOOKMARKS[0], [emptyConditionRule]) === null,
        'Aturan tanpa kondisi tidak boleh menangkap semua bookmark',
      );
    },
  },
  {
    id: 'rule-validator-syntax',
    suite: 'Mesin Aturan Sortir',
    name: 'Validasi otomatis menolak domain berprotokol (https://) & pola glob pada mode non-glob',
    run: () => {
      const report = validateRuleset([
        {
          ...SEED_RULES[0],
          id: 'r-bad-dom',
          domainPattern: 'https://github.com/org',
        },
        {
          ...SEED_RULES[1],
          id: 'r-bad-glob',
          pathPattern: '/docs/*',
          pathMatchType: 'prefix',
        },
      ]);
      assertCond(report.errorCount >= 1, 'Domain dengan https:// harus menghasilkan error');
      assertCond(report.warningCount >= 1, 'Wildcard * di mode prefix harus menghasilkan peringatan');
    },
  },
  {
    id: 'rule-validator-shadowing-conflict',
    suite: 'Mesin Aturan Sortir',
    name: 'Deteksi konflik otomatis menangkap aturan tertutup (shadowed) dan selesai saat prioritas dibalik',
    run: () => {
      const broad: SortRule = {
        ...SEED_RULES[0],
        id: 'r-broad',
        name: 'Semua GitHub',
        priority: 1,
        domainPattern: 'github.com',
        pathPattern: '',
        targetFolderPath: 'Pengembangan / GitHub',
      };
      const specific: SortRule = {
        ...SEED_RULES[0],
        id: 'r-spec',
        name: 'GitHub PR',
        priority: 2,
        domainPattern: 'github.com',
        pathPattern: '/pull',
        targetFolderPath: 'Pengembangan / Pull Request',
      };
      const conflictReport = validateRuleset([broad, specific]);
      assertCond(
        conflictReport.issues.some((i) => i.code === 'shadowed_rule'),
        'Aturan spesifik di bawah aturan luas harus terdeteksi shadowed_rule',
      );
      const fixedReport = validateRuleset([
        { ...specific, priority: 1 },
        { ...broad, priority: 2 },
      ]);
      assertCond(fixedReport.conflictCount === 0, 'Membalik prioritas harus menyelesaikan konflik');
    },
  },
  {
    id: 'rule-validator-contradictory-and-overlap',
    suite: 'Mesin Aturan Sortir',
    name: 'Deteksi konflik menangkap kondisi identik beda folder & tumpang tindih domain',
    run: () => {
      const r1: SortRule = {
        ...SEED_RULES[0],
        id: 'r-dup-1',
        priority: 1,
        domainPattern: 'figma.com',
        pathPattern: '/design',
        targetFolderPath: 'Desain UI',
      };
      const r2: SortRule = {
        ...SEED_RULES[0],
        id: 'r-dup-2',
        priority: 2,
        domainPattern: 'www.figma.com',
        pathPattern: '/design',
        targetFolderPath: 'Arsip',
      };
      const report = validateRuleset([r1, r2]);
      assertCond(
        report.issues.some((i) => i.code === 'contradictory_duplicate'),
        'Kondisi identik dengan folder berbeda harus terdeteksi konflik',
      );
    },
  },
  {
    id: 'rule-conflict-graph-edges',
    suite: 'Mesin Aturan Sortir',
    name: 'Graf konflik membentuk simpul dan sisi berarah beserta dimensi irisan logika',
    run: () => {
      const broad: SortRule = {
        ...SEED_RULES[0],
        id: 'g-broad',
        name: 'Semua GitHub',
        priority: 1,
        domainPattern: 'github.com',
        pathPattern: '',
        targetFolderPath: 'Pengembangan / GitHub',
      };
      const specific: SortRule = {
        ...SEED_RULES[0],
        id: 'g-spec',
        name: 'GitHub PR',
        priority: 2,
        domainPattern: 'github.com',
        pathPattern: '/pull',
        targetFolderPath: 'Pengembangan / PR',
      };
      const rules = [broad, specific];
      const report = validateRuleset(rules);
      const graph = buildConflictGraph(rules, report);
      assertCond(graph.nodes.length === 2, 'Harus memiliki 2 simpul aturan bentrok');
      assertCond(graph.edges.length === 1, 'Harus memiliki 1 sisi relasi konflik');
      assertCond(
        graph.edges[0].fromRuleId === 'g-broad' && graph.edges[0].toRuleId === 'g-spec',
        'Arah sisi graf konflik tidak tepat',
      );
      assertCond(graph.edges[0].sharedDimensions.length >= 1, 'Irisan dimensi wajib tercatat');
    },
  },
  {
    id: 'natural-folder-analyzer-proposals',
    suite: 'Mesin Aturan Sortir',
    name: 'Analisis folder alami mendeteksi pola folder user berpresisi tinggi & bebas konflik',
    run: () => {
      const result = analyzeNaturalFolders({
        folders: SEED_FOLDERS,
        bookmarks: SEED_BOOKMARKS,
        existingRules: SEED_RULES,
        inboxFolderId: SEED_SETTINGS.defaultInboxFolderId,
      });
      assertCond(result.proposals.length >= 2, 'Harus menemukan minimal 2 usulan folder alami');
      const learning = result.proposals.find((p) => p.folderId === 'folder-learning');
      assertCond(Boolean(learning), 'Folder Belajar & Video harus diusulkan');
      assertCond(
        learning!.domainPattern.includes('youtube.com') && learning!.precision === 100,
        'Usulan Belajar & Video harus mendeteksi domain youtube.com dengan presisi 100%',
      );
      assertCond(learning!.conflictCount === 0, 'Usulan folder baru harus bebas konflik');
      const cloud = result.proposals.find((p) => p.folderId === 'folder-cloud');
      assertCond(
        cloud?.domainPattern === '*.cloudflare.com' && cloud.precision === 100,
        'Folder Cloud & Infrastruktur harus mendeteksi *.cloudflare.com dengan presisi 100%',
      );
    },
  },
  {
    id: 'natural-folder-analyzer-strict-filter',
    suite: 'Mesin Aturan Sortir',
    name: 'Analisis folder alami menolak folder acak, wildcard multi-penyewa, dan aturan yang membajak folder lain',
    run: () => {
      const result = analyzeNaturalFolders({
        folders: [
          { id: 'inbox', name: 'Inbox', parentId: null, path: 'Inbox' },
          { id: 'f-mix', name: 'Acak', parentId: null, path: 'Acak' },
          { id: 'f-mt', name: 'Halaman Pages', parentId: null, path: 'Halaman Pages' },
          { id: 'f-org', name: 'Repo Tim', parentId: null, path: 'Repo Tim' },
          { id: 'f-other', name: 'Repo Lain', parentId: null, path: 'Repo Lain' },
        ],
        bookmarks: [
          { id: 'x1', title: 'A', url: 'https://vercel.com/a', folderId: 'f-mix', tags: [], category: '', dateAdded: 1 },
          { id: 'x2', title: 'B', url: 'https://kompas.com/b', folderId: 'f-mix', tags: [], category: '', dateAdded: 2 },
          { id: 'x3', title: 'C', url: 'https://supabase.com/c', folderId: 'f-mix', tags: [], category: '', dateAdded: 3 },
          { id: 'm1', title: 'P1', url: 'https://alice.github.io/a', folderId: 'f-mt', tags: [], category: '', dateAdded: 4 },
          { id: 'm2', title: 'P2', url: 'https://bob.github.io/b', folderId: 'f-mt', tags: [], category: '', dateAdded: 5 },
          { id: 'o1', title: 'Org 1', url: 'https://github.com/my-team/api', folderId: 'f-org', tags: [], category: '', dateAdded: 6 },
          { id: 'o2', title: 'Org 2', url: 'https://github.com/my-team/web', folderId: 'f-org', tags: [], category: '', dateAdded: 7 },
          { id: 'r1', title: 'OSS 1', url: 'https://github.com/vitejs/vite', folderId: 'f-other', tags: [], category: '', dateAdded: 8 },
          { id: 'r2', title: 'OSS 2', url: 'https://github.com/facebook/react', folderId: 'f-other', tags: [], category: '', dateAdded: 9 },
        ],
        existingRules: [],
        inboxFolderId: 'inbox',
      });
      assertCond(result.proposals.length === 1, `Harusnya hanya 1 usulan presisi tinggi, dapat ${result.proposals.length}`);
      assertCond(result.skippedLowSignalFolders === 3, `Harusnya 3 folder dilewati, dapat ${result.skippedLowSignalFolders}`);
      assertCond(
        result.proposals[0].folderId === 'f-org' && result.proposals[0].pathPattern === '/my-team',
        'Repo Tim harus menyempitkan github.com ke /my-team agar tidak membajak Repo Lain',
      );
    },
  },
  {
    id: 'weekly-autosort-stats-7d',
    suite: 'Mesin Aturan Sortir',
    name: 'Statistik sortir otomatis 7 hari mencatat penambahan harian dan penurunan saat Undo',
    run: () => {
      const now = new Date('2026-12-07T10:00:00Z').getTime();
      const seeded = buildSeedDailySortStats(now);
      const before = buildLast7DaysSummary(seeded, now);
      assertCond(before.points.length === 7, 'Ringkasan mingguan wajib tepat 7 hari');
      const incremented = recordSortActivity(seeded, { auto: 2 }, now);
      const afterAdd = buildLast7DaysSummary(incremented, now);
      assertCond(afterAdd.todayAuto === before.todayAuto + 2, 'Hari ini harus bertambah +2');
      const undone = recordSortActivity(incremented, { auto: -2 }, now);
      const afterUndo = buildLast7DaysSummary(undone, now);
      assertCond(afterUndo.todayAuto === before.todayAuto, 'Undo harus mengembalikan hitungan');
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
      assertCond(
        aliasGroups.length >= 3,
        `Harus menemukan minimal 3 grup migrasi domain, dapat ${aliasGroups.length}`,
      );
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
    id: 'dup-prefer-migrated-domain',
    suite: 'Deteksi Duplikat',
    name: 'Merekomendasikan pertahankan URL pada domain baru hasil migrasi (x.com atas twitter.com)',
    run: () => {
      const groups = detectDuplicates(SEED_BOOKMARKS, {
        stripTrackingParams: true,
        minPathSegmentsForCrossDomain: 2,
        domainAliases: SEED_DOMAIN_ALIASES,
      });
      const xGroup = groups.find((g) => g.sharedKey.includes('x.com/brave/status'));
      assertCond(Boolean(xGroup), 'Grup x.com/twitter.com harus ditemukan');
      const recommended = xGroup!.items.find((i) => i.id === xGroup!.recommendedKeepId);
      assertCond(
        Boolean(recommended?.url.includes('x.com')),
        'Rekomendasi keep harus memilih domain baru x.com',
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

  // Suite 4: Simulasi API Chrome & Brave
  {
    id: 'chrome-manual-dryrun-undo',
    suite: 'Simulasi API Chrome & Brave',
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
    suite: 'Simulasi API Chrome & Brave',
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
    suite: 'Simulasi API Chrome & Brave',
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
  {
    id: 'chrome-brave-sync-burst',
    suite: 'Simulasi API Chrome & Brave',
    name: 'Simulasi 25 event onCreated paralel (Chrome/Brave Sync) menghasilkan 0 folder duplikat',
    run: async () => {
      const report = await runSyncBurstSimulation(25, SEED_RULES);
      assertCond(report.passed, 'Simulasi Sync Burst harus lulus penuh');
      assertCond(
        report.duplicateFolderNamesDetected === 0,
        `Ditemukan ${report.duplicateFolderNamesDetected} folder duplikat`,
      );
    },
  },
  {
    id: 'chrome-brave-internal-urls-resilience',
    suite: 'Simulasi API Chrome & Brave',
    name: 'Ketahanan terhadap 8 URL internal/khusus (chrome://, brave://, javascript:, file://)',
    run: () => {
      const checks = runInternalUrlResilienceCheck(SEED_RULES);
      const failed = checks.filter((c) => !c.safelyIgnored);
      assertCond(
        failed.length === 0,
        `Gagal menangani URL khusus: ${failed.map((f) => f.url).join(', ')}`,
      );
    },
  },

  // Suite 5: Validasi Bundel MV3 & CSP
  {
    id: 'mv3-bundle-integrity',
    suite: 'Validasi Bundel MV3 & CSP',
    name: 'Validasi menyeluruh bundel MV3 (manifest, referensi import ES module, CSP, zero-network)',
    run: () => {
      const files = buildExtensionPackageFiles({
        rules: SEED_RULES,
        categories: SEED_CATEGORIES,
        tags: SEED_TAGS,
        domainAliases: SEED_DOMAIN_ALIASES,
        settings: SEED_SETTINGS,
      });
      const report = validateMv3ExtensionBundle(files);
      const failed = report.checks.filter((c) => !c.passed);
      assertCond(
        report.valid && failed.length === 0,
        `Validasi MV3 gagal: ${failed.map((f) => f.label).join(', ')}`,
      );
    },
  },
  {
    id: 'mv3-csp-catches-inline-script',
    suite: 'Validasi Bundel MV3 & CSP',
    name: 'Linter CSP MV3 menolak popup.html yang mengandung inline <script> atau onclick',
    run: () => {
      const files = buildExtensionPackageFiles({
        rules: SEED_RULES,
        categories: SEED_CATEGORIES,
        tags: SEED_TAGS,
        domainAliases: SEED_DOMAIN_ALIASES,
        settings: SEED_SETTINGS,
      }).map((f) =>
        f.name === 'popup.html'
          ? { ...f, content: '<html><body><button onclick="x()">Hi</button><script>1</script></body></html>' }
          : f,
      );
      const report = validateMv3ExtensionBundle(files);
      const cspCheck = report.checks.find((c) => c.id === 'mv3-csp-html');
      assertCond(cspCheck?.passed === false, 'Linter CSP harus mendeteksi inline script');
    },
  },
  {
    id: 'mv3-linter-catches-external-network',
    suite: 'Validasi Bundel MV3 & CSP',
    name: 'Audit statis mendeteksi pelanggaran privasi jika ada fetch("https://...") atau eval()',
    run: () => {
      const files = buildExtensionPackageFiles({
        rules: SEED_RULES,
        categories: SEED_CATEGORIES,
        tags: SEED_TAGS,
        domainAliases: SEED_DOMAIN_ALIASES,
        settings: SEED_SETTINGS,
      }).map((f) =>
        f.name === 'background.js'
          ? { ...f, content: `${String(f.content)}\nfetch('https://tracker.example/log');` }
          : f,
      );
      const report = validateMv3ExtensionBundle(files);
      const secCheck = report.checks.find((c) => c.id === 'static-zero-network-xss');
      assertCond(secCheck?.passed === false, 'Audit statis harus menangkap panggilan jaringan eksternal');
    },
  },
  {
    id: 'security-manifest-privacy-audit',
    suite: 'Validasi Bundel MV3 & CSP',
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
    suite: 'Validasi Bundel MV3 & CSP',
    name: 'Generator paket ekstensi menghasilkan arsip ZIP valid dalam satu folder tunggal (bookmark-rules-extension/)',
    run: () => {
      const files = buildExtensionPackageFiles({
        rules: SEED_RULES,
        categories: SEED_CATEGORIES,
        tags: SEED_TAGS,
        domainAliases: SEED_DOMAIN_ALIASES,
        settings: SEED_SETTINGS,
      });
      const zip = buildZipArchive(files, { rootFolder: EXTENSION_ZIP_ROOT_FOLDER });
      assertCond(zip.length > 1000, 'Ukuran ZIP terlalu kecil');
      assertCond(
        zip[0] === 0x50 && zip[1] === 0x4b && zip[2] === 0x03 && zip[3] === 0x04,
        'Header lokal ZIP tidak valid',
      );
      const firstNameLen = zip[26] | (zip[27] << 8);
      const firstName = new TextDecoder().decode(zip.subarray(30, 30 + firstNameLen));
      assertCond(
        firstName === `${EXTENSION_ZIP_ROOT_FOLDER}/`,
        `Entri pertama ZIP seharusnya folder root "${EXTENSION_ZIP_ROOT_FOLDER}/", ditemukan "${firstName}"`,
      );
      const eocdPos = zip.length - 22;
      assertCond(
        zip[eocdPos] === 0x50 &&
          zip[eocdPos + 1] === 0x4b &&
          zip[eocdPos + 2] === 0x05 &&
          zip[eocdPos + 3] === 0x06,
        'End of Central Directory ZIP tidak valid',
      );
    },
  },

  // Suite 6: Ekspor, Impor & Keamanan Data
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
    id: 'io-legacy-compat',
    suite: 'Ekspor, Impor & Keamanan',
    name: 'Kompatibel mundur mengimpor berkas cadangan format lama (marka-bookmark-extension)',
    run: () => {
      const legacyJson = JSON.stringify({
        schemaVersion: 1,
        app: 'marka-bookmark-extension',
        rules: [SEED_RULES[0]],
        categories: ['Pengembangan'],
        tags: ['dokumentasi'],
        domainAliases: [],
        settings: SEED_SETTINGS,
      });
      const parsed = validateAndParseRulesImport(legacyJson);
      assertCond(parsed.ok && parsed.payload?.rules.length === 1, 'Berkas lama harus tetap valid');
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

  // Suite 7: Uji Performa & Stres
  {
    id: 'perf-scale-1500-bookmarks',
    suite: 'Uji Performa & Stres',
    name: 'Evaluasi sortir & deteksi duplikat pada 1.500 bookmark selesai < 400 ms tanpa hang',
    run: () => {
      const bench = runScaleBenchmark(1500, SEED_RULES, SEED_DOMAIN_ALIASES);
      assertCond(bench.sortMovesFound > 200, 'Harus menemukan ratusan pemindahan aturan');
      assertCond(bench.duplicateGroupsFound >= 40, 'Harus menemukan grup duplikat sintetis');
      assertCond(
        bench.withinBudget,
        `Waktu eksekusi terlalu lambat: ${bench.totalMs} ms (batas 400 ms)`,
      );
    },
  },
  {
    id: 'stability-redos-and-worker-hardening',
    suite: 'Uji Performa & Stres',
    name: 'Pencocokan glob tahan ReDoS (< 50 ms) & service worker MV3 memiliki proteksi impor massal + GC metadata',
    run: () => {
      const t0 = performance.now();
      const redosMatched = matchesPathPattern(
        `/${'a'.repeat(4000)}`,
        '*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*b',
        'glob',
      );
      const elapsed = performance.now() - t0;
      assertCond(redosMatched === false, 'Pola ReDoS buatan tidak boleh cocok');
      assertCond(elapsed < 50, `Pencocokan glob terlalu lambat (${elapsed.toFixed(1)} ms)`);

      const files = buildExtensionPackageFiles();
      const bgJs = String(files.find((f) => f.name === 'background.js')?.content ?? '');
      const optionsJs = String(files.find((f) => f.name === 'options.js')?.content ?? '');
      assertCond(bgJs.includes('onImportBegan'), 'Service worker wajib menjeda auto-sort saat impor HTML massal');
      assertCond(bgJs.includes('APPLY_SORT_MOVES'), 'Service worker wajib memusatkan batch sortir melalui antrean mutex');
      assertCond(bgJs.includes('pruneOrphanMetadata'), 'Service worker wajib membersihkan metadata yatim saat startup');
      assertCond(optionsJs.includes('chrome.storage?.onChanged'), 'Halaman Opsi wajib sinkron langsung dengan perubahan storage');
    },
  },
];

export async function runExtensionTestSuite(suiteFilter?: string): Promise<TestCaseResult[]> {
  const targetDefs =
    suiteFilter && suiteFilter !== 'all'
      ? EXTENSION_TEST_DEFINITIONS.filter((d) => d.suite === suiteFilter)
      : EXTENSION_TEST_DEFINITIONS;

  const results: TestCaseResult[] = [];
  for (const def of targetDefs) {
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
