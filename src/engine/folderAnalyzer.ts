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
  proposals: FolderRuleProposal[];
}

const GENERIC_PATH_SEGMENTS = new Set([
  'en',
  'en-us',
  'id',
  'www',
  'index',
  'home',
  'page',
  'p',
  'v1',
  'v2',
]);

const STOPWORDS = new Set([
  'dan',
  'atau',
  'yang',
  'untuk',
  'dari',
  'pada',
  'dengan',
  'dalam',
  'cara',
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
]);

function getRootDomain(hostname: string): string {
  const parts = hostname.toLowerCase().replace(/^www\./, '').split('.').filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  const lastTwo = parts.slice(-2).join('.');
  // Keep 3 labels for common ccTLD second-level domains (.co.id, .go.id, .ac.id, .co.uk)
  if (/^(co|go|ac|or|sch)\.(id|uk|jp|au)$/.test(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return lastTwo;
}

function extractFirstPathSegment(pathname: string): string | null {
  const segments = pathname
    .toLowerCase()
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);
  if (segments.length === 0) return null;
  const first = segments[0];
  if (first.length < 2 || GENERIC_PATH_SEGMENTS.has(first)) return null;
  if (/^\d+$/.test(first)) return null;
  return `/${first}`;
}

function extractTitleTokens(title: string): string[] {
  return Array.from(
    new Set(
      title
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, ' ')
        .split(/\s+/)
        .map((w) => w.trim())
        .filter((w) => w.length >= 4 && !STOPWORDS.has(w) && !/^\d+$/.test(w)),
    ),
  );
}

/**
 * Analyzes organic user-organized bookmark folders and proposes ready-to-activate
 * Bookmark Rules based on recurring domains, path prefixes, tags, categories, or title keywords.
 */
export function analyzeNaturalFolders(params: {
  folders: BookmarkFolder[];
  bookmarks: BookmarkItem[];
  existingRules: SortRule[];
  inboxFolderId: string;
}): FolderAnalysisResult {
  const { folders, bookmarks, existingRules, inboxFolderId } = params;
  const bookmarksByFolder = new Map<string, BookmarkItem[]>();

  for (const bm of bookmarks) {
    if (bm.folderId === inboxFolderId) continue;
    const list = bookmarksByFolder.get(bm.folderId) ?? [];
    list.push(bm);
    bookmarksByFolder.set(bm.folderId, list);
  }

  let analyzedFolders = 0;
  let alreadyCoveredFolders = 0;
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

    // Also skip if an enabled rule already explicitly targets this exact folder and covers >= 70%
    const coveredRatio = (items.length - uncoveredItems.length) / items.length;
    if (coveredRatio >= 0.7 && uncoveredItems.length < 2) {
      alreadyCoveredFolders++;
      continue;
    }

    const workingItems = uncoveredItems.length >= 2 ? uncoveredItems : items;
    const parsedItems = workingItems
      .map((bm) => ({ bm, parsed: parseAndNormalizeUrl(bm.url) }))
      .filter((entry) => entry.parsed.valid);

    if (parsedItems.length === 0) continue;

    // 1. Analyze domains & root domains
    const exactHostCounts = new Map<string, number>();
    const rootDomainHosts = new Map<string, Set<string>>();
    const pathSegmentCounts = new Map<string, number>();
    const tagCounts = new Map<string, number>();
    const categoryCounts = new Map<string, number>();
    const titleTokenCounts = new Map<string, number>();

    for (const { bm, parsed } of parsedItems) {
      exactHostCounts.set(parsed.hostname, (exactHostCounts.get(parsed.hostname) ?? 0) + 1);
      const root = getRootDomain(parsed.hostname);
      const set = rootDomainHosts.get(root) ?? new Set<string>();
      set.add(parsed.hostname);
      rootDomainHosts.set(root, set);

      const seg = extractFirstPathSegment(parsed.pathname);
      if (seg) pathSegmentCounts.set(seg, (pathSegmentCounts.get(seg) ?? 0) + 1);

      for (const tag of bm.tags) {
        const clean = tag.trim().toLowerCase();
        if (clean) tagCounts.set(clean, (tagCounts.get(clean) ?? 0) + 1);
      }
      if (bm.category.trim()) {
        const cat = bm.category.trim();
        categoryCounts.set(cat, (categoryCounts.get(cat) ?? 0) + 1);
      }
      for (const tok of extractTitleTokens(bm.title)) {
        titleTokenCounts.set(tok, (titleTokenCounts.get(tok) ?? 0) + 1);
      }
    }

    // Build domain tokens: collapse multiple subdomains of same root into *.root
    const domainCandidates: string[] = [];
    const seenRoots = new Set<string>();
    const sortedHosts = Array.from(exactHostCounts.entries()).sort((a, b) => b[1] - a[1]);

    for (const [host] of sortedHosts) {
      const root = getRootDomain(host);
      const subSet = rootDomainHosts.get(root);
      if (subSet && subSet.size >= 2) {
        if (!seenRoots.has(root)) {
          domainCandidates.push(`*.${root}`);
          seenRoots.add(root);
        }
      } else {
        domainCandidates.push(host);
      }
    }

    // Determine dominant path prefix (>= 60% of bookmarks)
    const sortedPaths = Array.from(pathSegmentCounts.entries()).sort((a, b) => b[1] - a[1]);
    const topPath = sortedPaths[0];
    const topPathRatio = topPath ? topPath[1] / parsedItems.length : 0;
    const dominantPath =
      topPath && topPath[1] >= Math.ceil(parsedItems.length * 0.6) ? topPath[0] : '';

    // Determine dominant category (>= 65% of bookmarks)
    const sortedCats = Array.from(categoryCounts.entries()).sort((a, b) => b[1] - a[1]);
    const topCat = sortedCats[0];
    const dominantCategory =
      topCat && topCat[1] >= Math.ceil(parsedItems.length * 0.65) ? topCat[0] : '';

    // Determine recurring tags (>= 60% of bookmarks)
    const recurringTags = Array.from(tagCounts.entries())
      .filter(([, count]) => count >= Math.ceil(parsedItems.length * 0.6))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([tag]) => tag);

    // Determine recurring title keywords (>= 60% of bookmarks)
    const recurringTitleTokens = Array.from(titleTokenCounts.entries())
      .filter(([, count]) => count >= Math.ceil(parsedItems.length * 0.6))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([tok]) => tok);

    // Select the cleanest high-signal rule pattern for this natural folder
    let domainPattern = '';
    let pathPattern = '';
    let pathMatchType: RuleMatchType = 'contains';
    let titleKeyword = '';
    let matchTags: string[] = [];
    let matchCategory = '';
    const signals: string[] = [];

    const distinctDomains = domainCandidates.length;
    const domainDiversityRatio = distinctDomains / parsedItems.length;

    if (distinctDomains <= 5 && (distinctDomains <= 3 || domainDiversityRatio <= 0.85)) {
      domainPattern = domainCandidates.slice(0, 5).join(', ');
      signals.push(
        distinctDomains === 1
          ? `100% domain berasal dari ${domainPattern}`
          : `${distinctDomains} domain berulang (${domainPattern})`,
      );
      const shouldAttachPath =
        Boolean(dominantPath) &&
        ((distinctDomains === 1 && topPathRatio >= 0.75) || topPathRatio === 1);
      if (shouldAttachPath) {
        pathPattern = dominantPath;
        pathMatchType = 'prefix';
        signals.push(`Pola path dominan diawali "${dominantPath}"`);
      }
    } else if (recurringTags.length > 0) {
      matchTags = recurringTags;
      signals.push(`Tag berulang: ${recurringTags.map((t) => `#${t}`).join(', ')}`);
      if (dominantPath) {
        pathPattern = dominantPath;
        pathMatchType = 'prefix';
        signals.push(`Path dominan "${dominantPath}"`);
      }
    } else if (dominantCategory) {
      matchCategory = dominantCategory;
      signals.push(`Kategori konsisten: ${dominantCategory}`);
    } else if (dominantPath) {
      pathPattern = dominantPath;
      pathMatchType = 'prefix';
      signals.push(`Path dominan lintas domain: "${dominantPath}"`);
    } else if (recurringTitleTokens.length > 0) {
      titleKeyword = recurringTitleTokens.join(', ');
      signals.push(`Kata kunci judul berulang: ${titleKeyword}`);
    } else {
      // Fallback: top 3 most frequent domains
      domainPattern = domainCandidates.slice(0, 3).join(', ');
      signals.push(`Domain terbanyak di folder: ${domainPattern}`);
    }

    const candidateRule: SortRule = {
      id: `proposal-${folder.id}`,
      name: `Auto: ${folder.name}`,
      enabled: true,
      priority: existingRules.length + proposals.length + 1,
      domainPattern,
      pathPattern,
      pathMatchType,
      titleKeyword,
      matchTags,
      matchCategory,
      targetFolderPath: targetPath,
      assignTags: recurringTags.length > 0 && matchTags.length === 0 ? recurringTags.slice(0, 1) : [],
      assignCategory: dominantCategory && !matchCategory ? dominantCategory : '',
    };

    // Measure actual coverage on bookmarks inside this folder
    const matchedBookmarks = workingItems.filter((bm) =>
      evaluateRuleAgainstBookmark(candidateRule, bm),
    );
    if (matchedBookmarks.length === 0) continue;

    // Pre-validate against existing rules for conflicts
    const draftIssues = validateDraftRule(candidateRule, existingRules);
    const conflictCount = draftIssues.filter((i) => i.severity === 'conflict').length;
    const warningCount = draftIssues.filter((i) => i.severity === 'warning').length;

    const coverageRatio = matchedBookmarks.length / workingItems.length;
    let confidence = Math.round(coverageRatio * 75);
    if (domainPattern && distinctDomains === 1) confidence += 15;
    else if (domainPattern) confidence += 10;
    if (dominantPath) confidence += 8;
    if (workingItems.length >= 3) confidence += 5;
    if (conflictCount > 0) confidence -= 15;
    confidence = Math.max(40, Math.min(98, confidence));

    proposals.push({
      id: candidateRule.id,
      folderId: folder.id,
      folderName: folder.name,
      targetFolderPath: targetPath,
      proposedName: candidateRule.name,
      domainPattern: candidateRule.domainPattern,
      pathPattern: candidateRule.pathPattern,
      pathMatchType: candidateRule.pathMatchType,
      titleKeyword: candidateRule.titleKeyword,
      matchTags: candidateRule.matchTags,
      matchCategory: candidateRule.matchCategory,
      assignTags: candidateRule.assignTags,
      assignCategory: candidateRule.assignCategory,
      confidence,
      matchedCount: matchedBookmarks.length,
      totalInFolder: items.length,
      signals,
      sampleBookmarks: matchedBookmarks.slice(0, 3).map((b) => ({
        id: b.id,
        title: b.title,
        url: b.url,
      })),
      conflictCount,
      warningCount,
    });
  }

  proposals.sort((a, b) => b.confidence - a.confidence || b.matchedCount - a.matchedCount);

  return {
    analyzedFolders,
    alreadyCoveredFolders,
    proposals,
  };
}
