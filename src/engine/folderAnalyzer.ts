import type {
  BookmarkFolder,
  BookmarkItem,
  FolderRuleProposal,
  RuleMatchType,
  SortRule,
} from '../types/bookmark';
import {
  evaluateRuleAgainstBookmark,
  findMatchingRule,
  normalizeFolderPath,
} from './ruleEngine';
import { validateDraftRule } from './ruleValidator';
import { parseAndNormalizeUrl } from './urlNormalizer';

export interface FolderAnalysisResult {
  analyzedFolders: number;
  alreadyCoveredFolders: number;
  skippedLowSignalFolders: number;
  proposals: FolderRuleProposal[];
}

/**
 * Multi-tenant hosting platforms & mega-portals whose subdomains belong to unrelated
 * tenants or completely different products. Never collapse these into `*.root`.
 */
const MULTI_TENANT_ROOT_DOMAINS = new Set([
  'github.io',
  'gitlab.io',
  'vercel.app',
  'netlify.app',
  'pages.dev',
  'web.app',
  'firebaseapp.com',
  'herokuapp.com',
  'blogspot.com',
  'wordpress.com',
  'medium.com',
  'substack.com',
  'notion.site',
  'wixsite.com',
  'tumblr.com',
  'myshopify.com',
  'amazonaws.com',
  'cloudfront.net',
  'azurewebsites.net',
  'googleapis.com',
  'googleusercontent.com',
  'google.com',
  'yahoo.com',
  'live.com',
  'microsoft.com',
  'apple.com',
  'amazon.com',
  'facebook.com',
  'instagram.com',
  'twitter.com',
  'x.com',
  'reddit.com',
  'linkedin.com',
  'youtube.com',
  'wikipedia.org',
  'fandom.com',
  'readthedocs.io',
  'gitbook.io',
  'carrd.co',
  'bit.ly',
  't.co',
  'tinyurl.com',
  'linktr.ee',
]);

/**
 * Structural/locale/navigation path segments that carry no topical meaning on their own.
 */
const GENERIC_PATH_SEGMENTS = new Set([
  'en',
  'en-us',
  'en-gb',
  'id',
  'id-id',
  'fr',
  'de',
  'es',
  'ja',
  'zh',
  'pt',
  'www',
  'index',
  'home',
  'page',
  'pages',
  'p',
  's',
  'c',
  'r',
  'u',
  'm',
  'i',
  't',
  'q',
  'v1',
  'v2',
  'v3',
  'about',
  'search',
  'login',
  'signin',
  'signup',
  'auth',
  'account',
  'profile',
  'settings',
  'share',
  'app',
  'dashboard',
  'help',
  'support',
  'contact',
  'terms',
  'privacy',
  'tag',
  'tags',
  'category',
  'categories',
  'archive',
  'archives',
  'feed',
  'rss',
]);

/**
 * Broad content-type paths that are meaningful ONLY when scoped to a specific domain
 * (e.g. youtube.com/watch or react.dev/docs), never as domain-less global rules.
 */
const BROAD_CONTENT_PATH_SEGMENTS = new Set([
  'blog',
  'article',
  'articles',
  'post',
  'posts',
  'news',
  'guide',
  'guides',
  'doc',
  'docs',
  'watch',
  'video',
  'videos',
  'wiki',
  'questions',
  'story',
  'stories',
  'note',
  'notes',
  'tutorial',
  'tutorials',
  'learn',
  'course',
  'courses',
  'status',
  'explore',
  'discover',
  'topics',
  'topic',
  'item',
  'items',
  'product',
  'products',
  'view',
  'detail',
  'details',
]);

/**
 * Indonesian + English stopwords and generic web title words that must never become
 * standalone title-keyword rules.
 */
const TITLE_STOPWORDS = new Set([
  // Indonesian function words
  'yang',
  'untuk',
  'dengan',
  'dalam',
  'pada',
  'dari',
  'atau',
  'akan',
  'bisa',
  'dapat',
  'tidak',
  'sudah',
  'belum',
  'juga',
  'lebih',
  'sangat',
  'semua',
  'setiap',
  'lain',
  'lainnya',
  'tentang',
  'seperti',
  'sebagai',
  'adalah',
  'oleh',
  'karena',
  'agar',
  'bagi',
  'serta',
  'namun',
  'tetapi',
  'hanya',
  'cara',
  'buat',
  'membuat',
  'menggunakan',
  'pakai',
  // English function words
  'the',
  'and',
  'for',
  'with',
  'from',
  'your',
  'about',
  'into',
  'how',
  'what',
  'when',
  'where',
  'which',
  'while',
  'this',
  'that',
  'these',
  'those',
  'their',
  'there',
  'them',
  'then',
  'than',
  'have',
  'has',
  'had',
  'will',
  'would',
  'could',
  'should',
  'using',
  'more',
  'less',
  'also',
  'very',
  'just',
  'only',
  'over',
  'under',
  'after',
  'before',
  // Generic web / title noise words
  'guide',
  'guides',
  'panduan',
  'tutorial',
  'artikel',
  'article',
  'articles',
  'video',
  'videos',
  'blog',
  'news',
  'berita',
  'home',
  'beranda',
  'page',
  'halaman',
  'docs',
  'documentation',
  'dokumentasi',
  'official',
  'resmi',
  'index',
  'list',
  'daftar',
  'best',
  'terbaik',
  'free',
  'gratis',
  'online',
  'review',
  'tips',
  'tricks',
  'trik',
  'intro',
  'introduction',
  'pengantar',
  'overview',
  'getting',
  'started',
  'learn',
  'belajar',
  'course',
  'kursus',
  'part',
  'bagian',
  'episode',
  'chapter',
  'update',
  'latest',
  'terbaru',
  'baru',
  'lama',
  'utama',
  'main',
  'link',
  'tautan',
  'site',
  'website',
  'tools',
  'tool',
  'alat',
  'lengkap',
  'dasar',
  'lanjutan',
  'complete',
  'basic',
  'advanced',
  'simple',
  'quick',
  'reference',
  'referensi',
  'notes',
  'catatan',
  'contoh',
  'example',
  'examples',
  'http',
  'https',
]);

const BLOCKING_ISSUE_CODES = new Set([
  'shadowed_rule',
  'contradictory_duplicate',
  'redundant_duplicate',
  'overly_broad_rule',
]);

interface ParsedBookmarkEntry {
  bm: BookmarkItem;
  hostname: string;
  rootDomain: string;
  pathname: string;
  pathSegments: string[];
}

interface CandidateDraft {
  kind:
    | 'domain_path'
    | 'domain_single'
    | 'domain_multi'
    | 'tag'
    | 'category'
    | 'path_only'
    | 'title_only';
  domainPattern: string;
  pathPattern: string;
  pathMatchType: RuleMatchType;
  titleKeyword: string;
  matchTags: string[];
  matchCategory: string;
  signals: string[];
  specificityBonus: number;
  minMatches: number;
  minRecall: number;
  minPrecision: number;
  pathDepth: number;
}

interface EvaluatedCandidate {
  draft: CandidateDraft;
  rule: SortRule;
  matchedBookmarks: BookmarkItem[];
  crossFolderMatchCount: number;
  recall: number;
  precision: number;
  confidence: number;
  conflictCount: number;
  warningCount: number;
}

function getRootDomain(hostname: string): string {
  const parts = hostname.toLowerCase().replace(/^www\./, '').split('.').filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  const lastTwo = parts.slice(-2).join('.');
  // Keep 3 labels for common ccTLD second-level domains (.co.id, .go.id, .ac.id, .co.uk, etc.)
  if (/^(co|go|ac|or|sch|web|my|org|com|net|edu)\.(id|uk|jp|au|sg|nz)$/.test(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return lastTwo;
}

function isSafeWildcardRoot(rootDomain: string): boolean {
  if (!rootDomain || !rootDomain.includes('.')) return false;
  if (MULTI_TENANT_ROOT_DOMAINS.has(rootDomain)) return false;
  // Never wildcard bare ccTLD 2nd-level suffixes like co.id / ac.id
  if (/^(co|go|ac|or|sch|web|my|org|com|net|edu)\.[a-z]{2}$/.test(rootDomain)) return false;
  return true;
}

function splitPathSegments(pathname: string): string[] {
  return pathname
    .toLowerCase()
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);
}

function isMeaningfulPathSegment(segment: string): boolean {
  if (segment.length < 2) return false;
  if (/^\d+$/.test(segment)) return false;
  if (GENERIC_PATH_SEGMENTS.has(segment)) return false;
  return true;
}

/**
 * Extracts valid prefix candidates (depth 1 and depth 2) for domain-scoped rules.
 * For depth 2 (e.g. /r/typescript or /my-org/core), allows a short leading container like /r
 * as long as the 2nd segment is meaningful and non-numeric.
 */
function extractDomainPathPrefixes(segments: string[]): Array<{ prefix: string; depth: number }> {
  const out: Array<{ prefix: string; depth: number }> = [];
  if (segments.length === 0) return out;

  const s1 = segments[0];
  if (isMeaningfulPathSegment(s1)) {
    out.push({ prefix: `/${s1}`, depth: 1 });
  }

  if (segments.length >= 2) {
    const s2 = segments[1];
    const s1UsableInPair =
      s1.length >= 1 &&
      !/^\d+$/.test(s1) &&
      !/^(en|en-us|en-gb|id|id-id|fr|de|es|ja|zh|pt|v1|v2|v3)$/.test(s1);
    const s2Meaningful =
      isMeaningfulPathSegment(s2) &&
      !BROAD_CONTENT_PATH_SEGMENTS.has(s2) &&
      !/^[a-f0-9]{8,}$/i.test(s2);
    if (s1UsableInPair && s2Meaningful) {
      out.push({ prefix: `/${s1}/${s2}`, depth: 2 });
    }
  }

  return out;
}

/**
 * Extracts distinctive path prefixes eligible for cross-domain path-only rules.
 * Strictly forbids generic AND broad content segments (/blog, /docs, /guides, /watch, etc.).
 */
function extractDistinctiveCrossDomainPathPrefixes(
  segments: string[],
): Array<{ prefix: string; depth: number }> {
  const out: Array<{ prefix: string; depth: number }> = [];
  if (segments.length === 0) return out;

  const s1 = segments[0];
  if (isMeaningfulPathSegment(s1) && !BROAD_CONTENT_PATH_SEGMENTS.has(s1) && s1.length >= 3) {
    out.push({ prefix: `/${s1}`, depth: 1 });
  }

  if (segments.length >= 2) {
    const s2 = segments[1];
    const bothMeaningful = isMeaningfulPathSegment(s1) && isMeaningfulPathSegment(s2);
    const atLeastOneSpecific =
      !BROAD_CONTENT_PATH_SEGMENTS.has(s1) || !BROAD_CONTENT_PATH_SEGMENTS.has(s2);
    if (bothMeaningful && atLeastOneSpecific && !/^[a-f0-9]{8,}$/i.test(s2)) {
      out.push({ prefix: `/${s1}/${s2}`, depth: 2 });
    }
  }

  return out;
}

function extractTitleTokens(title: string): string[] {
  return Array.from(
    new Set(
      title
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, ' ')
        .split(/\s+/)
        .map((w) => w.replace(/^-+|-+$/g, ''))
        .filter((w) => {
          if (w.length < 4 || w.length > 32) return false;
          if (/^\d+$/.test(w)) return false;
          if (/^(19|20)\d{2}$/.test(w)) return false;
          if (/^[a-f0-9]{6,}$/.test(w)) return false;
          if (TITLE_STOPWORDS.has(w)) return false;
          return true;
        }),
    ),
  );
}

function matchesSingleDomainUnit(hostname: string, pattern: string): boolean {
  const host = hostname.toLowerCase().replace(/^www\./, '');
  const pat = pattern.toLowerCase().replace(/^www\./, '');
  if (pat.startsWith('*.')) {
    const base = pat.slice(2);
    return host === base || host.endsWith(`.${base}`);
  }
  return host === pat || host.endsWith(`.${pat}`);
}

/**
 * High-precision natural folder analyzer:
 * Discovers genuine unwritten rules from user-organized folders using multi-candidate
 * generation, cross-folder precision checks (anti-hijack), repetition guards, and strict
 * confidence gates. Never fabricates rules for mixed/miscellaneous folders.
 */
export function analyzeNaturalFolders(params: {
  folders: BookmarkFolder[];
  bookmarks: BookmarkItem[];
  existingRules: SortRule[];
  inboxFolderId: string;
}): FolderAnalysisResult {
  const { folders, bookmarks, existingRules, inboxFolderId } = params;
  const bookmarksByFolder = new Map<string, BookmarkItem[]>();
  const organizedBookmarks: BookmarkItem[] = [];

  for (const bm of bookmarks) {
    if (bm.folderId === inboxFolderId) continue;
    const parsed = parseAndNormalizeUrl(bm.url);
    if (!parsed.valid) continue;
    const list = bookmarksByFolder.get(bm.folderId) ?? [];
    list.push(bm);
    bookmarksByFolder.set(bm.folderId, list);
    organizedBookmarks.push(bm);
  }

  let analyzedFolders = 0;
  let alreadyCoveredFolders = 0;
  let skippedLowSignalFolders = 0;
  const proposals: FolderRuleProposal[] = [];

  for (const folder of folders) {
    if (folder.id === inboxFolderId) continue;
    const items = bookmarksByFolder.get(folder.id) ?? [];
    if (items.length < 2) continue;

    analyzedFolders++;
    const targetPath = normalizeFolderPath(folder.path);
    const targetLower = targetPath.toLowerCase();

    // Check how many bookmarks in this folder are already handled by existing active rules
    const uncoveredItems = items.filter((bm) => {
      const matched = findMatchingRule(bm, existingRules);
      if (!matched) return true;
      return normalizeFolderPath(matched.targetFolderPath).toLowerCase() !== targetLower;
    });

    if (uncoveredItems.length === 0) {
      alreadyCoveredFolders++;
      continue;
    }

    const coveredRatio = (items.length - uncoveredItems.length) / items.length;
    if (coveredRatio >= 0.7 && uncoveredItems.length < 2) {
      alreadyCoveredFolders++;
      continue;
    }

    const workingItems = uncoveredItems.length >= 2 ? uncoveredItems : items;
    const parsedEntries: ParsedBookmarkEntry[] = [];
    for (const bm of workingItems) {
      const parsed = parseAndNormalizeUrl(bm.url);
      if (!parsed.valid) continue;
      parsedEntries.push({
        bm,
        hostname: parsed.hostname,
        rootDomain: getRootDomain(parsed.hostname),
        pathname: parsed.pathname,
        pathSegments: splitPathSegments(parsed.pathname),
      });
    }

    if (parsedEntries.length < 2) {
      skippedLowSignalFolders++;
      continue;
    }

    // Bookmarks deliberately organized into OTHER folders (used to compute cross-folder precision)
    const otherFolderBookmarks = organizedBookmarks.filter((bm) => bm.folderId !== folder.id);
    const otherFolderHosts = otherFolderBookmarks.map((bm) => parseAndNormalizeUrl(bm.url).hostname);

    // Aggregate recurring signals inside workingItems
    const exactHostEntries = new Map<string, ParsedBookmarkEntry[]>();
    const rootDomainEntries = new Map<string, ParsedBookmarkEntry[]>();
    const rootDomainSubhosts = new Map<string, Set<string>>();
    const crossDomainPathDomains = new Map<string, { count: number; domains: Set<string>; depth: number }>();
    const tagCounts = new Map<string, number>();
    const categoryCounts = new Map<string, number>();
    const titleTokenCounts = new Map<string, number>();

    for (const entry of parsedEntries) {
      const hostList = exactHostEntries.get(entry.hostname) ?? [];
      hostList.push(entry);
      exactHostEntries.set(entry.hostname, hostList);

      const rootList = rootDomainEntries.get(entry.rootDomain) ?? [];
      rootList.push(entry);
      rootDomainEntries.set(entry.rootDomain, rootList);

      const subSet = rootDomainSubhosts.get(entry.rootDomain) ?? new Set<string>();
      subSet.add(entry.hostname);
      rootDomainSubhosts.set(entry.rootDomain, subSet);

      for (const { prefix, depth } of extractDistinctiveCrossDomainPathPrefixes(entry.pathSegments)) {
        const rec = crossDomainPathDomains.get(prefix) ?? {
          count: 0,
          domains: new Set<string>(),
          depth,
        };
        rec.count++;
        rec.domains.add(entry.hostname);
        crossDomainPathDomains.set(prefix, rec);
      }

      for (const tag of entry.bm.tags) {
        const clean = tag.trim().toLowerCase();
        if (clean) tagCounts.set(clean, (tagCounts.get(clean) ?? 0) + 1);
      }

      if (entry.bm.category.trim()) {
        const cat = entry.bm.category.trim();
        categoryCounts.set(cat, (categoryCounts.get(cat) ?? 0) + 1);
      }

      for (const tok of extractTitleTokens(entry.bm.title)) {
        titleTokenCounts.set(tok, (titleTokenCounts.get(tok) ?? 0) + 1);
      }
    }

    const dominantCategoryEntry = Array.from(categoryCounts.entries()).sort((a, b) => b[1] - a[1])[0];
    const dominantCategory =
      dominantCategoryEntry &&
      dominantCategoryEntry[1] >= 2 &&
      dominantCategoryEntry[1] / parsedEntries.length >= 0.7
        ? dominantCategoryEntry[0]
        : '';

    const dominantTags = Array.from(tagCounts.entries())
      .filter(([, count]) => count >= 2 && count / parsedEntries.length >= 0.6)
      .sort((a, b) => b[1] - a[1]);

    // Build recurring domain units (EVERY unit must genuinely recur >= 2 times!)
    interface DomainUnit {
      pattern: string;
      entries: ParsedBookmarkEntry[];
      isWildcard: boolean;
    }

    const domainUnits: DomainUnit[] = [];
    const coveredByWildcardRoots = new Set<string>();

    // First, detect safe multi-subdomain wildcards (*.root) with >= 2 distinct subdomains
    for (const [root, subSet] of rootDomainSubhosts.entries()) {
      const entries = rootDomainEntries.get(root) ?? [];
      if (subSet.size >= 2 && entries.length >= 2 && isSafeWildcardRoot(root)) {
        domainUnits.push({
          pattern: `*.${root}`,
          entries,
          isWildcard: true,
        });
        coveredByWildcardRoots.add(root);
      }
    }

    // Next, add recurring exact hosts (count >= 2) not already collapsed into a wildcard root
    for (const [host, entries] of exactHostEntries.entries()) {
      if (entries.length < 2) continue;
      const root = getRootDomain(host);
      if (coveredByWildcardRoots.has(root)) continue;
      domainUnits.push({
        pattern: host,
        entries,
        isWildcard: false,
      });
    }

    domainUnits.sort((a, b) => b.entries.length - a.entries.length);

    const candidates: CandidateDraft[] = [];

    // 1. Domain + Specific Path Prefix candidates (depth 1 & depth 2)
    for (const unit of domainUnits) {
      const prefixCounts = new Map<string, { count: number; depth: number }>();
      for (const entry of unit.entries) {
        const seenInEntry = new Set<string>();
        for (const { prefix, depth } of extractDomainPathPrefixes(entry.pathSegments)) {
          if (seenInEntry.has(prefix)) continue;
          seenInEntry.add(prefix);
          const rec = prefixCounts.get(prefix) ?? { count: 0, depth };
          rec.count++;
          prefixCounts.set(prefix, rec);
        }
      }

      for (const [prefix, info] of prefixCounts.entries()) {
        if (info.count < 2) continue;
        // Require the path prefix to represent a solid share of this domain's links in the folder
        if (info.count / unit.entries.length < 0.75) continue;
        const domainPct = Math.round((unit.entries.length / parsedEntries.length) * 100);
        candidates.push({
          kind: 'domain_path',
          domainPattern: unit.pattern,
          pathPattern: prefix,
          pathMatchType: 'prefix',
          titleKeyword: '',
          matchTags: [],
          matchCategory: '',
          signals: [
            unit.isWildcard
              ? `Subdomain berulang ${unit.pattern} (${domainPct}% isi folder)`
              : `Domain berulang ${unit.pattern} (${domainPct}% isi folder)`,
            `Path konsisten diawali "${prefix}"`,
          ],
          specificityBonus: info.depth >= 2 ? 20 : 18,
          minMatches: 2,
          minRecall: 0.6,
          minPrecision: 0.75,
          pathDepth: info.depth,
        });
      }

      // 2. Single recurring domain (exact host or safe *.root)
      const domainPct = Math.round((unit.entries.length / parsedEntries.length) * 100);
      candidates.push({
        kind: 'domain_single',
        domainPattern: unit.pattern,
        pathPattern: '',
        pathMatchType: 'contains',
        titleKeyword: '',
        matchTags: [],
        matchCategory: '',
        signals: [
          unit.isWildcard
            ? `Banyak subdomain konsisten pada ${unit.pattern} (${unit.entries.length}/${parsedEntries.length} bookmark)`
            : `${domainPct}% domain berasal dari ${unit.pattern}`,
        ],
        specificityBonus: 14,
        minMatches: 2,
        minRecall: 0.6,
        minPrecision: 0.75,
        pathDepth: 0,
      });
    }

    // 3. Multi-domain group (up to 3 recurring domains, EACH repeating >= 2 times AND exclusive >= 75%)
    const cleanRecurringUnits = domainUnits.filter((unit) => {
      const otherHits = otherFolderHosts.filter((h) => matchesSingleDomainUnit(h, unit.pattern)).length;
      const unitPrecision = unit.entries.length / (unit.entries.length + otherHits);
      return unitPrecision >= 0.75;
    });

    if (cleanRecurringUnits.length >= 2) {
      const topUnits = cleanRecurringUnits.slice(0, 3);
      const joined = topUnits.map((u) => u.pattern).join(', ');
      candidates.push({
        kind: 'domain_multi',
        domainPattern: joined,
        pathPattern: '',
        pathMatchType: 'contains',
        titleKeyword: '',
        matchTags: [],
        matchCategory: '',
        signals: [
          `${topUnits.length} domain berulang eksklusif (${joined}, masing-masing ≥ 2 bookmark)`,
        ],
        specificityBonus: 11,
        minMatches: 4,
        minRecall: 0.65,
        minPrecision: 0.8,
        pathDepth: 0,
      });
    }

    // 4. Recurring Tag candidates
    for (const [tag, count] of dominantTags.slice(0, 2)) {
      candidates.push({
        kind: 'tag',
        domainPattern: '',
        pathPattern: '',
        pathMatchType: 'contains',
        titleKeyword: '',
        matchTags: [tag],
        matchCategory: '',
        signals: [`Tag #${tag} konsisten (${count}/${parsedEntries.length} bookmark)`],
        specificityBonus: 13,
        minMatches: 2,
        minRecall: 0.6,
        minPrecision: 0.8,
        pathDepth: 0,
      });
    }

    // 5. Consistent Category candidate
    if (dominantCategory) {
      const catCount = categoryCounts.get(dominantCategory) ?? 0;
      candidates.push({
        kind: 'category',
        domainPattern: '',
        pathPattern: '',
        pathMatchType: 'contains',
        titleKeyword: '',
        matchTags: [],
        matchCategory: dominantCategory,
        signals: [`Kategori "${dominantCategory}" konsisten (${catCount}/${parsedEntries.length} bookmark)`],
        specificityBonus: 11,
        minMatches: 2,
        minRecall: 0.7,
        minPrecision: 0.85,
        pathDepth: 0,
      });
    }

    // 6. Distinctive Cross-Domain Path Prefix (strictly non-generic, >= 3 matches across >= 2 domains)
    for (const [prefix, info] of crossDomainPathDomains.entries()) {
      if (info.count < 3 || info.domains.size < 2) continue;
      if (info.count / parsedEntries.length < 0.75) continue;
      candidates.push({
        kind: 'path_only',
        domainPattern: '',
        pathPattern: prefix,
        pathMatchType: 'prefix',
        titleKeyword: '',
        matchTags: [],
        matchCategory: '',
        signals: [
          `Path spesifik "${prefix}" berulang di ${info.domains.size} domain (${info.count}/${parsedEntries.length} bookmark)`,
        ],
        specificityBonus: info.depth >= 2 ? 10 : 8,
        minMatches: 3,
        minRecall: 0.75,
        minPrecision: 0.85,
        pathDepth: info.depth,
      });
    }

    // 7. Distinctive Recurring Title Keyword (single specific token, >= 3 matches, >= 75% recall, >= 85% precision)
    const topTitleTokens = Array.from(titleTokenCounts.entries())
      .filter(([, count]) => count >= 3 && count / parsedEntries.length >= 0.75)
      .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
      .slice(0, 2);

    for (const [token, count] of topTitleTokens) {
      candidates.push({
        kind: 'title_only',
        domainPattern: '',
        pathPattern: '',
        pathMatchType: 'contains',
        titleKeyword: token,
        matchTags: [],
        matchCategory: '',
        signals: [`Kata kunci judul spesifik "${token}" (${count}/${parsedEntries.length} bookmark)`],
        specificityBonus: 8,
        minMatches: 3,
        minRecall: 0.75,
        minPrecision: 0.85,
        pathDepth: 0,
      });
    }

    // Evaluate every candidate against strict Recall, Cross-Folder Precision, Conflict & Confidence gates
    const passing: EvaluatedCandidate[] = [];

    for (const draft of candidates) {
      const candidateRule: SortRule = {
        id: `proposal-${folder.id}`,
        name: `Auto: ${folder.name}`,
        enabled: true,
        priority: existingRules.length + proposals.length + 1,
        domainPattern: draft.domainPattern,
        pathPattern: draft.pathPattern,
        pathMatchType: draft.pathMatchType,
        titleKeyword: draft.titleKeyword,
        matchTags: draft.matchTags,
        matchCategory: draft.matchCategory,
        targetFolderPath: targetPath,
        assignTags:
          dominantTags.length > 0 && draft.matchTags.length === 0 ? [dominantTags[0][0]] : [],
        assignCategory: dominantCategory && !draft.matchCategory ? dominantCategory : '',
      };

      const matchedBookmarks = workingItems.filter((bm) =>
        evaluateRuleAgainstBookmark(candidateRule, bm),
      );
      const inFolderMatched = matchedBookmarks.length;
      if (inFolderMatched < draft.minMatches) continue;

      const recall = inFolderMatched / workingItems.length;
      if (recall < draft.minRecall) continue;

      const crossFolderMatchCount = otherFolderBookmarks.filter((bm) =>
        evaluateRuleAgainstBookmark(candidateRule, bm),
      ).length;
      const precision = inFolderMatched / (inFolderMatched + crossFolderMatchCount);
      if (precision < draft.minPrecision) continue;

      // Small 2-item patterns must be 100% exclusive to this folder (zero leakage)
      if (inFolderMatched === 2 && crossFolderMatchCount > 0) continue;

      const draftIssues = validateDraftRule(candidateRule, existingRules);
      const hasBlockingError = draftIssues.some((i) => i.severity === 'error');
      if (hasBlockingError) continue;

      // Never propose a rule that is shadowed, redundant, overly broad, or contradicts an existing rule
      const hasBlockingIssue = draftIssues.some((i) => BLOCKING_ISSUE_CODES.has(i.code));
      if (hasBlockingIssue) continue;

      const conflictCount = draftIssues.filter((i) => i.severity === 'conflict').length;
      const warningCount = draftIssues.filter((i) => i.severity === 'warning').length;

      const f1 = (2 * precision * recall) / (precision + recall);
      let confidence = Math.round(f1 * 72) + draft.specificityBonus;
      if (inFolderMatched >= 5) confidence += 8;
      else if (inFolderMatched >= 3) confidence += 5;
      confidence -= Math.round((1 - precision) * 25);
      confidence -= conflictCount * 20;
      confidence = Math.max(0, Math.min(98, confidence));

      // Strict minimum confidence gate: reject weak or ambiguous rules
      if (confidence < 65) continue;

      passing.push({
        draft,
        rule: candidateRule,
        matchedBookmarks,
        crossFolderMatchCount,
        recall,
        precision,
        confidence,
        conflictCount,
        warningCount,
      });
    }

    if (passing.length === 0) {
      skippedLowSignalFolders++;
      continue;
    }

    // Select the clearest, highest-precision, highest-confidence candidate for this folder
    passing.sort((a, b) => {
      if (b.confidence !== a.confidence) return b.confidence - a.confidence;
      if (b.precision !== a.precision) return b.precision - a.precision;
      if (b.recall !== a.recall) return b.recall - a.recall;
      if (b.draft.specificityBonus !== a.draft.specificityBonus) {
        return b.draft.specificityBonus - a.draft.specificityBonus;
      }
      return b.draft.pathDepth - a.draft.pathDepth;
    });

    const best = passing[0];
    const precisionPct = Math.round(best.precision * 100);
    const enrichedSignals = [
      ...best.draft.signals,
      best.crossFolderMatchCount === 0
        ? 'Eksklusif di folder ini (0 bentrok folder lain)'
        : `Presisi lintas folder ${precisionPct}% (${best.crossFolderMatchCount} cocok di folder lain)`,
    ];

    proposals.push({
      id: best.rule.id,
      folderId: folder.id,
      folderName: folder.name,
      targetFolderPath: targetPath,
      proposedName: best.rule.name,
      domainPattern: best.rule.domainPattern,
      pathPattern: best.rule.pathPattern,
      pathMatchType: best.rule.pathMatchType,
      titleKeyword: best.rule.titleKeyword,
      matchTags: best.rule.matchTags,
      matchCategory: best.rule.matchCategory,
      assignTags: best.rule.assignTags,
      assignCategory: best.rule.assignCategory,
      confidence: best.confidence,
      precision: precisionPct,
      crossFolderMatchCount: best.crossFolderMatchCount,
      matchedCount: best.matchedBookmarks.length,
      totalInFolder: items.length,
      signals: enrichedSignals,
      sampleBookmarks: best.matchedBookmarks.slice(0, 3).map((b) => ({
        id: b.id,
        title: b.title,
        url: b.url,
      })),
      conflictCount: best.conflictCount,
      warningCount: best.warningCount,
    });
  }

  proposals.sort((a, b) => b.confidence - a.confidence || b.precision - a.precision || b.matchedCount - a.matchedCount);

  return {
    analyzedFolders,
    alreadyCoveredFolders,
    skippedLowSignalFolders,
    proposals,
  };
}
