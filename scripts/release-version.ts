import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  type BumpLevel,
  type CommitInput,
  determineReleasePlan,
  isAutomatedReleaseCommit,
  pickHigherSemVer,
  type ReleasePlan,
  updateChangelogMarkdown,
} from '../src/engine/versioning';

export interface RunReleaseBumpOptions {
  rootDir?: string;
  commits?: CommitInput[];
  forcedBump?: Exclude<BumpLevel, 'none'>;
  releaseDate?: string;
  repository?: string;
  dryRun?: boolean;
  githubOutputPath?: string;
}

export interface RunReleaseBumpResult {
  plan: ReleasePlan;
  tag: string;
  releaseDate: string;
  updatedFiles: string[];
  releaseSectionMarkdown: string;
}

function readGitLatestSemVerTag(rootDir: string): string | null {
  try {
    const out = execFileSync('git', ['tag', '--list', 'v*.*.*', '--sort=-v:refname'], {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (!out) return null;
    const first = out.split('\n')[0]?.trim();
    return first || null;
  } catch {
    return null;
  }
}

function hasFileChangedSinceTag(rootDir: string, sinceTag: string, relativePath: string): boolean {
  try {
    const diff = execFileSync('git', ['diff', '--name-only', `${sinceTag}..HEAD`, '--', relativePath], {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return diff.length > 0;
  } catch {
    return false;
  }
}

function readGitCommitsSince(rootDir: string, sinceTag: string | null): CommitInput[] {
  try {
    const rangeArgs = sinceTag ? [`${sinceTag}..HEAD`] : ['-n', '25'];
    const raw = execFileSync(
      'git',
      ['log', ...rangeArgs, '--pretty=format:%H%x1f%s%x1f%b%x1e'],
      {
        cwd: rootDir,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      },
    );

    const commits: CommitInput[] = [];
    for (const record of raw.split('\x1e')) {
      const trimmed = record.trim();
      if (!trimmed) continue;
      const [hash = '', subject = '', body = ''] = trimmed.split('\x1f');
      if (!sinceTag && isAutomatedReleaseCommit(subject)) {
        break;
      }
      commits.push({
        hash: hash.trim(),
        subject: subject.trim(),
        body: body.trim(),
      });
    }
    return commits;
  } catch {
    return [];
  }
}

export function runReleaseBump(options: RunReleaseBumpOptions = {}): RunReleaseBumpResult {
  const rootDir = path.resolve(options.rootDir ?? process.cwd());
  const packageJsonPath = path.join(rootDir, 'package.json');
  const versionFilePath = path.join(rootDir, 'src', 'extension', 'version.ts');
  const changelogPath = path.join(rootDir, 'CHANGELOG.md');

  const packageRaw = fs.readFileSync(packageJsonPath, 'utf8');
  const packageJson = JSON.parse(packageRaw) as { version?: string };
  const packageVersion = packageJson.version ?? '1.3.0';

  const existingChangelog = fs.existsSync(changelogPath)
    ? fs.readFileSync(changelogPath, 'utf8')
    : '';

  const latestTag = options.commits ? null : readGitLatestSemVerTag(rootDir);
  const currentVersion = pickHigherSemVer(packageVersion, latestTag);
  const commits = options.commits ?? readGitCommitsSince(rootDir, latestTag);

  // Pada mode tag-only (tanpa commit balik ke main), hanya baca [Unreleased] bila CHANGELOG.md diubah sejak tag terakhir
  const shouldIncludeUnreleased =
    Boolean(options.commits) || !latestTag || hasFileChangedSinceTag(rootDir, latestTag, 'CHANGELOG.md');

  const plan = determineReleasePlan({
    currentVersion,
    commits,
    existingChangelog: shouldIncludeUnreleased ? existingChangelog : undefined,
    forcedBump: options.forcedBump,
  });

  const releaseDate = options.releaseDate ?? new Date().toISOString().slice(0, 10);
  const repositoryUrl = options.repository
    ? `https://github.com/${options.repository.replace(/^https?:\/\/github\.com\//, '').replace(/\/+$/, '')}`
    : undefined;

  const { updatedChangelog, releaseSectionMarkdown } = updateChangelogMarkdown(existingChangelog, {
    nextVersion: plan.nextVersion,
    previousVersion: plan.changed ? plan.currentVersion : undefined,
    releaseDate,
    sections: plan.sections,
    repositoryUrl,
  });

  const updatedFiles: string[] = [];

  if (plan.changed && !options.dryRun) {
    // 1. Update package.json version cleanly
    const updatedPackageRaw = packageRaw.replace(
      /("version"\s*:\s*")([^"]+)(")/,
      `$1${plan.nextVersion}$3`,
    );
    fs.writeFileSync(packageJsonPath, updatedPackageRaw, 'utf8');
    updatedFiles.push(packageJsonPath);

    // 2. Update src/extension/version.ts
    const versionModuleContent = [
      '// Sumber tunggal versi Semantic Versioning (SemVer 2.0.0) untuk manifest ekstensi & paket rilis.',
      '// Dikelola otomatis oleh scripts/release-version.ts saat rilis.',
      `export const EXTENSION_VERSION = '${plan.nextVersion}';`,
      '',
    ].join('\n');
    fs.mkdirSync(path.dirname(versionFilePath), { recursive: true });
    fs.writeFileSync(versionFilePath, versionModuleContent, 'utf8');
    updatedFiles.push(versionFilePath);

    // 3. Update CHANGELOG.md (Keep a Changelog)
    fs.writeFileSync(changelogPath, updatedChangelog, 'utf8');
    updatedFiles.push(changelogPath);
  }

  const tag = `v${plan.nextVersion}`;

  if (options.githubOutputPath) {
    const outputLines = [
      `version=${plan.nextVersion}`,
      `tag=${tag}`,
      `previous_version=${plan.currentVersion}`,
      `bump=${plan.bump}`,
      `changed=${String(plan.changed)}`,
    ].join('\n');
    fs.appendFileSync(options.githubOutputPath, `${outputLines}\n`, 'utf8');
  }

  return {
    plan,
    tag,
    releaseDate,
    updatedFiles,
    releaseSectionMarkdown,
  };
}

function parseCliFlag(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  if (index === -1) return undefined;
  return args[index + 1];
}

function isExecutedDirectly(): boolean {
  const entryArg = process.argv[1];
  if (!entryArg) return false;
  return import.meta.url === pathToFileURL(path.resolve(entryArg)).href;
}

if (isExecutedDirectly()) {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const rawBump = parseCliFlag(args, '--bump');
  let forcedBump: Exclude<BumpLevel, 'none'> | undefined;
  if (rawBump && rawBump !== 'auto') {
    if (rawBump === 'major' || rawBump === 'minor' || rawBump === 'patch') {
      forcedBump = rawBump;
    } else {
      throw new Error(`Argumen --bump tidak valid: "${rawBump}" (gunakan auto|patch|minor|major)`);
    }
  }

  const result = runReleaseBump({
    forcedBump,
    dryRun,
    releaseDate: parseCliFlag(args, '--date'),
    repository: parseCliFlag(args, '--repo') ?? process.env.GITHUB_REPOSITORY,
    githubOutputPath: parseCliFlag(args, '--github-output') ?? process.env.GITHUB_OUTPUT,
  });

  if (result.plan.changed) {
    console.log(
      `[release-version] SemVer ${result.plan.currentVersion} -> ${result.plan.nextVersion} (${result.plan.bump}, ${result.plan.consideredCommits} commit)${dryRun ? ' [DRY-RUN]' : ''}`,
    );
  } else {
    console.log(
      `[release-version] Tidak ada perubahan baru untuk dinaikkan (tetap di v${result.plan.currentVersion})`,
    );
  }
}
