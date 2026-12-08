import assert from 'node:assert/strict';
import test from 'node:test';
import { SEED_RULES } from '../data/seedData';
import type { SortRule } from '../types/bookmark';
import {
  buildConflictGraph,
  findAllMatchingRules,
  validateDraftRule,
  validateRuleset,
  validateSingleRuleSyntax,
} from './ruleValidator';

function makeRule(overrides: Partial<SortRule>): SortRule {
  return {
    id: overrides.id ?? 'r-test',
    name: overrides.name ?? 'Aturan Uji',
    enabled: overrides.enabled ?? true,
    priority: overrides.priority ?? 1,
    domainPattern: overrides.domainPattern ?? '',
    pathPattern: overrides.pathPattern ?? '',
    pathMatchType: overrides.pathMatchType ?? 'contains',
    titleKeyword: overrides.titleKeyword ?? '',
    matchTags: overrides.matchTags ?? [],
    matchCategory: overrides.matchCategory ?? '',
    targetFolderPath: overrides.targetFolderPath ?? 'Folder A',
    assignTags: overrides.assignTags ?? [],
    assignCategory: overrides.assignCategory ?? '',
  };
}

test('[Validasi Aturan] Seed rules bawaan lulus validasi otomatis tanpa konflik atau error', () => {
  const report = validateRuleset(SEED_RULES);
  assert.equal(report.isHealthy, true);
  assert.equal(report.errorCount, 0);
  assert.equal(report.conflictCount, 0);
  assert.equal(report.warningCount, 0);
});

test('[Validasi Aturan] Menolak pola domain mengandung protokol/path serta aturan tanpa kondisi', () => {
  const badDomain = makeRule({
    id: 'bad-dom',
    domainPattern: 'https://github.com/org/repo',
  });
  const issues1 = validateSingleRuleSyntax(badDomain);
  assert.ok(issues1.some((i) => i.code === 'invalid_domain_pattern' && i.severity === 'error'));

  const emptyCond = makeRule({
    id: 'empty-cond',
    domainPattern: '',
    pathPattern: '',
  });
  const issues2 = validateSingleRuleSyntax(emptyCond);
  assert.ok(issues2.some((i) => i.code === 'empty_conditions' && i.severity === 'error'));

  const badGlobMode = makeRule({
    id: 'bad-glob',
    domainPattern: 'github.com',
    pathPattern: '/pull/*',
    pathMatchType: 'prefix',
  });
  const issues3 = validateSingleRuleSyntax(badGlobMode);
  assert.ok(issues3.some((i) => i.code === 'invalid_path_pattern' && i.severity === 'warning'));
});

test('[Deteksi Konflik] Mendeteksi aturan yang tertutup (shadowed) oleh aturan lebih luas berprioritas tinggi', () => {
  const broad = makeRule({
    id: 'r-broad',
    name: 'Semua GitHub',
    priority: 1,
    domainPattern: 'github.com',
    targetFolderPath: 'Pengembangan / GitHub',
  });
  const specific = makeRule({
    id: 'r-specific',
    name: 'GitHub Pull Request',
    priority: 2,
    domainPattern: 'github.com',
    pathPattern: '/pull',
    targetFolderPath: 'Pengembangan / Pull Request',
  });

  const report = validateRuleset([broad, specific]);
  assert.equal(report.conflictCount, 1);
  assert.equal(report.issues[0].code, 'shadowed_rule');
  assert.equal(report.issues[0].ruleId, 'r-specific');
  assert.equal(report.issues[0].relatedRuleId, 'r-broad');
  assert.equal(report.issues[0].suggestedAction, 'move_above_related');

  // Membalik urutan (spesifik dulu baru luas) harus menyelesaikan seluruh konflik
  const resolved = validateRuleset([
    { ...specific, priority: 1 },
    { ...broad, priority: 2 },
  ]);
  assert.equal(resolved.conflictCount, 0);
  assert.equal(resolved.isHealthy, true);
});

test('[Deteksi Konflik] Mendeteksi konflik kondisi identik beda folder dan aturan redundan', () => {
  const r1 = makeRule({
    id: 'r1',
    name: 'Figma Desain',
    priority: 1,
    domainPattern: 'figma.com',
    pathPattern: '/design',
    targetFolderPath: 'Desain UI',
  });
  const r2Conflict = makeRule({
    id: 'r2',
    name: 'Figma Arsip',
    priority: 2,
    domainPattern: 'www.figma.com',
    pathPattern: '/design',
    targetFolderPath: 'Arsip Desain',
  });
  const conflictReport = validateRuleset([r1, r2Conflict]);
  assert.equal(conflictReport.conflictCount, 1);
  assert.equal(conflictReport.issues[0].code, 'contradictory_duplicate');

  const r2Same = { ...r2Conflict, targetFolderPath: 'Desain UI' };
  const redundantReport = validateRuleset([r1, r2Same]);
  assert.equal(redundantReport.conflictCount, 0);
  assert.equal(redundantReport.warningCount, 1);
  assert.equal(redundantReport.issues[0].code, 'redundant_duplicate');
});

test('[Deteksi Konflik] Mendeteksi tumpang tindih pada domain sama beda kriteria & tidak salah deteksi path terpisah', () => {
  const ghPr = makeRule({
    id: 'gh-pr',
    name: 'GitHub PR',
    priority: 1,
    domainPattern: 'github.com',
    pathPattern: '/pull',
    targetFolderPath: 'PR',
  });
  const ghIssues = makeRule({
    id: 'gh-issues',
    name: 'GitHub Issues',
    priority: 2,
    domainPattern: 'github.com',
    pathPattern: '/issues',
    targetFolderPath: 'Issues',
  });
  const cleanReport = validateRuleset([ghPr, ghIssues]);
  assert.equal(cleanReport.conflictCount, 0, 'Path /pull dan /issues pada github.com tidak konflik');

  const ghSecurity = makeRule({
    id: 'gh-sec',
    name: 'GitHub Security Title',
    priority: 2,
    domainPattern: 'github.com',
    titleKeyword: 'security',
    targetFolderPath: 'Keamanan',
  });
  const overlapReport = validateRuleset([ghPr, ghSecurity]);
  assert.equal(overlapReport.conflictCount, 1);
  assert.equal(overlapReport.issues[0].code, 'overlapping_conflict');
});

test('[Validasi Draft & Multi-Match] validateDraftRule mendeteksi konflik sebelum disimpan dan findAllMatchingRules mengembalikan semua aturan cocok', () => {
  const draft = makeRule({
    id: 'draft-1',
    name: 'Konflik PR',
    priority: 99,
    domainPattern: 'github.com',
    pathPattern: '/pull',
    targetFolderPath: 'Arsip PR',
  });

  const draftIssues = validateDraftRule(draft, SEED_RULES);
  assert.ok(draftIssues.some((i) => i.code === 'contradictory_duplicate'));

  const allMatches = findAllMatchingRules(
    {
      id: 'bm-test',
      title: 'PR #12',
      url: 'https://github.com/org/repo/pull/12',
      folderId: 'folder-inbox',
      tags: [],
      category: '',
      dateAdded: Date.now(),
    },
    [...SEED_RULES, draft],
  );
  assert.equal(allMatches.length, 2);
  assert.equal(allMatches[0].id, 'rule-gh-pr');
  assert.equal(allMatches[1].id, 'draft-1');
});

test('[Graf Konflik] buildConflictGraph membangun node blocker/blocked dan edge relasi tumpang tindih', () => {
  const broad = makeRule({
    id: 'g-1',
    name: 'Semua GitHub',
    priority: 1,
    domainPattern: 'github.com',
    targetFolderPath: 'Dev / GitHub',
  });
  const pr = makeRule({
    id: 'g-2',
    name: 'GitHub PR',
    priority: 2,
    domainPattern: 'github.com',
    pathPattern: '/pull',
    targetFolderPath: 'Dev / PR',
  });
  const sec = makeRule({
    id: 'g-3',
    name: 'GitHub Security',
    priority: 3,
    domainPattern: 'github.com',
    titleKeyword: 'security',
    targetFolderPath: 'Keamanan',
  });

  const report = validateRuleset([broad, pr, sec]);
  const graph = buildConflictGraph([broad, pr, sec], report);

  assert.equal(graph.nodes.length, 3);
  assert.ok(graph.edges.length >= 2);
  assert.equal(graph.nodes[0].role, 'blocker');
  assert.ok(graph.edges.some((e) => e.fromRuleId === 'g-1' && e.toRuleId === 'g-2' && e.code === 'shadowed_rule'));
  assert.ok(graph.edges.every((e) => e.sharedDimensions.length > 0));
});
