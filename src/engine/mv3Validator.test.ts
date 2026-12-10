import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  SEED_CATEGORIES,
  SEED_DOMAIN_ALIASES,
  SEED_RULES,
  SEED_SETTINGS,
  SEED_TAGS,
} from '../data/seedData';
import {
  buildExtensionPackageFiles,
  EXTENSION_ZIP_ROOT_FOLDER,
} from '../extension/manifestTemplate';
import { buildZipArchive } from '../utils/zipBuilder';
import { validateMv3ExtensionBundle } from './mv3Validator';

test('[Bundel Ekstensi MV3] Mengekstrak dan menjalankan tests/extension-self-test.mjs di Node ESM', () => {
  const files = buildExtensionPackageFiles({
    rules: SEED_RULES,
    categories: SEED_CATEGORIES,
    tags: SEED_TAGS,
    domainAliases: SEED_DOMAIN_ALIASES,
    settings: SEED_SETTINGS,
  });

  const report = validateMv3ExtensionBundle(files);
  assert.equal(report.valid, true, 'Bundel MV3 harus lulus seluruh validasi statis');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookmark-rules-mv3-'));
  try {
    for (const file of files) {
      const fullPath = path.join(tmpDir, file.name);
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      fs.writeFileSync(fullPath, file.content);
    }

    for (const file of files) {
      if (file.name.endsWith('.js') || file.name.endsWith('.mjs')) {
        execFileSync(process.execPath, ['--check', path.join(tmpDir, file.name)], {
          encoding: 'utf8',
          timeout: 5000,
        });
      }
    }

    const stdout = execFileSync(
      process.execPath,
      [path.join(tmpDir, 'tests/extension-self-test.mjs')],
      { encoding: 'utf8', timeout: 10000 },
    );

    assert.match(stdout, /pengujian mandiri ekstensi Chrome\/Brave LULUS/i);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('[Bundel Ekstensi MV3] Validator mendeteksi berkas service worker hilang dan kunci MV2 usang', () => {
  const brokenFiles = [
    {
      name: 'manifest.json',
      content: JSON.stringify({
        manifest_version: 2,
        name: 'Broken',
        version: '1.0.0',
        browser_action: {},
        background: { service_worker: 'missing-sw.js' },
        action: { default_popup: 'popup.html' },
      }),
    },
    { name: 'popup.html', content: '<html><body>No script</body></html>' },
  ];

  const report = validateMv3ExtensionBundle(brokenFiles);
  assert.equal(report.valid, false);
  assert.equal(report.checks.find((c) => c.id === 'manifest-json-valid')?.passed, false);
  assert.equal(report.checks.find((c) => c.id === 'no-mv2-deprecated')?.passed, false);
  assert.equal(report.checks.find((c) => c.id === 'bundle-file-references')?.passed, false);
});

test('[Bundel Ekstensi MV3] Arsip ZIP membungkus seluruh berkas dalam satu folder tunggal tanpa file berserakan', () => {
  const files = buildExtensionPackageFiles({
    rules: SEED_RULES,
    categories: SEED_CATEGORIES,
    tags: SEED_TAGS,
    domainAliases: SEED_DOMAIN_ALIASES,
    settings: SEED_SETTINGS,
  });

  const zipBytes = buildZipArchive(files, { rootFolder: EXTENSION_ZIP_ROOT_FOLDER });
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  const decoder = new TextDecoder();

  // Read EOCD (last 22 bytes)
  const eocdOffset = zipBytes.length - 22;
  assert.equal(view.getUint32(eocdOffset, true), 0x06054b50, 'Signature EOCD ZIP harus valid');
  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);

  const entryNames: string[] = [];
  let cursor = cdOffset;
  for (let i = 0; i < totalEntries; i++) {
    assert.equal(view.getUint32(cursor, true), 0x02014b50, 'Signature Central Directory harus valid');
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const name = decoder.decode(zipBytes.subarray(cursor + 46, cursor + 46 + nameLen));
    entryNames.push(name);
    cursor += 46 + nameLen + extraLen + commentLen;
  }

  const expectedPrefix = `${EXTENSION_ZIP_ROOT_FOLDER}/`;
  assert.ok(entryNames.includes(expectedPrefix), 'Direktori akar wajib ada di dalam ZIP');
  assert.ok(
    entryNames.includes(`${expectedPrefix}manifest.json`),
    'manifest.json harus berada di dalam folder akar',
  );
  assert.ok(
    entryNames.includes(`${expectedPrefix}tests/extension-self-test.mjs`),
    'Skrip uji harus berada di dalam subfolder tests/',
  );
  for (const name of entryNames) {
    assert.ok(
      name.startsWith(expectedPrefix),
      `Berkas "${name}" tidak boleh berserakan di luar folder "${expectedPrefix}"`,
    );
  }
});
