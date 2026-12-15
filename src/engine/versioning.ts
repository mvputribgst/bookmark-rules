export type BumpLevel = 'none' | 'patch' | 'minor' | 'major';

export const CHANGELOG_SECTION_ORDER = [
  'Added',
  'Changed',
  'Deprecated',
  'Removed',
  'Fixed',
  'Security',
] as const;

export type ChangelogSectionName = (typeof CHANGELOG_SECTION_ORDER)[number];

export type ChangelogSections = Record<ChangelogSectionName, string[]>;

export interface SemVer {
  major: number;
  minor: number;
  patch: number;
}

export interface CommitInput {
  hash: string;
  subject: string;
  body?: string;
}

export interface ParsedCommitChange {
  hash: string;
  bump: BumpLevel;
  section: ChangelogSectionName;
  entry: string;
  breaking: boolean;
  ignored: boolean;
}

export interface ReleasePlan {
  currentVersion: string;
  nextVersion: string;
  bump: BumpLevel;
  changed: boolean;
  sections: ChangelogSections;
  consideredCommits: number;
}

const BUMP_RANK: Record<BumpLevel, number> = {
  none: 0,
  patch: 1,
  minor: 2,
  major: 3,
};

const SEMVER_REGEX = /^v?(\d+)\.(\d+)\.(\d+)$/;
const CONVENTIONAL_REGEX =
  /^([a-z]+)(?:\(([^)]+)\))?(!)?:\s+(.+)$/i;

export function createEmptyChangelogSections(): ChangelogSections {
  return {
    Added: [],
    Changed: [],
    Deprecated: [],
    Removed: [],
    Fixed: [],
    Security: [],
  };
}

export function maxBump(a: BumpLevel, b: BumpLevel): BumpLevel {
  return BUMP_RANK[a] >= BUMP_RANK[b] ? a : b;
}

export function parseSemVer(version: string): SemVer {
  const match = version.trim().match(SEMVER_REGEX);
  if (!match) {
    throw new Error(`Versi SemVer tidak valid: "${version}" (harus berbentuk X.Y.Z)`);
  }
  return {
    major: Number.parseInt(match[1], 10),
    minor: Number.parseInt(match[2], 10),
    patch: Number.parseInt(match[3], 10),
  };
}

export function formatSemVer(semver: SemVer): string {
  return `${semver.major}.${semver.minor}.${semver.patch}`;
}

export function compareSemVer(a: string, b: string): number {
  const va = parseSemVer(a);
  const vb = parseSemVer(b);
  if (va.major !== vb.major) return va.major - vb.major;
  if (va.minor !== vb.minor) return va.minor - vb.minor;
  return va.patch - vb.patch;
}

export function pickHigherSemVer(primary: string, candidate?: string | null): string {
  const cleanPrimary = formatSemVer(parseSemVer(primary));
  if (!candidate) return cleanPrimary;
  try {
    const cleanCandidate = formatSemVer(parseSemVer(candidate));
    return compareSemVer(cleanCandidate, cleanPrimary) > 0 ? cleanCandidate : cleanPrimary;
  } catch {
    return cleanPrimary;
  }
}

export function bumpSemVer(currentVersion: string, level: BumpLevel): string {
  const parsed = parseSemVer(currentVersion);
  if (level === 'none') return formatSemVer(parsed);
  if (level === 'major') {
    return formatSemVer({ major: parsed.major + 1, minor: 0, patch: 0 });
  }
  if (level === 'minor') {
    return formatSemVer({ major: parsed.major, minor: parsed.minor + 1, patch: 0 });
  }
  return formatSemVer({ major: parsed.major, minor: parsed.minor, patch: parsed.patch + 1 });
}

export function isAutomatedReleaseCommit(subject: string): boolean {
  const trimmed = subject.trim();
  if (/^chore\(release\):/i.test(trimmed)) return true;
  if (/^release:\s*v?\d+\.\d+\.\d+/i.test(trimmed)) return true;
  if (/^merge (pull request|branch)\b/i.test(trimmed)) return true;
  return false;
}

function capitalizeSentence(text: string): string {
  const cleaned = text.trim().replace(/\s+/g, ' ');
  if (!cleaned) return cleaned;
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function formatCommitEntry(description: string, scope: string | undefined, hash: string, breaking: boolean): string {
  const shortHash = hash.trim().slice(0, 7);
  const scopePrefix = scope ? `**${scope.trim()}**: ` : '';
  const breakingPrefix = breaking ? '**BREAKING**: ' : '';
  const body = capitalizeSentence(description);
  const suffix = shortHash ? ` (\`${shortHash}\`)` : '';
  return `${breakingPrefix}${scopePrefix}${body}${suffix}`;
}

export function parseCommitForChangelog(commit: CommitInput): ParsedCommitChange {
  const subject = commit.subject.trim();
  const body = (commit.body ?? '').trim();

  if (!subject || isAutomatedReleaseCommit(subject)) {
    return {
      hash: commit.hash,
      bump: 'none',
      section: 'Changed',
      entry: '',
      breaking: false,
      ignored: true,
    };
  }

  const hasBreakingInBody = /(?:^|\n)BREAKING[ -]CHANGE:/i.test(body);
  const convMatch = subject.match(CONVENTIONAL_REGEX);

  if (convMatch) {
    const rawType = convMatch[1].toLowerCase();
    const scope = convMatch[2]?.trim();
    const hasBang = Boolean(convMatch[3]);
    const description = convMatch[4].trim();
    const breaking = hasBang || hasBreakingInBody;

    let section: ChangelogSectionName = 'Changed';
    let bump: BumpLevel = 'patch';

    if (rawType === 'feat') {
      section = breaking ? 'Changed' : 'Added';
      bump = breaking ? 'major' : 'minor';
    } else if (rawType === 'fix') {
      section = scope?.toLowerCase() === 'security' ? 'Security' : 'Fixed';
      bump = breaking ? 'major' : 'patch';
    } else if (rawType === 'security' || rawType === 'sec') {
      section = 'Security';
      bump = breaking ? 'major' : 'patch';
    } else if (rawType === 'deprecate' || rawType === 'deprecated') {
      section = 'Deprecated';
      bump = breaking ? 'major' : 'minor';
    } else if (rawType === 'revert' || rawType === 'remove') {
      section = 'Removed';
      bump = breaking ? 'major' : 'patch';
    } else {
      // perf, refactor, docs, chore, build, ci, test, style
      section = 'Changed';
      bump = breaking ? 'major' : 'patch';
    }

    return {
      hash: commit.hash,
      bump,
      section,
      entry: formatCommitEntry(description, scope, commit.hash, breaking),
      breaking,
      ignored: false,
    };
  }

  // Fallback cerdas untuk pesan commit biasa (termasuk bahasa Indonesia) agar rilis otomatis tetap tercatat rapi
  const breaking = hasBreakingInBody || /\bbreaking change\b/i.test(subject);
  let section: ChangelogSectionName = 'Changed';
  if (/^(add|tambah|buat|fitur)\b/i.test(subject)) {
    section = 'Added';
  } else if (/^(fix|perbaiki|benahi|atasi)\b/i.test(subject)) {
    section = 'Fixed';
  } else if (/^(remove|hapus|buang)\b/i.test(subject)) {
    section = 'Removed';
  } else if (/^(security|keamanan)\b/i.test(subject)) {
    section = 'Security';
  } else if (/^(deprecate|usang)\b/i.test(subject)) {
    section = 'Deprecated';
  }

  return {
    hash: commit.hash,
    bump: breaking ? 'major' : 'patch',
    section,
    entry: formatCommitEntry(subject, undefined, commit.hash, breaking),
    breaking,
    ignored: false,
  };
}

export function extractUnreleasedSections(changelogMarkdown: string): ChangelogSections {
  const sections = createEmptyChangelogSections();
  const lines = changelogMarkdown.replace(/\r\n/g, '\n').split('\n');
  const startIdx = lines.findIndex((line) => /^## \[Unreleased\]\s*$/.test(line));
  if (startIdx === -1) return sections;

  let activeSection: ChangelogSectionName | null = null;
  for (let i = startIdx + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^## \[/.test(line) || /^\[[^\]]+\]:\s+/.test(line)) {
      break;
    }
    const headingMatch = line.match(/^###\s+(Added|Changed|Deprecated|Removed|Fixed|Security)\s*$/);
    if (headingMatch) {
      activeSection = headingMatch[1] as ChangelogSectionName;
      continue;
    }
    const bulletMatch = line.match(/^\s*[-*]\s+(.+)$/);
    if (bulletMatch && activeSection) {
      const item = bulletMatch[1].trim();
      if (item) {
        sections[activeSection].push(item);
      }
    }
  }

  return sections;
}

export function hasAnyChangelogEntries(sections: ChangelogSections): boolean {
  return CHANGELOG_SECTION_ORDER.some((name) => sections[name].length > 0);
}

export function renderChangelogSections(sections: ChangelogSections): string {
  const blocks: string[] = [];
  for (const name of CHANGELOG_SECTION_ORDER) {
    const items = sections[name];
    if (items.length === 0) continue;
    blocks.push(`### ${name}\n\n${items.map((item) => `- ${item}`).join('\n')}`);
  }
  return blocks.join('\n\n');
}

export function determineReleasePlan(params: {
  currentVersion: string;
  commits: CommitInput[];
  existingChangelog?: string;
  forcedBump?: Exclude<BumpLevel, 'none'>;
}): ReleasePlan {
  const currentVersion = formatSemVer(parseSemVer(params.currentVersion));
  const sections = params.existingChangelog
    ? extractUnreleasedSections(params.existingChangelog)
    : createEmptyChangelogSections();

  let bump: BumpLevel = 'none';

  // Perhitungkan entri manual pada [Unreleased] sesuai aturan Semantic Versioning
  for (const name of CHANGELOG_SECTION_ORDER) {
    for (const item of sections[name]) {
      if (/\*\*breaking\*\*|breaking change/i.test(item)) {
        bump = maxBump(bump, 'major');
      } else if (name === 'Added' || name === 'Deprecated') {
        bump = maxBump(bump, 'minor');
      } else {
        bump = maxBump(bump, 'patch');
      }
    }
  }

  const seenEntries = new Set<string>(
    CHANGELOG_SECTION_ORDER.flatMap((name) => sections[name].map((entry) => entry.toLowerCase())),
  );

  let consideredCommits = 0;
  for (const commit of params.commits) {
    const parsed = parseCommitForChangelog(commit);
    if (parsed.ignored) continue;
    consideredCommits += 1;
    bump = maxBump(bump, parsed.bump);

    const key = parsed.entry.toLowerCase();
    if (parsed.entry && !seenEntries.has(key)) {
      seenEntries.add(key);
      sections[parsed.section].push(parsed.entry);
    }
  }

  if (params.forcedBump) {
    bump = params.forcedBump;
    if (!hasAnyChangelogEntries(sections)) {
      sections.Changed.push(`Rilis otomatis terjadwal/manual (${params.forcedBump}).`);
    }
  }

  const nextVersion = bumpSemVer(currentVersion, bump);
  return {
    currentVersion,
    nextVersion,
    bump,
    changed: bump !== 'none' && nextVersion !== currentVersion,
    sections,
    consideredCommits,
  };
}

export function updateChangelogMarkdown(
  existingChangelog: string,
  params: {
    nextVersion: string;
    previousVersion?: string;
    releaseDate: string;
    sections: ChangelogSections;
    repositoryUrl?: string;
  },
): { updatedChangelog: string; releaseSectionMarkdown: string } {
  const nextVersion = formatSemVer(parseSemVer(params.nextVersion));
  const renderedSections = renderChangelogSections(params.sections);
  const releaseSectionMarkdown = renderedSections
    ? `## [${nextVersion}] - ${params.releaseDate}\n\n${renderedSections}`
    : `## [${nextVersion}] - ${params.releaseDate}\n\n### Changed\n\n- Pembaruan pemeliharaan otomatis.`;

  const normalized = (existingChangelog || '').replace(/\r\n/g, '\n').trim();
  const defaultHeader = [
    '# Changelog',
    '',
    'Semua perubahan penting pada proyek **Bookmark Rules** dicatat dalam berkas ini.',
    '',
    'Format berkas ini mengikuti standar [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),',
    'dan proyek ini mematuhi [Semantic Versioning](https://semver.org/spec/v2.0.0.html).',
    '',
    '## [Unreleased]',
  ].join('\n');

  const source = normalized.includes('## [Unreleased]')
    ? normalized
    : `${defaultHeader}\n\n${normalized}`.trim();

  // Pisahkan bagian reference links di bawah agar bisa diperbarui bersih
  const linkLines: string[] = [];
  const bodyLines: string[] = [];
  for (const line of source.split('\n')) {
    if (/^\[[^\]]+\]:\s+https?:\/\//.test(line.trim())) {
      linkLines.push(line.trim());
    } else {
      bodyLines.push(line);
    }
  }

  const unreleasedIdx = bodyLines.findIndex((line) => /^## \[Unreleased\]\s*$/.test(line));
  let nextReleaseIdx = bodyLines.length;
  if (unreleasedIdx !== -1) {
    for (let i = unreleasedIdx + 1; i < bodyLines.length; i += 1) {
      if (/^## \[/.test(bodyLines[i])) {
        nextReleaseIdx = i;
        break;
      }
    }
  }

  const beforeUnreleased = unreleasedIdx !== -1 ? bodyLines.slice(0, unreleasedIdx + 1) : [defaultHeader];
  const historicalLines = bodyLines.slice(nextReleaseIdx);

  const combinedBodyParts = [
    beforeUnreleased.join('\n').trimEnd(),
    releaseSectionMarkdown,
    historicalLines.join('\n').trim(),
  ].filter((part) => part.length > 0);
  const updatedBody = combinedBodyParts.join('\n\n');

  // Perbarui tautan perbandingan Keep a Changelog jika URL repositori tersedia
  const cleanRepoUrl = params.repositoryUrl?.replace(/\/+$/, '');
  const updatedLinks = new Map<string, string>();
  for (const line of linkLines) {
    const match = line.match(/^\[([^\]]+)\]:\s+(.+)$/);
    if (match) {
      updatedLinks.set(match[1], match[2]);
    }
  }

  if (cleanRepoUrl) {
    const prevVersion = params.previousVersion
      ? formatSemVer(parseSemVer(params.previousVersion))
      : undefined;
    const orderedLinks: string[] = [
      `[Unreleased]: ${cleanRepoUrl}/compare/v${nextVersion}...HEAD`,
      prevVersion
        ? `[${nextVersion}]: ${cleanRepoUrl}/compare/v${prevVersion}...v${nextVersion}`
        : `[${nextVersion}]: ${cleanRepoUrl}/releases/tag/v${nextVersion}`,
    ];
    for (const [label, url] of updatedLinks.entries()) {
      if (label !== 'Unreleased' && label !== nextVersion) {
        orderedLinks.push(`[${label}]: ${url}`);
      }
    }
    return {
      updatedChangelog: `${updatedBody.trim()}\n\n${orderedLinks.join('\n')}\n`,
      releaseSectionMarkdown,
    };
  }

  const preservedLinksBlock = linkLines.length > 0 ? `\n\n${linkLines.join('\n')}` : '';
  return {
    updatedChangelog: `${updatedBody.trim()}${preservedLinksBlock}\n`,
    releaseSectionMarkdown,
  };
}

export function extractVersionSectionFromChangelog(
  changelogMarkdown: string,
  version: string,
): string | null {
  const cleanVersion = formatSemVer(parseSemVer(version));
  const lines = changelogMarkdown.replace(/\r\n/g, '\n').split('\n');
  const headingPrefix = `## [${cleanVersion}]`;
  const startIdx = lines.findIndex((line) => line.trim().startsWith(headingPrefix));
  if (startIdx === -1) return null;

  const collected: string[] = [];
  for (let i = startIdx + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^## \[/.test(line) || /^\[[^\]]+\]:\s+/.test(line)) {
      break;
    }
    collected.push(line);
  }

  const content = collected.join('\n').trim();
  return content.length > 0 ? content : null;
}
