import type {
  BookmarkFolder,
  BookmarkItem,
  DomainAlias,
  ExtensionSettings,
  RuleExportPayload,
  RuleMatchType,
  SortPlan,
  SortPlanMove,
  SortRule,
} from '../types/bookmark';
import { parseAndNormalizeUrl } from './urlNormalizer';

export function normalizeFolderPath(folderPath: string): string {
  return folderPath
    .split('/')
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' / ');
}

/**
 * Extracts #tag tokens (requiring at least one letter so issue numbers like "PR #482" are preserved)
 * from a bookmark title and returns the cleaned title alongside normalized lowercase tags.
 */
export function extractHashtagsFromTitle(rawTitle: string): {
  cleanTitle: string;
  extractedTags: string[];
} {
  const input = String(rawTitle || '').trim();
  if (!input) return { cleanTitle: '', extractedTags: [] };

  const tags: string[] = [];
  const seen = new Set<string>();
  const hashtagRe = /(^|\s)#([a-z0-9_-]*[a-z][a-z0-9_-]*)(?=$|\s|[.,;!?])/gi;

  const stripped = input
    .replace(hashtagRe, (full, leadingWs: string, token: string) => {
      const normalized = token.toLowerCase();
      if (normalized.length > 0 && normalized.length <= 32) {
        if (!seen.has(normalized)) {
          seen.add(normalized);
          tags.push(normalized);
        }
        return leadingWs ? ' ' : '';
      }
      return full;
    })
    .replace(/\s{2,}/g, ' ')
    .trim();

  return {
    cleanTitle: stripped || input,
    extractedTags: tags,
  };
}

/**
 * Iterative two-pointer wildcard (*) matcher immune to ReDoS / catastrophic regex backtracking.
 */
export function matchesGlobPattern(pattern: string, value: string): boolean {
  const p = String(pattern || '').toLowerCase();
  const s = String(value || '').toLowerCase();
  let pi = 0;
  let si = 0;
  let starIdx = -1;
  let matchIdx = 0;

  while (si < s.length) {
    if (pi < p.length && p[pi] === s[si]) {
      pi++;
      si++;
    } else if (pi < p.length && p[pi] === '*') {
      starIdx = pi;
      matchIdx = si;
      pi++;
    } else if (starIdx !== -1) {
      pi = starIdx + 1;
      matchIdx++;
      si = matchIdx;
    } else {
      return false;
    }
  }

  while (pi < p.length && p[pi] === '*') {
    pi++;
  }

  return pi === p.length;
}

export function matchesDomainPattern(hostname: string, domainPattern: string): boolean {
  const cleanedPattern = domainPattern.trim();
  if (!cleanedPattern) return true;

  const host = hostname.toLowerCase().replace(/^www\./, '');
  const patterns = cleanedPattern
    .split(',')
    .map((p) => p.trim().toLowerCase().replace(/^www\./, ''))
    .filter(Boolean);

  if (patterns.length === 0) return true;

  return patterns.some((pat) => {
    if (pat.startsWith('*.')) {
      const base = pat.slice(2);
      return host === base || host.endsWith(`.${base}`);
    }
    if (pat.includes('*')) {
      return matchesGlobPattern(pat, host);
    }
    return host === pat || host.endsWith(`.${pat}`);
  });
}

export function matchesPathPattern(
  pathname: string,
  pathPattern: string,
  matchType: RuleMatchType,
): boolean {
  const trimmed = pathPattern.trim().toLowerCase();
  if (!trimmed) return true;

  const normalizedPath = pathname.toLowerCase();

  switch (matchType) {
    case 'exact': {
      const target = trimmed.length > 1 && trimmed.endsWith('/') ? trimmed.slice(0, -1) : trimmed;
      return normalizedPath === target;
    }
    case 'prefix': {
      const target = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
      return normalizedPath === target || normalizedPath.startsWith(target);
    }
    case 'glob': {
      const target = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
      return matchesGlobPattern(target, normalizedPath);
    }
    case 'contains':
    default:
      return normalizedPath.includes(trimmed);
  }
}

export function ruleHasAnyCondition(rule: SortRule): boolean {
  return Boolean(
    rule.domainPattern.trim() ||
      rule.pathPattern.trim() ||
      rule.titleKeyword.trim() ||
      rule.matchTags.length > 0 ||
      rule.matchCategory.trim(),
  );
}

export function evaluateRuleAgainstBookmark(rule: SortRule, bookmark: BookmarkItem): boolean {
  if (!rule.enabled) return false;
  if (!ruleHasAnyCondition(rule)) return false;

  const parsed = parseAndNormalizeUrl(bookmark.url);
  if (!parsed.valid) return false;

  if (rule.domainPattern.trim() && !matchesDomainPattern(parsed.hostname, rule.domainPattern)) {
    return false;
  }

  if (
    rule.pathPattern.trim() &&
    !matchesPathPattern(parsed.pathname, rule.pathPattern, rule.pathMatchType)
  ) {
    return false;
  }

  if (rule.titleKeyword.trim()) {
    const keywords = rule.titleKeyword
      .split(',')
      .map((k) => k.trim().toLowerCase())
      .filter(Boolean);
    const titleLower = bookmark.title.toLowerCase();
    const matchedTitle = keywords.some((kw) => titleLower.includes(kw));
    if (!matchedTitle) return false;
  }

  if (rule.matchTags.length > 0) {
    const bookmarkTagsLower = new Set(bookmark.tags.map((t) => t.toLowerCase()));
    const hasMatchingTag = rule.matchTags.some((t) => bookmarkTagsLower.has(t.toLowerCase()));
    if (!hasMatchingTag) return false;
  }

  if (rule.matchCategory.trim()) {
    if (bookmark.category.trim().toLowerCase() !== rule.matchCategory.trim().toLowerCase()) {
      return false;
    }
  }

  return true;
}

export function findMatchingRule(bookmark: BookmarkItem, rules: SortRule[]): SortRule | null {
  const ordered = [...rules].sort((a, b) => a.priority - b.priority);
  for (const rule of ordered) {
    if (evaluateRuleAgainstBookmark(rule, bookmark)) {
      return rule;
    }
  }
  return null;
}

export function buildSortPlan(
  bookmarks: BookmarkItem[],
  folders: BookmarkFolder[],
  rules: SortRule[],
): SortPlan {
  const folderById = new Map(folders.map((f) => [f.id, f]));
  const existingPaths = new Set(folders.map((f) => normalizeFolderPath(f.path).toLowerCase()));
  const foldersToCreateSet = new Set<string>();
  const moves: SortPlanMove[] = [];

  for (const bm of bookmarks) {
    const matched = findMatchingRule(bm, rules);
    if (!matched) continue;

    const targetPath = normalizeFolderPath(matched.targetFolderPath);
    if (!targetPath) continue;

    const currentFolder = folderById.get(bm.folderId);
    const currentPath = currentFolder ? normalizeFolderPath(currentFolder.path) : 'Inbox Bookmark';

    const existingTagsLower = new Set(bm.tags.map((t) => t.toLowerCase()));
    const tagsToAdd = matched.assignTags.filter((t) => !existingTagsLower.has(t.toLowerCase()));
    const categoryToSet =
      matched.assignCategory.trim() &&
      matched.assignCategory.trim().toLowerCase() !== bm.category.trim().toLowerCase()
        ? matched.assignCategory.trim()
        : null;

    const needsFolderMove = currentPath.toLowerCase() !== targetPath.toLowerCase();
    const needsMetadataUpdate = tagsToAdd.length > 0 || categoryToSet !== null;

    if (!needsFolderMove && !needsMetadataUpdate) {
      continue;
    }

    if (!existingPaths.has(targetPath.toLowerCase())) {
      foldersToCreateSet.add(targetPath);
    }

    moves.push({
      bookmarkId: bm.id,
      title: bm.title,
      url: bm.url,
      fromFolderId: bm.folderId,
      fromFolderPath: currentPath,
      toFolderPath: targetPath,
      matchedRuleId: matched.id,
      matchedRuleName: matched.name,
      tagsToAdd,
      categoryToSet,
    });
  }

  return {
    moves,
    foldersToCreate: Array.from(foldersToCreateSet),
    unchangedCount: bookmarks.length - moves.length,
    totalEvaluated: bookmarks.length,
  };
}

export function serializeRulesExport(params: {
  rules: SortRule[];
  categories: string[];
  tags: string[];
  domainAliases: DomainAlias[];
  settings: ExtensionSettings;
}): string {
  const payload: RuleExportPayload = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    app: 'bookmark-rules-extension',
    rules: params.rules,
    categories: params.categories,
    tags: params.tags,
    domainAliases: params.domainAliases,
    settings: params.settings,
  };
  return JSON.stringify(payload, null, 2);
}

export interface ImportValidationResult {
  ok: boolean;
  error?: string;
  payload?: RuleExportPayload;
}

const VALID_MATCH_TYPES = new Set<RuleMatchType>(['contains', 'prefix', 'glob', 'exact']);

function hasForbiddenKeys(obj: unknown): boolean {
  if (!obj || typeof obj !== 'object') return false;
  if (Array.isArray(obj)) return obj.some(hasForbiddenKeys);
  const record = obj as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      return true;
    }
    if (hasForbiddenKeys(record[key])) return true;
  }
  return false;
}

export function validateAndParseRulesImport(rawJson: string): ImportValidationResult {
  const trimmed = rawJson.trim();
  if (!trimmed) {
    return { ok: false, error: 'Konten JSON kosong. Tempel atau unggah berkas aturan yang valid.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, error: 'Format JSON tidak valid. Periksa kembali tanda koma atau kurung kurawal.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Struktur berkas harus berupa objek JSON konfigurasi Bookmark Rules.' };
  }

  if (hasForbiddenKeys(parsed)) {
    return { ok: false, error: 'Berkas ditolak karena mengandung kunci objek tidak aman.' };
  }

  const data = parsed as Record<string, unknown>;

  const validApps = new Set(['bookmark-rules-extension', 'marka-bookmark-extension']);
  if (!validApps.has(String(data.app)) || data.schemaVersion !== 1) {
    return {
      ok: false,
      error:
        'Berkas bukan format ekspor Bookmark Rules v1 (app: "bookmark-rules-extension", schemaVersion: 1).',
    };
  }

  if (!Array.isArray(data.rules)) {
    return { ok: false, error: 'Properti "rules" harus berupa daftar aturan (array).' };
  }

  const validatedRules: SortRule[] = [];
  for (let i = 0; i < data.rules.length; i++) {
    const item = data.rules[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, error: `Aturan ke-${i + 1} tidak valid.` };
    }
    const r = item as Record<string, unknown>;
    if (typeof r.name !== 'string' || !r.name.trim()) {
      return { ok: false, error: `Aturan ke-${i + 1} tidak memiliki nama.` };
    }
    if (typeof r.targetFolderPath !== 'string' || !normalizeFolderPath(r.targetFolderPath)) {
      return { ok: false, error: `Aturan "${r.name}" tidak memiliki folder tujuan yang valid.` };
    }
    const pathMatchType = VALID_MATCH_TYPES.has(r.pathMatchType as RuleMatchType)
      ? (r.pathMatchType as RuleMatchType)
      : 'contains';

    validatedRules.push({
      id: typeof r.id === 'string' && r.id.trim() ? r.id.trim() : `rule-import-${i + 1}`,
      name: r.name.trim(),
      enabled: typeof r.enabled === 'boolean' ? r.enabled : true,
      priority: typeof r.priority === 'number' && Number.isFinite(r.priority) ? r.priority : i + 1,
      domainPattern: typeof r.domainPattern === 'string' ? r.domainPattern.trim() : '',
      pathPattern: typeof r.pathPattern === 'string' ? r.pathPattern.trim() : '',
      pathMatchType,
      titleKeyword: typeof r.titleKeyword === 'string' ? r.titleKeyword.trim() : '',
      matchTags: Array.isArray(r.matchTags)
        ? r.matchTags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        : [],
      matchCategory: typeof r.matchCategory === 'string' ? r.matchCategory.trim() : '',
      targetFolderPath: normalizeFolderPath(r.targetFolderPath),
      assignTags: Array.isArray(r.assignTags)
        ? r.assignTags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        : [],
      assignCategory: typeof r.assignCategory === 'string' ? r.assignCategory.trim() : '',
    });
  }

  const categories = Array.isArray(data.categories)
    ? data.categories.filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
    : [];
  const tags = Array.isArray(data.tags)
    ? data.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    : [];

  const domainAliases: DomainAlias[] = Array.isArray(data.domainAliases)
    ? data.domainAliases
        .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
        .filter((a) => typeof a.fromDomain === 'string' && typeof a.toDomain === 'string')
        .map((a, idx) => ({
          id: typeof a.id === 'string' && a.id.trim() ? a.id : `alias-import-${idx + 1}`,
          fromDomain: (a.fromDomain as string).trim().toLowerCase(),
          toDomain: (a.toDomain as string).trim().toLowerCase(),
          note: typeof a.note === 'string' ? a.note.trim() : '',
        }))
    : [];

  const rawSettings =
    data.settings && typeof data.settings === 'object' && !Array.isArray(data.settings)
      ? (data.settings as Record<string, unknown>)
      : {};

  const settings: ExtensionSettings = {
    autoSortOnCreate:
      typeof rawSettings.autoSortOnCreate === 'boolean' ? rawSettings.autoSortOnCreate : false,
    confirmBeforeManualSort:
      typeof rawSettings.confirmBeforeManualSort === 'boolean'
        ? rawSettings.confirmBeforeManualSort
        : true,
    stripTrackingParams:
      typeof rawSettings.stripTrackingParams === 'boolean' ? rawSettings.stripTrackingParams : true,
    minPathSegmentsForCrossDomain:
      typeof rawSettings.minPathSegmentsForCrossDomain === 'number' &&
      rawSettings.minPathSegmentsForCrossDomain >= 1 &&
      rawSettings.minPathSegmentsForCrossDomain <= 5
        ? Math.round(rawSettings.minPathSegmentsForCrossDomain)
        : 2,
    defaultInboxFolderId:
      typeof rawSettings.defaultInboxFolderId === 'string'
        ? rawSettings.defaultInboxFolderId
        : 'folder-inbox',
  };

  return {
    ok: true,
    payload: {
      schemaVersion: 1,
      exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : new Date().toISOString(),
      app: 'bookmark-rules-extension',
      rules: validatedRules,
      categories,
      tags,
      domainAliases,
      settings,
    },
  };
}
