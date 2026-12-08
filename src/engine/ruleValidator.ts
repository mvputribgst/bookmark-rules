import type { BookmarkItem, RuleMatchType, SortRule } from '../types/bookmark';
import {
  evaluateRuleAgainstBookmark,
  matchesPathPattern,
  normalizeFolderPath,
  ruleHasAnyCondition,
} from './ruleEngine';

export type RuleIssueSeverity = 'error' | 'conflict' | 'warning';

export type RuleIssueCode =
  | 'missing_name'
  | 'missing_target'
  | 'empty_conditions'
  | 'invalid_domain_pattern'
  | 'invalid_path_pattern'
  | 'overly_broad_rule'
  | 'duplicate_priority'
  | 'contradictory_duplicate'
  | 'redundant_duplicate'
  | 'shadowed_rule'
  | 'overlapping_conflict';

export type RuleQuickFixAction = 'move_above_related' | 'disable_rule' | 'fix_priority';

export interface RuleValidationIssue {
  id: string;
  code: RuleIssueCode;
  severity: RuleIssueSeverity;
  ruleId: string;
  ruleName: string;
  relatedRuleId?: string;
  relatedRuleName?: string;
  title: string;
  message: string;
  suggestion: string;
  suggestedAction?: RuleQuickFixAction;
}

export interface RuleValidationReport {
  isHealthy: boolean;
  errorCount: number;
  conflictCount: number;
  warningCount: number;
  issues: RuleValidationIssue[];
  issuesByRuleId: Record<string, RuleValidationIssue[]>;
}

const VALID_DOMAIN_TOKEN_RE =
  /^(\*\.)?[a-z0-9*]([a-z0-9*-]*[a-z0-9*])?(\.[a-z0-9*]([a-z0-9*-]*[a-z0-9*])?)+$/i;

function escapeRegex(str: string): string {
  return str.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
}

function globToRegex(pattern: string): RegExp {
  const escaped = escapeRegex(pattern.toLowerCase()).replace(/\*/g, '.*');
  return new RegExp(`^${escaped}$`);
}

function splitDomainTokens(pattern: string): string[] {
  return pattern
    .split(',')
    .map((p) => p.trim().toLowerCase().replace(/^www\./, ''))
    .filter(Boolean);
}

function splitKeywords(raw: string): string[] {
  return raw
    .split(',')
    .map((k) => k.trim().toLowerCase())
    .filter(Boolean);
}

function normalizeTags(tags: string[]): string[] {
  return Array.from(new Set(tags.map((t) => t.trim().replace(/^#/, '').toLowerCase()).filter(Boolean)));
}

function singleDomainSubsumes(tokenA: string, tokenB: string): boolean {
  const aHasWildcard = tokenA.includes('*');
  const bHasWildcard = tokenB.includes('*');
  const aIsSubdomainWildcard = tokenA.startsWith('*.') && !tokenA.slice(2).includes('*');
  const bIsSubdomainWildcard = tokenB.startsWith('*.') && !tokenB.slice(2).includes('*');

  const aBase = aIsSubdomainWildcard ? tokenA.slice(2) : tokenA;
  const bBase = bIsSubdomainWildcard ? tokenB.slice(2) : tokenB;

  if ((!aHasWildcard || aIsSubdomainWildcard) && (!bHasWildcard || bIsSubdomainWildcard)) {
    return bBase === aBase || bBase.endsWith(`.${aBase}`);
  }

  if (aHasWildcard && !bHasWildcard) {
    return globToRegex(tokenA).test(tokenB);
  }

  return tokenA === tokenB;
}

function domainSubsumes(patA: string, patB: string): boolean {
  const tokensA = splitDomainTokens(patA);
  const tokensB = splitDomainTokens(patB);
  if (tokensA.length === 0) return true;
  if (tokensB.length === 0) return false;
  return tokensB.every((b) => tokensA.some((a) => singleDomainSubsumes(a, b)));
}

function domainOverlaps(patA: string, patB: string): boolean {
  const tokensA = splitDomainTokens(patA);
  const tokensB = splitDomainTokens(patB);
  if (tokensA.length === 0 || tokensB.length === 0) return true;
  return tokensA.some((a) =>
    tokensB.some((b) => singleDomainSubsumes(a, b) || singleDomainSubsumes(b, a)),
  );
}

function normalizePrefixedPath(raw: string): string {
  const lower = raw.trim().toLowerCase();
  if (!lower) return '';
  return lower.startsWith('/') ? lower : `/${lower}`;
}

function normalizeExactPath(raw: string): string {
  const lower = raw.trim().toLowerCase();
  return lower.length > 1 && lower.endsWith('/') ? lower.slice(0, -1) : lower;
}

function pathSubsumes(
  patA: string,
  modeA: RuleMatchType,
  patB: string,
  modeB: RuleMatchType,
): boolean {
  const a = patA.trim().toLowerCase();
  const b = patB.trim().toLowerCase();
  if (!a) return true;
  if (!b) return false;
  if (modeA === modeB && a === b) return true;

  const aPref = normalizePrefixedPath(a);
  const bPref = normalizePrefixedPath(b);
  const bExact = normalizeExactPath(b);

  if (modeA === 'contains') {
    if (modeB === 'contains' || modeB === 'prefix' || modeB === 'exact') {
      return b.includes(a) || bPref.includes(a);
    }
    if (modeB === 'glob') {
      return b.split('*').some((seg) => seg.length > 0 && seg.includes(a));
    }
  }

  if (modeA === 'prefix') {
    if (modeB === 'prefix' || modeB === 'exact') {
      return bPref === aPref || bPref.startsWith(aPref);
    }
    if (modeB === 'glob') {
      const staticPrefix = bPref.split('*')[0] ?? '';
      return staticPrefix.startsWith(aPref);
    }
  }

  if (modeA === 'glob') {
    if (aPref === '/*' || a === '*') return true;
    if (modeB === 'exact') {
      return matchesPathPattern(bExact, a, 'glob');
    }
    if (modeB === 'prefix' && aPref.endsWith('/*')) {
      const base = aPref.slice(0, -1);
      return bPref.startsWith(base);
    }
  }

  return false;
}

function pathOverlaps(
  patA: string,
  modeA: RuleMatchType,
  patB: string,
  modeB: RuleMatchType,
): boolean {
  const a = patA.trim().toLowerCase();
  const b = patB.trim().toLowerCase();
  if (!a || !b) return true;
  if (pathSubsumes(a, modeA, b, modeB) || pathSubsumes(b, modeB, a, modeA)) return true;

  const aPref = normalizePrefixedPath(a);
  const bPref = normalizePrefixedPath(b);
  const aExact = normalizeExactPath(a);
  const bExact = normalizeExactPath(b);

  if (modeA === 'exact') return matchesPathPattern(aExact, b, modeB);
  if (modeB === 'exact') return matchesPathPattern(bExact, a, modeA);

  if (modeA === 'prefix' && modeB === 'prefix') {
    return aPref.startsWith(bPref) || bPref.startsWith(aPref);
  }

  if (modeA === 'glob' && modeB === 'prefix') {
    return (
      matchesPathPattern(bPref, a, 'glob') ||
      matchesPathPattern(`${bPref.replace(/\/$/, '')}/contoh`, a, 'glob')
    );
  }

  if (modeB === 'glob' && modeA === 'prefix') {
    return (
      matchesPathPattern(aPref, b, 'glob') ||
      matchesPathPattern(`${aPref.replace(/\/$/, '')}/contoh`, b, 'glob')
    );
  }

  return false;
}

function titleSubsumes(tA: string, tB: string): boolean {
  const kwsA = splitKeywords(tA);
  const kwsB = splitKeywords(tB);
  if (kwsA.length === 0) return true;
  if (kwsB.length === 0) return false;
  return kwsB.every((kb) => kwsA.some((ka) => kb.includes(ka)));
}

function titleOverlaps(tA: string, tB: string): boolean {
  const kwsA = splitKeywords(tA);
  const kwsB = splitKeywords(tB);
  if (kwsA.length === 0 || kwsB.length === 0) return true;
  return kwsA.some((ka) => kwsB.some((kb) => ka.includes(kb) || kb.includes(ka)));
}

function tagsSubsumes(tagsA: string[], tagsB: string[]): boolean {
  const a = normalizeTags(tagsA);
  const b = normalizeTags(tagsB);
  if (a.length === 0) return true;
  if (b.length === 0) return false;
  const setA = new Set(a);
  return b.every((tag) => setA.has(tag));
}

function tagsOverlaps(tagsA: string[], tagsB: string[]): boolean {
  const a = normalizeTags(tagsA);
  const b = normalizeTags(tagsB);
  if (a.length === 0 || b.length === 0) return true;
  const setA = new Set(a);
  return b.some((tag) => setA.has(tag));
}

function categorySubsumes(cA: string, cB: string): boolean {
  const a = cA.trim().toLowerCase();
  const b = cB.trim().toLowerCase();
  if (!a) return true;
  if (!b) return false;
  return a === b;
}

function categoryOverlaps(cA: string, cB: string): boolean {
  const a = cA.trim().toLowerCase();
  const b = cB.trim().toLowerCase();
  if (!a || !b) return true;
  return a === b;
}

function ruleSubsumes(a: SortRule, b: SortRule): boolean {
  return (
    domainSubsumes(a.domainPattern, b.domainPattern) &&
    pathSubsumes(a.pathPattern, a.pathMatchType, b.pathPattern, b.pathMatchType) &&
    titleSubsumes(a.titleKeyword, b.titleKeyword) &&
    tagsSubsumes(a.matchTags, b.matchTags) &&
    categorySubsumes(a.matchCategory, b.matchCategory)
  );
}

function rulesExplicitlyCompete(a: SortRule, b: SortRule): boolean {
  const bothDomain = Boolean(a.domainPattern.trim() && b.domainPattern.trim());
  const bothPath = Boolean(a.pathPattern.trim() && b.pathPattern.trim());
  const bothTitle = Boolean(a.titleKeyword.trim() && b.titleKeyword.trim());
  const bothTags = a.matchTags.length > 0 && b.matchTags.length > 0;
  const bothCategory = Boolean(a.matchCategory.trim() && b.matchCategory.trim());
  return bothDomain || bothPath || bothTitle || bothTags || bothCategory;
}

function rulesOverlap(a: SortRule, b: SortRule): boolean {
  return (
    domainOverlaps(a.domainPattern, b.domainPattern) &&
    pathOverlaps(a.pathPattern, a.pathMatchType, b.pathPattern, b.pathMatchType) &&
    titleOverlaps(a.titleKeyword, b.titleKeyword) &&
    tagsOverlaps(a.matchTags, b.matchTags) &&
    categoryOverlaps(a.matchCategory, b.matchCategory)
  );
}

export function validateSingleRuleSyntax(rule: SortRule): RuleValidationIssue[] {
  const issues: RuleValidationIssue[] = [];
  const label = rule.name.trim() || 'Aturan Tanpa Nama';

  if (!rule.name.trim()) {
    issues.push({
      id: `${rule.id}:missing_name`,
      code: 'missing_name',
      severity: 'error',
      ruleId: rule.id,
      ruleName: label,
      title: 'Nama aturan kosong',
      message: 'Aturan wajib memiliki nama agar mudah dikenali di daftar prioritas.',
      suggestion: 'Isi nama aturan yang deskriptif.',
    });
  }

  if (!normalizeFolderPath(rule.targetFolderPath)) {
    issues.push({
      id: `${rule.id}:missing_target`,
      code: 'missing_target',
      severity: 'error',
      ruleId: rule.id,
      ruleName: label,
      title: 'Folder tujuan kosong',
      message: 'Folder tujuan tidak valid atau masih kosong.',
      suggestion: 'Masukkan nama folder tujuan, misalnya "Pengembangan / Dokumentasi".',
    });
  }

  if (!ruleHasAnyCondition(rule)) {
    issues.push({
      id: `${rule.id}:empty_conditions`,
      code: 'empty_conditions',
      severity: 'error',
      ruleId: rule.id,
      ruleName: label,
      title: 'Tidak ada kondisi pencocokan',
      message: 'Aturan ini tidak memiliki kondisi Domain, Path, Judul, Tag, atau Kategori sehingga tidak akan pernah berjalan.',
      suggestion: 'Tambahkan minimal satu kondisi pencocokan atau nonaktifkan aturan.',
      suggestedAction: 'disable_rule',
    });
  }

  if (rule.domainPattern.trim()) {
    const rawTokens = rule.domainPattern
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    for (const token of rawTokens) {
      if (/:\/\//.test(token) || token.includes('/') || /\s/.test(token)) {
        issues.push({
          id: `${rule.id}:invalid_domain_protocol:${token}`,
          code: 'invalid_domain_pattern',
          severity: 'error',
          ruleId: rule.id,
          ruleName: label,
          title: 'Format domain tidak valid',
          message: `Pola domain "${token}" mengandung protokol, path, atau spasi sehingga tidak akan cocok dengan hostname URL.`,
          suggestion: 'Tulis nama domain saja (contoh: github.com atau *.koding.id), dan pindahkan path ke kolom Pola Path.',
        });
        break;
      }

      const cleaned = token.toLowerCase().replace(/^www\./, '');
      const valid = cleaned === 'localhost' || VALID_DOMAIN_TOKEN_RE.test(cleaned);
      if (!valid || cleaned === '*' || cleaned === '*.') {
        issues.push({
          id: `${rule.id}:invalid_domain_syntax:${token}`,
          code: 'invalid_domain_pattern',
          severity: 'error',
          ruleId: rule.id,
          ruleName: label,
          title: 'Pola domain tidak valid',
          message: `Pola domain "${token}" bukan hostname atau wildcard yang valid.`,
          suggestion: 'Gunakan format seperti "github.com" atau "*.gitlab.com".',
        });
        break;
      }
    }
  }

  if (rule.pathPattern.trim()) {
    const pathVal = rule.pathPattern.trim();
    if (/^https?:\/\//i.test(pathVal)) {
      issues.push({
        id: `${rule.id}:invalid_path_url`,
        code: 'invalid_path_pattern',
        severity: 'error',
        ruleId: rule.id,
        ruleName: label,
        title: 'Pola path mengandung URL penuh',
        message: `Kolom Pola Path berisi "${pathVal}". Path hanya mencocokkan bagian setelah domain.`,
        suggestion: 'Hapus "https://domain.com" dan tulis bagian path-nya saja (contoh: /docs).',
      });
    } else if (
      (rule.pathMatchType === 'prefix' || rule.pathMatchType === 'exact') &&
      pathVal.includes('*')
    ) {
      issues.push({
        id: `${rule.id}:path_wildcard_wrong_mode`,
        code: 'invalid_path_pattern',
        severity: 'warning',
        ruleId: rule.id,
        ruleName: label,
        title: 'Wildcard (*) pada mode path non-glob',
        message: `Pola path "${pathVal}" memakai "*" tetapi mode pencocokan saat ini adalah "${rule.pathMatchType}".`,
        suggestion: 'Ubah Mode Pencocokan Path ke "Wildcard (glob *)" agar tanda "*" dievaluasi sebagai wildcard.',
      });
    } else if (rule.pathMatchType === 'glob' && !pathVal.includes('*')) {
      issues.push({
        id: `${rule.id}:path_glob_without_star`,
        code: 'invalid_path_pattern',
        severity: 'warning',
        ruleId: rule.id,
        ruleName: label,
        title: 'Mode glob tanpa karakter wildcard (*)',
        message: `Mode "glob" dipilih pada path "${pathVal}", namun tidak ada tanda "*".`,
        suggestion: 'Tambahkan "*" (contoh: /docs/*) atau gunakan mode "prefix" / "exact".',
      });
    }
  }

  if (
    rule.enabled &&
    !rule.domainPattern.trim() &&
    !rule.titleKeyword.trim() &&
    rule.matchTags.length === 0 &&
    !rule.matchCategory.trim()
  ) {
    const p = rule.pathPattern.trim();
    if (p === '/' || p === '/*' || p === '*') {
      issues.push({
        id: `${rule.id}:overly_broad`,
        code: 'overly_broad_rule',
        severity: 'warning',
        ruleId: rule.id,
        ruleName: label,
        title: 'Aturan terlalu luas (catch-all)',
        message: `Aturan hanya mencocokkan path "${p}" tanpa batasan domain, tag, atau kategori sehingga akan menangkap hampir semua bookmark.`,
        suggestion: 'Persempit kondisi aturan atau letakkan di prioritas paling bawah.',
      });
    }
  }

  return issues;
}

export function findAllMatchingRules(bookmark: BookmarkItem, rules: SortRule[]): SortRule[] {
  const ordered = [...rules].sort((a, b) => a.priority - b.priority);
  return ordered.filter((rule) => evaluateRuleAgainstBookmark(rule, bookmark));
}

export function validateRuleset(rules: SortRule[]): RuleValidationReport {
  const ordered = [...rules].sort((a, b) => a.priority - b.priority);
  const issues: RuleValidationIssue[] = [];

  // 1. Per-rule syntax & structure checks
  for (const rule of ordered) {
    issues.push(...validateSingleRuleSyntax(rule));
  }

  // 2. Duplicate priority check among active rules
  const priorityMap = new Map<number, SortRule[]>();
  for (const rule of ordered) {
    if (!rule.enabled) continue;
    const list = priorityMap.get(rule.priority) ?? [];
    list.push(rule);
    priorityMap.set(rule.priority, list);
  }
  for (const [prio, list] of priorityMap.entries()) {
    if (list.length > 1) {
      const first = list[0];
      for (let i = 1; i < list.length; i++) {
        const dup = list[i];
        issues.push({
          id: `${dup.id}:duplicate_priority:${prio}`,
          code: 'duplicate_priority',
          severity: 'warning',
          ruleId: dup.id,
          ruleName: dup.name,
          relatedRuleId: first.id,
          relatedRuleName: first.name,
          title: 'Nomor prioritas ganda',
          message: `Aturan "${dup.name}" memiliki angka prioritas yang sama (${prio}) dengan "${first.name}".`,
          suggestion: 'Rapikan urutan prioritas agar evaluasi selalu deterministik.',
          suggestedAction: 'fix_priority',
        });
      }
    }
  }

  // 3. Pairwise conflict & shadowing analysis between active rules
  const activeRules = ordered.filter((r) => r.enabled && ruleHasAnyCondition(r));
  const rankById = new Map<string, number>();
  ordered.forEach((r, idx) => rankById.set(r.id, idx + 1));

  for (let i = 0; i < activeRules.length; i++) {
    const higher = activeRules[i];
    const higherRank = rankById.get(higher.id) ?? i + 1;
    const higherTarget = normalizeFolderPath(higher.targetFolderPath).toLowerCase();

    for (let j = i + 1; j < activeRules.length; j++) {
      const lower = activeRules[j];
      const lowerTarget = normalizeFolderPath(lower.targetFolderPath).toLowerCase();
      const sameTarget = higherTarget !== '' && higherTarget === lowerTarget;

      const higherCoversLower = ruleSubsumes(higher, lower);
      const lowerCoversHigher = ruleSubsumes(lower, higher);

      if (higherCoversLower && lowerCoversHigher) {
        if (!sameTarget) {
          issues.push({
            id: `${lower.id}:contradictory:${higher.id}`,
            code: 'contradictory_duplicate',
            severity: 'conflict',
            ruleId: lower.id,
            ruleName: lower.name,
            relatedRuleId: higher.id,
            relatedRuleName: higher.name,
            title: 'Konflik kondisi identik beda folder',
            message: `Kondisi aturan ini identik dengan #${higherRank} "${higher.name}" (${higher.targetFolderPath}), sehingga tidak akan pernah terpilih.`,
            suggestion: `Nonaktifkan salah satu aturan, ubah kondisinya, atau naikkan prioritas di atas #${higherRank}.`,
            suggestedAction: 'disable_rule',
          });
        } else {
          issues.push({
            id: `${lower.id}:redundant:${higher.id}`,
            code: 'redundant_duplicate',
            severity: 'warning',
            ruleId: lower.id,
            ruleName: lower.name,
            relatedRuleId: higher.id,
            relatedRuleName: higher.name,
            title: 'Aturan duplikat (redundan)',
            message: `Kondisi dan folder tujuan identik dengan #${higherRank} "${higher.name}".`,
            suggestion: 'Nonaktifkan atau hapus aturan duplikat untuk menjaga daftar tetap ringkas.',
            suggestedAction: 'disable_rule',
          });
        }
        continue;
      }

      if (higherCoversLower) {
        issues.push({
          id: `${lower.id}:shadowed:${higher.id}`,
          code: 'shadowed_rule',
          severity: 'conflict',
          ruleId: lower.id,
          ruleName: lower.name,
          relatedRuleId: higher.id,
          relatedRuleName: higher.name,
          title: `Tertutup oleh aturan #${higherRank}`,
          message: `Aturan #${higherRank} "${higher.name}" memiliki kondisi lebih luas dan dievaluasi lebih dulu, sehingga aturan ini tidak akan pernah berjalan.`,
          suggestion: `Naikkan aturan ini di atas #${higherRank} agar kondisi yang lebih spesifik dievaluasi terlebih dahulu.`,
          suggestedAction: 'move_above_related',
        });
        continue;
      }

      if (lowerCoversHigher) {
        // Urutan prioritas benar: aturan lebih spesifik (#higher) berada di atas aturan umum (#lower).
        continue;
      }

      if (!sameTarget && rulesExplicitlyCompete(higher, lower) && rulesOverlap(higher, lower)) {
        issues.push({
          id: `${lower.id}:overlap:${higher.id}`,
          code: 'overlapping_conflict',
          severity: 'conflict',
          ruleId: lower.id,
          ruleName: lower.name,
          relatedRuleId: higher.id,
          relatedRuleName: higher.name,
          title: `Konflik tumpang tindih dengan #${higherRank}`,
          message: `Kondisi aturan ini dapat cocok pada bookmark yang sama dengan #${higherRank} "${higher.name}" (${higher.targetFolderPath}), tetapi mengarah ke folder berbeda (${lower.targetFolderPath}).`,
          suggestion: `Persempit kondisi salah satu aturan atau naikkan prioritas jika aturan ini seharusnya menang dari #${higherRank}.`,
          suggestedAction: 'move_above_related',
        });
      }
    }
  }

  const issuesByRuleId: Record<string, RuleValidationIssue[]> = {};
  let errorCount = 0;
  let conflictCount = 0;
  let warningCount = 0;

  for (const issue of issues) {
    if (issue.severity === 'error') errorCount++;
    else if (issue.severity === 'conflict') conflictCount++;
    else warningCount++;

    if (!issuesByRuleId[issue.ruleId]) {
      issuesByRuleId[issue.ruleId] = [];
    }
    issuesByRuleId[issue.ruleId].push(issue);
  }

  return {
    isHealthy: errorCount === 0 && conflictCount === 0 && warningCount === 0,
    errorCount,
    conflictCount,
    warningCount,
    issues,
    issuesByRuleId,
  };
}

/**
 * Live pre-save validation for a draft rule being created or edited.
 * Only reports issues belonging to the draft itself (syntax errors, warnings, and conflicts with existing rules).
 */
export function validateDraftRule(
  draft: SortRule,
  existingRules: SortRule[],
): RuleValidationIssue[] {
  const withoutSelf = existingRules.filter((r) => r.id !== draft.id);
  const maxPriority = withoutSelf.reduce((m, r) => Math.max(m, r.priority), 0);
  const candidate: SortRule = {
    ...draft,
    priority: draft.priority > 0 ? draft.priority : maxPriority + 1,
  };

  const combined = [...withoutSelf, candidate];
  const report = validateRuleset(combined);
  return report.issues.filter(
    (issue) => issue.ruleId === candidate.id || issue.relatedRuleId === candidate.id,
  );
}

export interface ConflictGraphNode {
  ruleId: string;
  ruleName: string;
  priorityRank: number;
  targetFolderPath: string;
  conditionSummary: string;
  role: 'blocker' | 'blocked' | 'both';
  conflictCount: number;
}

export interface ConflictGraphEdge {
  id: string;
  fromRuleId: string; // Higher-priority (dominating / competing first) rule
  fromRuleName: string;
  fromRank: number;
  toRuleId: string; // Lower-priority (shadowed / blocked / competing) rule
  toRuleName: string;
  toRank: number;
  code: RuleIssueCode;
  severity: RuleIssueSeverity;
  relationLabel: string;
  sharedDimensions: string[];
  issue: RuleValidationIssue;
}

export interface ConflictGraphData {
  nodes: ConflictGraphNode[];
  edges: ConflictGraphEdge[];
}

function summarizeConditions(rule: SortRule): string {
  const parts: string[] = [];
  if (rule.domainPattern.trim()) parts.push(`Domain: ${rule.domainPattern.trim()}`);
  if (rule.pathPattern.trim()) parts.push(`Path (${rule.pathMatchType}): ${rule.pathPattern.trim()}`);
  if (rule.titleKeyword.trim()) parts.push(`Judul: ${rule.titleKeyword.trim()}`);
  if (rule.matchTags.length > 0) parts.push(`Tag: ${rule.matchTags.map((t) => `#${t}`).join(', ')}`);
  if (rule.matchCategory.trim()) parts.push(`Kategori: ${rule.matchCategory.trim()}`);
  return parts.join(' · ') || 'Tanpa kondisi';
}

function describeSharedDimensions(higher: SortRule, lower: SortRule): string[] {
  const dims: string[] = [];
  if (higher.domainPattern.trim() || lower.domainPattern.trim()) {
    dims.push(
      `Domain (${higher.domainPattern.trim() || 'Semua'} ∩ ${lower.domainPattern.trim() || 'Semua'})`,
    );
  }
  if (higher.pathPattern.trim() || lower.pathPattern.trim()) {
    dims.push(
      `Path (${higher.pathPattern.trim() || 'Semua'} ∩ ${lower.pathPattern.trim() || 'Semua'})`,
    );
  }
  if (higher.titleKeyword.trim() || lower.titleKeyword.trim()) {
    dims.push(
      `Judul (${higher.titleKeyword.trim() || 'Semua'} ∩ ${lower.titleKeyword.trim() || 'Semua'})`,
    );
  }
  if (higher.matchTags.length > 0 || lower.matchTags.length > 0) {
    const a = higher.matchTags.length ? higher.matchTags.map((t) => `#${t}`).join(', ') : 'Semua';
    const b = lower.matchTags.length ? lower.matchTags.map((t) => `#${t}`).join(', ') : 'Semua';
    dims.push(`Tag (${a} ∩ ${b})`);
  }
  if (higher.matchCategory.trim() || lower.matchCategory.trim()) {
    dims.push(
      `Kategori (${higher.matchCategory.trim() || 'Semua'} ∩ ${lower.matchCategory.trim() || 'Semua'})`,
    );
  }
  return dims;
}

const EDGE_RELATION_LABEL: Partial<Record<RuleIssueCode, string>> = {
  shadowed_rule: 'Menutupi total',
  contradictory_duplicate: 'Kondisi identik (beda folder)',
  overlapping_conflict: 'Tumpang tindih logika',
  redundant_duplicate: 'Duplikat redundan',
};

export function buildConflictGraph(
  rules: SortRule[],
  report: RuleValidationReport,
): ConflictGraphData {
  const ordered = [...rules].sort((a, b) => a.priority - b.priority);
  const ruleById = new Map(ordered.map((r) => [r.id, r]));
  const rankById = new Map(ordered.map((r, idx) => [r.id, idx + 1]));

  const pairwiseCodes = new Set<RuleIssueCode>([
    'shadowed_rule',
    'contradictory_duplicate',
    'overlapping_conflict',
    'redundant_duplicate',
  ]);

  const edges: ConflictGraphEdge[] = [];
  const roleFlags = new Map<string, { blocker: boolean; blocked: boolean; count: number }>();

  for (const issue of report.issues) {
    if (!pairwiseCodes.has(issue.code) || !issue.relatedRuleId) continue;
    const higher = ruleById.get(issue.relatedRuleId);
    const lower = ruleById.get(issue.ruleId);
    if (!higher || !lower) continue;

    const fromRank = rankById.get(higher.id) ?? 1;
    const toRank = rankById.get(lower.id) ?? 2;

    edges.push({
      id: issue.id,
      fromRuleId: higher.id,
      fromRuleName: higher.name,
      fromRank,
      toRuleId: lower.id,
      toRuleName: lower.name,
      toRank,
      code: issue.code,
      severity: issue.severity,
      relationLabel: EDGE_RELATION_LABEL[issue.code] ?? 'Konflik aturan',
      sharedDimensions: describeSharedDimensions(higher, lower),
      issue,
    });

    const fHigher = roleFlags.get(higher.id) ?? { blocker: false, blocked: false, count: 0 };
    fHigher.blocker = true;
    fHigher.count += 1;
    roleFlags.set(higher.id, fHigher);

    const fLower = roleFlags.get(lower.id) ?? { blocker: false, blocked: false, count: 0 };
    fLower.blocked = true;
    fLower.count += 1;
    roleFlags.set(lower.id, fLower);
  }

  const nodes: ConflictGraphNode[] = [];
  for (const [ruleId, flag] of roleFlags.entries()) {
    const rule = ruleById.get(ruleId);
    if (!rule) continue;
    nodes.push({
      ruleId: rule.id,
      ruleName: rule.name,
      priorityRank: rankById.get(rule.id) ?? 1,
      targetFolderPath: rule.targetFolderPath,
      conditionSummary: summarizeConditions(rule),
      role: flag.blocker && flag.blocked ? 'both' : flag.blocker ? 'blocker' : 'blocked',
      conflictCount: flag.count,
    });
  }

  nodes.sort((a, b) => a.priorityRank - b.priorityRank);
  return { nodes, edges };
}
