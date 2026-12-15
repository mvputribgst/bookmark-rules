import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  buildExtensionReleaseArtifacts,
  EXTENSION_SHA256_FILENAME,
  EXTENSION_ZIP_FILENAME,
  RELEASE_NOTES_FILENAME,
} from '../../scripts/build-extension-zip';
import { EXTENSION_ZIP_ROOT_FOLDER } from '../extension/manifestTemplate';

test('[Release Otomatis] Skrip build menghasilkan ZIP berfolder tunggal, checksum SHA-256, dan catatan rilis', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookmark-rules-release-'));
  try {
    const result = buildExtensionReleaseArtifacts({
      outputDir: tempDir,
      commitSha: '1234567890abcdef1234567890abcdef12345678',
      repository: 'example-user/bookmark-rules',
      builtAtIso: '2026-12-10T12:00:00.000Z',
    });

    assert.equal(path.basename(result.zipPath), EXTENSION_ZIP_FILENAME);
    assert.equal(path.basename(result.sha256Path), EXTENSION_SHA256_FILENAME);
    assert.equal(path.basename(result.releaseNotesPath), RELEASE_NOTES_FILENAME);
    assert.equal(result.rootFolder, EXTENSION_ZIP_ROOT_FOLDER);
    assert.ok(fs.existsSync(result.zipPath), 'File ZIP harus tercipta');
    assert.ok(fs.existsSync(result.sha256Path), 'File SHA-256 harus tercipta');
    assert.ok(fs.existsSync(result.releaseNotesPath), 'File RELEASE_NOTES.md harus tercipta');

    const zipBytes = fs.readFileSync(result.zipPath);
    assert.equal(zipBytes.length, result.zipBytes);
    assert.equal(zipBytes[0], 0x50);
    assert.equal(zipBytes[1], 0x4b);
    assert.equal(zipBytes[2], 0x03);
    assert.equal(zipBytes[3], 0x04);

    // Pastikan entri pertama di ZIP adalah folder root tunggal
    const firstNameLen = zipBytes[26] | (zipBytes[27] << 8);
    const firstName = new TextDecoder().decode(zipBytes.subarray(30, 30 + firstNameLen));
    assert.equal(firstName, `${EXTENSION_ZIP_ROOT_FOLDER}/`);

    // Pastikan checksum SHA-256 cocok 100%
    const expectedHash = createHash('sha256').update(zipBytes).digest('hex');
    assert.equal(result.sha256, expectedHash);
    const shaFileContent = fs.readFileSync(result.sha256Path, 'utf8').trim();
    assert.equal(shaFileContent, `${expectedHash}  ${EXTENSION_ZIP_FILENAME}`);

    // Pastikan catatan rilis memuat tautan unduh langsung dan instruksi folder
    const notes = fs.readFileSync(result.releaseNotesPath, 'utf8');
    assert.ok(notes.includes('1234567'), 'Catatan rilis harus menampilkan short SHA');
    assert.ok(
      notes.includes(
        `https://github.com/example-user/bookmark-rules/releases/latest/download/${EXTENSION_ZIP_FILENAME}`,
      ),
      'Catatan rilis harus memuat tautan unduh langsung releases/latest/download',
    );
    assert.ok(notes.includes(`${EXTENSION_ZIP_ROOT_FOLDER}/`), 'Catatan rilis harus menyebut folder root');
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('[Release Otomatis] Workflow GitHub Actions terkonfigurasi tag-only SemVer, Keep a Changelog, dan GitHub Release latest tanpa commit balik ke main', () => {
  const workflowPath = path.resolve('.github', 'workflows', 'release-extension-latest.yml');
  assert.ok(fs.existsSync(workflowPath), 'Workflow release-extension-latest.yml harus ada');

  const yaml = fs.readFileSync(workflowPath, 'utf8');
  assert.ok(yaml.includes('branches:') && yaml.includes('- main'), 'Harus terpicu pada push ke main');
  assert.ok(yaml.includes('workflow_dispatch:'), 'Harus mendukung pemicu manual workflow_dispatch');
  assert.ok(yaml.includes('contents: write'), 'Harus memiliki izin contents: write untuk push tag & release');
  assert.ok(yaml.includes('npm run release:bump'), 'Harus menghitung SemVer dan menyusun catatan Keep a Changelog');
  assert.ok(yaml.includes('npm run build:extension'), 'Harus menjalankan npm run build:extension');
  assert.ok(!yaml.includes('git commit'), 'Tidak boleh membuat commit bot balik ke branch main');
  assert.ok(!yaml.includes('git push origin HEAD:main'), 'Tidak boleh mendorong commit balik ke branch main');
  assert.ok(yaml.includes('gh release upload'), 'Harus memperbarui aset release dengan --clobber');
  assert.ok(yaml.includes('--clobber'), 'Upload aset harus menimpa file lama dengan --clobber');
  assert.ok(yaml.includes('--latest'), 'Release SemVer terbaru harus ditandai sebagai --latest');
  assert.ok(yaml.includes('refs/tags/${RELEASE_TAG}'), 'Tag SemVer vX.Y.Z harus didorong ke origin');
});
