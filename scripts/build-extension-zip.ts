import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  SEED_CATEGORIES,
  SEED_DOMAIN_ALIASES,
  SEED_RULES,
  SEED_SETTINGS,
  SEED_TAGS,
} from '../src/data/seedData';
import { validateMv3ExtensionBundle } from '../src/engine/mv3Validator';
import { extractVersionSectionFromChangelog } from '../src/engine/versioning';
import {
  buildExtensionPackageFiles,
  CHROME_BRAVE_MANIFEST,
  EXTENSION_ZIP_ROOT_FOLDER,
} from '../src/extension/manifestTemplate';
import { buildZipArchive } from '../src/utils/zipBuilder';

export const EXTENSION_ZIP_FILENAME = 'bookmark-rules-chrome-brave-mv3.zip';
export const EXTENSION_SHA256_FILENAME = `${EXTENSION_ZIP_FILENAME}.sha256`;
export const RELEASE_NOTES_FILENAME = 'RELEASE_NOTES.md';

export interface ExtensionReleaseBuildOptions {
  outputDir?: string;
  commitSha?: string;
  repository?: string;
  builtAtIso?: string;
  changelogPath?: string;
}

export interface ExtensionReleaseBuildResult {
  version: string;
  rootFolder: string;
  fileCount: number;
  zipPath: string;
  sha256Path: string;
  releaseNotesPath: string;
  zipBytes: number;
  sha256: string;
}

export function buildExtensionReleaseNotes(params: {
  version: string;
  rootFolder: string;
  fileCount: number;
  zipBytes: number;
  sha256: string;
  commitSha?: string;
  repository?: string;
  builtAtIso: string;
  changelogSection?: string | null;
}): string {
  const shortSha = params.commitSha ? params.commitSha.slice(0, 7) : 'local';
  const commitLine =
    params.commitSha && params.repository
      ? `- **Commit**: [\`${shortSha}\`](https://github.com/${params.repository}/commit/${params.commitSha})`
      : `- **Commit**: \`${shortSha}\``;
  const directDownloadLine = params.repository
    ? `- **Tautan unduh langsung**: https://github.com/${params.repository}/releases/latest/download/${EXTENSION_ZIP_FILENAME}`
    : `- **Nama berkas**: \`${EXTENSION_ZIP_FILENAME}\``;
  const sizeKb = (params.zipBytes / 1024).toFixed(1);

  const lines = [
    `# Bookmark Rules MV3 — v${params.version}`,
    '',
    'Paket ekstensi Chrome & Brave (Manifest V3) ini dibangun dan diberi versi otomatis menggunakan **Semantic Versioning** & **Keep a Changelog** setiap kali ada commit ke branch `main`.',
    '',
  ];

  if (params.changelogSection) {
    lines.push('## Catatan Perubahan (Keep a Changelog)', '', params.changelogSection, '');
  }

  lines.push(
    '## Informasi Build',
    `- **Versi Manifest (SemVer)**: \`v${params.version}\``,
    commitLine,
    `- **Waktu Build (UTC)**: \`${params.builtAtIso}\``,
    `- **Jumlah Berkas Bundel**: ${params.fileCount} berkas di dalam folder \`${params.rootFolder}/\``,
    `- **Ukuran ZIP**: ${sizeKb} KB (${params.zipBytes} bytes)`,
    `- **SHA-256**: \`${params.sha256}\``,
    directDownloadLine,
    '',
    '## Cara Memasang di Chrome / Brave',
    `1. Unduh \`${EXTENSION_ZIP_FILENAME}\` dari aset rilis ini.`,
    `2. Ekstrak file ZIP — seluruh berkas otomatis tersusun rapi di dalam satu folder \`${params.rootFolder}/\`.`,
    '3. Buka `chrome://extensions` (Chrome) atau `brave://extensions` (Brave) lalu aktifkan **Developer mode**.',
    `4. Klik **Load unpacked** dan pilih folder \`${params.rootFolder}\`.`,
    '',
  );

  return lines.join('\n');
}

export function buildExtensionReleaseArtifacts(
  options: ExtensionReleaseBuildOptions = {},
): ExtensionReleaseBuildResult {
  const outputDir = path.resolve(options.outputDir ?? path.join('dist', 'extension'));
  const builtAtIso = options.builtAtIso ?? new Date().toISOString();

  const packageFiles = buildExtensionPackageFiles({
    rules: SEED_RULES,
    categories: SEED_CATEGORIES,
    tags: SEED_TAGS,
    domainAliases: SEED_DOMAIN_ALIASES,
    settings: SEED_SETTINGS,
  });

  const validation = validateMv3ExtensionBundle(packageFiles);
  if (!validation.valid) {
    const failedSummary = validation.checks
      .filter((check) => !check.passed)
      .map((check) => `- ${check.label}: ${check.detail}`)
      .join('\n');
    throw new Error(`Validasi bundel MV3 gagal sebelum pembuatan ZIP:\n${failedSummary}`);
  }

  const zipBuffer = buildZipArchive(packageFiles, {
    rootFolder: EXTENSION_ZIP_ROOT_FOLDER,
  });
  const sha256 = createHash('sha256').update(zipBuffer).digest('hex');

  fs.mkdirSync(outputDir, { recursive: true });

  const zipPath = path.join(outputDir, EXTENSION_ZIP_FILENAME);
  const sha256Path = path.join(outputDir, EXTENSION_SHA256_FILENAME);
  const releaseNotesPath = path.join(outputDir, RELEASE_NOTES_FILENAME);

  fs.writeFileSync(zipPath, zipBuffer);
  fs.writeFileSync(sha256Path, `${sha256}  ${EXTENSION_ZIP_FILENAME}\n`, 'utf8');

  const resolvedChangelogPath = path.resolve(options.changelogPath ?? 'CHANGELOG.md');
  const changelogSection = fs.existsSync(resolvedChangelogPath)
    ? extractVersionSectionFromChangelog(
        fs.readFileSync(resolvedChangelogPath, 'utf8'),
        CHROME_BRAVE_MANIFEST.version,
      )
    : null;

  const releaseNotes = buildExtensionReleaseNotes({
    version: CHROME_BRAVE_MANIFEST.version,
    rootFolder: EXTENSION_ZIP_ROOT_FOLDER,
    fileCount: packageFiles.length,
    zipBytes: zipBuffer.length,
    sha256,
    commitSha: options.commitSha,
    repository: options.repository,
    builtAtIso,
    changelogSection,
  });
  fs.writeFileSync(releaseNotesPath, releaseNotes, 'utf8');

  return {
    version: CHROME_BRAVE_MANIFEST.version,
    rootFolder: EXTENSION_ZIP_ROOT_FOLDER,
    fileCount: packageFiles.length,
    zipPath,
    sha256Path,
    releaseNotesPath,
    zipBytes: zipBuffer.length,
    sha256,
  };
}

function isExecutedDirectly(): boolean {
  const entryArg = process.argv[1];
  if (!entryArg) return false;
  return import.meta.url === pathToFileURL(path.resolve(entryArg)).href;
}

if (isExecutedDirectly()) {
  const outFlagIndex = process.argv.indexOf('--out');
  const outputDir =
    outFlagIndex !== -1 && process.argv[outFlagIndex + 1]
      ? process.argv[outFlagIndex + 1]
      : undefined;

  const result = buildExtensionReleaseArtifacts({
    outputDir,
    commitSha: process.env.GITHUB_SHA,
    repository: process.env.GITHUB_REPOSITORY,
  });

  console.log(
    `[build-extension-zip] Berhasil membangun v${result.version} (${result.fileCount} berkas dalam ${result.rootFolder}/)`,
  );
  console.log(`[build-extension-zip] ZIP   : ${result.zipPath} (${result.zipBytes} bytes)`);
  console.log(`[build-extension-zip] SHA256: ${result.sha256}`);
}
