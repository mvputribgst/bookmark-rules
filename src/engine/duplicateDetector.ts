import type { BookmarkItem, DomainAlias, DuplicateGroup } from '../types/bookmark';
import { normalizePathForCrossDomain, parseAndNormalizeUrl } from './urlNormalizer';

const GENERIC_PATHS = new Set([
  '/',
  '/index',
  '/home',
  '/login',
  '/signin',
  '/signup',
  '/about',
  '/contact',
  '/pricing',
  '/docs',
  '/blog',
  '/search',
  '/settings',
  '/dashboard',
  '/privacy',
  '/terms',
]);

function resolveDomainCanonical(hostname: string, aliases: DomainAlias[]): string {
  const lower = hostname.toLowerCase().replace(/^www\./, '');
  for (const alias of aliases) {
    const from = alias.fromDomain.toLowerCase().replace(/^www\./, '');
    const to = alias.toDomain.toLowerCase().replace(/^www\./, '');
    if (lower === from) return to;
  }
  return lower;
}

function chooseRecommendedKeep(items: BookmarkItem[], aliases: DomainAlias[]): string {
  const targetDomains = new Set(
    aliases.map((a) => a.toDomain.toLowerCase().replace(/^www\./, '')),
  );

  // Prefer bookmark on newer migrated target domain, HTTPS, cleaner URL (no tracking params), more tags, newer date
  const scored = items.map((item) => {
    const parsed = parseAndNormalizeUrl(item.url, false);
    let score = 0;
    if (targetDomains.has(parsed.hostname)) score += 40;
    if (item.url.startsWith('https://')) score += 15;
    if (!item.url.includes('utm_') && !item.url.includes('fbclid')) score += 10;
    score += Math.min(item.tags.length * 4, 12);
    if (item.category) score += 3;
    return { id: item.id, score, dateAdded: item.dateAdded };
  });

  scored.sort((a, b) => (b.score !== a.score ? b.score - a.score : b.dateAdded - a.dateAdded));
  return scored[0]?.id ?? items[0].id;
}

export interface DuplicateScanOptions {
  stripTrackingParams: boolean;
  minPathSegmentsForCrossDomain: number;
  domainAliases: DomainAlias[];
}

export function detectDuplicates(
  bookmarks: BookmarkItem[],
  options: DuplicateScanOptions,
): DuplicateGroup[] {
  const groups: DuplicateGroup[] = [];
  const assignedIds = new Set<string>();

  const parsedMap = new Map(
    bookmarks.map((bm) => [bm.id, parseAndNormalizeUrl(bm.url, options.stripTrackingParams)]),
  );

  // Pass 1: Exact canonical URL duplicates (same domain + same path + same meaningful query)
  const exactBuckets = new Map<string, BookmarkItem[]>();
  for (const bm of bookmarks) {
    const parsed = parsedMap.get(bm.id);
    if (!parsed || !parsed.valid) continue;
    const key = parsed.canonicalUrl;
    const bucket = exactBuckets.get(key) ?? [];
    bucket.push(bm);
    exactBuckets.set(key, bucket);
  }

  for (const [canonicalKey, items] of exactBuckets.entries()) {
    if (items.length < 2) continue;
    items.forEach((i) => assignedIds.add(i.id));
    groups.push({
      id: `dup-exact-${canonicalKey}`,
      reason: 'exact_canonical',
      reasonLabel: 'URL kanonis identik (mengabaikan http/www/parameter pelacak)',
      sharedKey: canonicalKey,
      items,
      recommendedKeepId: chooseRecommendedKeep(items, options.domainAliases),
    });
  }

  // Pass 2: Known Domain Alias + identical normalized path (e.g. twitter.com -> x.com, reactjs.org -> react.dev)
  const aliasBuckets = new Map<string, BookmarkItem[]>();
  for (const bm of bookmarks) {
    if (assignedIds.has(bm.id)) continue;
    const parsed = parsedMap.get(bm.id);
    if (!parsed || !parsed.valid) continue;

    const canonicalDomain = resolveDomainCanonical(parsed.hostname, options.domainAliases);
    const normalizedPath = normalizePathForCrossDomain(parsed.pathname);
    if (normalizedPath === '/') continue;

    const key = `${canonicalDomain}${normalizedPath}`;
    const bucket = aliasBuckets.get(key) ?? [];
    bucket.push(bm);
    aliasBuckets.set(key, bucket);
  }

  for (const [aliasKey, items] of aliasBuckets.entries()) {
    if (items.length < 2) continue;
    // Ensure they actually span different raw domains or extensions
    const uniqueHosts = new Set(items.map((i) => parsedMap.get(i.id)?.hostname ?? ''));
    if (uniqueHosts.size < 2) continue;

    items.forEach((i) => assignedIds.add(i.id));
    groups.push({
      id: `dup-alias-${aliasKey}`,
      reason: 'domain_alias_path',
      reasonLabel: 'Migrasi domain terdaftar dengan path identik',
      sharedKey: aliasKey,
      items,
      recommendedKeepId: chooseRecommendedKeep(items, options.domainAliases),
    });
  }

  // Pass 3: Heuristic cross-domain identical deep path (domain changed without explicit alias)
  const crossDomainBuckets = new Map<string, BookmarkItem[]>();
  const minSegs = Math.max(1, options.minPathSegmentsForCrossDomain);

  for (const bm of bookmarks) {
    if (assignedIds.has(bm.id)) continue;
    const parsed = parsedMap.get(bm.id);
    if (!parsed || !parsed.valid) continue;

    const normalizedPath = normalizePathForCrossDomain(parsed.pathname);
    if (GENERIC_PATHS.has(normalizedPath)) continue;

    const segments = normalizedPath.split('/').filter(Boolean);
    // Require at least minPathSegments and a sufficiently distinctive path length (>= 10 chars)
    if (segments.length < minSegs || normalizedPath.length < 10) continue;

    const bucket = crossDomainBuckets.get(normalizedPath) ?? [];
    bucket.push(bm);
    crossDomainBuckets.set(normalizedPath, bucket);
  }

  for (const [sharedPath, items] of crossDomainBuckets.entries()) {
    if (items.length < 2) continue;
    const uniqueHosts = new Set(items.map((i) => parsedMap.get(i.id)?.hostname ?? ''));
    if (uniqueHosts.size < 2) continue;

    items.forEach((i) => assignedIds.add(i.id));
    groups.push({
      id: `dup-cross-${sharedPath}`,
      reason: 'cross_domain_same_path',
      reasonLabel: 'Path identik di domain berbeda (indikasi perubahan domain)',
      sharedKey: sharedPath,
      items,
      recommendedKeepId: chooseRecommendedKeep(items, options.domainAliases),
    });
  }

  return groups;
}
