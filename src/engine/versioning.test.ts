import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runReleaseBump } from '../../scripts/release-version';
import {
  bumpSemVer,
  compareSemVer,
  determineReleasePlan,
  extractUnreleasedSections,
  extractVersionSectionFromChangelog,
  parseCommitForChangelog,
  parseSemVer,
  pickHigherSemVer,
  updateChangelogMarkdown,
} from './versioning';

test('[SemVer] parseSemVer, compareSemVer, pickHigherSemVer, dan bumpSemVer mengikuti SemVer 2.0.0', () => {
  assert.deepEqual(parseSemVer('1.3.0'), { major: 1, minor: 3, patch: 0 });
  assert.deepEqual(parseSemVer('v2.10.4'), { major: 2, minor: 10, patch: 4 });
  assert.ok(compareSemVer('1.4.1', '1.4.0') > 0);
  assert.ok(compareSemVer('1.4.0', '1.10.0') < 0);
  assert.equal(pickHigherSemVer('1.4.0', 'v1.5.2'), '1.5.2');
  assert.equal(pickHigherSemVer('1.6.0', 'v1.5.2'), '1.6.0');
  assert.equal(bumpSemVer('1.3.0', 'patch'), '1.3.1');
  assert.equal(bumpSemVer('1.3.4', 'minor'), '1.4.0');
  assert.equal(bumpSemVer('1.3.4', 'major'), '2.0.0');
  assert.equal(bumpSemVer('1.3.4', 'none'), '1.3.4');
  assert.throws(() => parseSemVer('1.3'), /tidak valid/i);
});

test('[Keep a Changelog] Mengelompokkan Conventional Commits & commit biasa ke bagian Keep a Changelog', () => {
  const feat = parseCommitForChangelog({
    hash: 'abcdef123456',
    subject: 'feat(popup): tambah tombol simpan cepat dengan tag',
  });
  assert.equal(feat.bump, 'minor');
  assert.equal(feat.section, 'Added');
  assert.ok(feat.entry.includes('**popup**'));
  assert.ok(feat.entry.includes('`abcdef1`'));

  const fix = parseCommitForChangelog({
    hash: '11223344',
    subject: 'fix: cegah duplikasi folder saat sync paralel',
  });
  assert.equal(fix.bump, 'patch');
  assert.equal(fix.section, 'Fixed');

  const breaking = parseCommitForChangelog({
    hash: '99887766',
    subject: 'feat!: ubah skema penyimpanan aturan ke v2',
  });
  assert.equal(breaking.bump, 'major');
  assert.equal(breaking.breaking, true);
  assert.ok(breaking.entry.startsWith('**BREAKING**: '));

  const plainIndo = parseCommitForChangelog({
    hash: '55443322',
    subject: 'perbaiki tampilan badge di halaman opsi',
  });
  assert.equal(plainIndo.bump, 'patch');
  assert.equal(plainIndo.section, 'Fixed');

  const releaseCommit = parseCommitForChangelog({
    hash: '00001111',
    subject: 'chore(release): v1.3.1 [skip ci]',
  });
  assert.equal(releaseCommit.ignored, true);
  assert.equal(releaseCommit.bump, 'none');
});

test('[Keep a Changelog] Menggabungkan [Unreleased] manual + commit dan memperbarui tautan perbandingan', () => {
  const existing = `# Changelog

Format mengikuti [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Security

- Validasi ketat skema impor JSON dari payload tidak tepercaya.

## [1.3.0] - 2026-12-15

### Added

- Fitur awal ekstensi.
`;

  const unreleased = extractUnreleasedSections(existing);
  assert.equal(unreleased.Security.length, 1);

  const plan = determineReleasePlan({
    currentVersion: '1.3.0',
    existingChangelog: existing,
    commits: [
      { hash: 'a1b2c3d4', subject: 'fix: perbaiki pembacaan tag pada judul' },
      { hash: 'e5f6a7b8', subject: 'feat: tambah ikon PNG ekstensi resmi' },
    ],
  });

  assert.equal(plan.bump, 'minor');
  assert.equal(plan.nextVersion, '1.4.0');
  assert.equal(plan.changed, true);

  const { updatedChangelog } = updateChangelogMarkdown(existing, {
    nextVersion: plan.nextVersion,
    previousVersion: plan.currentVersion,
    releaseDate: '2026-12-16',
    sections: plan.sections,
    repositoryUrl: 'https://github.com/user/bookmark-rules',
  });

  assert.ok(updatedChangelog.includes('## [Unreleased]\n\n## [1.4.0] - 2026-12-16'));
  assert.ok(updatedChangelog.includes('### Added'));
  assert.ok(updatedChangelog.includes('### Fixed'));
  assert.ok(updatedChangelog.includes('### Security'));
  assert.ok(updatedChangelog.includes('[Unreleased]: https://github.com/user/bookmark-rules/compare/v1.4.0...HEAD'));
  assert.ok(updatedChangelog.includes('[1.4.0]: https://github.com/user/bookmark-rules/compare/v1.3.0...v1.4.0'));

  const extracted = extractVersionSectionFromChangelog(updatedChangelog, '1.4.0');
  assert.ok(extracted && extracted.includes('Tambah ikon PNG ekstensi resmi'));
});

test('[Release CLI] runReleaseBump memperbarui package.json, src/extension/version.ts, CHANGELOG.md, dan GITHUB_OUTPUT', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookmark-rules-semver-cli-'));
  try {
    fs.mkdirSync(path.join(tempDir, 'src', 'extension'), { recursive: true });
    fs.writeFileSync(
      path.join(tempDir, 'package.json'),
      JSON.stringify({ name: 'test-ext', version: '1.3.0' }, null, 2),
      'utf8',
    );
    fs.writeFileSync(
      path.join(tempDir, 'src', 'extension', 'version.ts'),
      "export const EXTENSION_VERSION = '1.3.0';\n",
      'utf8',
    );
    fs.writeFileSync(
      path.join(tempDir, 'CHANGELOG.md'),
      '# Changelog\n\n## [Unreleased]\n\n## [1.3.0] - 2026-12-15\n\n### Added\n\n- Rilis awal.\n',
      'utf8',
    );
    const ghOutputPath = path.join(tempDir, 'github_output.txt');

    const result = runReleaseBump({
      rootDir: tempDir,
      commits: [{ hash: 'deadbeef1234', subject: 'fix(popup): perbaiki fokus keyboard saat Alt+Shift+D' }],
      releaseDate: '2026-12-16',
      repository: 'demo/bookmark-rules',
      githubOutputPath: ghOutputPath,
    });

    assert.equal(result.plan.nextVersion, '1.3.1');
    assert.equal(result.tag, 'v1.3.1');
    assert.equal(result.plan.changed, true);

    const updatedPkg = JSON.parse(fs.readFileSync(path.join(tempDir, 'package.json'), 'utf8')) as {
      version: string;
    };
    assert.equal(updatedPkg.version, '1.3.1');

    const updatedVersionTs = fs.readFileSync(
      path.join(tempDir, 'src', 'extension', 'version.ts'),
      'utf8',
    );
    assert.ok(updatedVersionTs.includes("EXTENSION_VERSION = '1.3.1'"));

    const updatedChangelog = fs.readFileSync(path.join(tempDir, 'CHANGELOG.md'), 'utf8');
    assert.ok(updatedChangelog.includes('## [1.3.1] - 2026-12-16'));
    assert.ok(updatedChangelog.includes('### Fixed'));

    const ghOutput = fs.readFileSync(ghOutputPath, 'utf8');
    assert.ok(ghOutput.includes('version=1.3.1'));
    assert.ok(ghOutput.includes('tag=v1.3.1'));
    assert.ok(ghOutput.includes('bump=patch'));
    assert.ok(ghOutput.includes('changed=true'));
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
