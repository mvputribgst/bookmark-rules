import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { inflateSync } from 'node:zlib';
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
import { MINIMAL_EXTENSION_DEFAULTS } from '../extension/minimalDefaults';
import { getExtensionIconEntries, readPngDimensions } from '../utils/pngIconGenerator';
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

test('[Bundel Ekstensi MV3] Semua ikon PNG (16/32/48/128) ter-encode valid dengan zlib IDAT & preset minimal non-intrusif', () => {
  const icons = getExtensionIconEntries();
  assert.deepEqual(
    icons.map((i) => i.size),
    [16, 32, 48, 128],
  );

  for (const icon of icons) {
    const dims = readPngDimensions(icon.bytes);
    assert.deepEqual(dims, { width: icon.size, height: icon.size });

    // Cari chunk IDAT dan dekompresi dengan zlib.inflateSync standar Node
    const view = new DataView(icon.bytes.buffer, icon.bytes.byteOffset, icon.bytes.byteLength);
    let pos = 8;
    let idatData: Uint8Array | null = null;
    while (pos + 12 <= icon.bytes.length) {
      const length = view.getUint32(pos, false);
      const type = String.fromCharCode(
        icon.bytes[pos + 4],
        icon.bytes[pos + 5],
        icon.bytes[pos + 6],
        icon.bytes[pos + 7],
      );
      if (type === 'IDAT') {
        idatData = icon.bytes.subarray(pos + 8, pos + 8 + length);
        break;
      }
      pos += 12 + length;
    }
    assert.ok(idatData, `Chunk IDAT wajib ada di ${icon.name}`);
    const inflated = inflateSync(idatData);
    assert.equal(inflated.length, (icon.size * 4 + 1) * icon.size);
  }

  // Pastikan preset bawaan produksi seminimal mungkin & non-intrusif
  assert.equal(MINIMAL_EXTENSION_DEFAULTS.rules.length, 1);
  assert.equal(MINIMAL_EXTENSION_DEFAULTS.rules[0].enabled, false);
  assert.equal(MINIMAL_EXTENSION_DEFAULTS.settings.autoSortOnCreate, false);
});

test('[Service Worker MV3] background.js: onInstalled non-destruktif, storageQueue anti-race 10 paralel, dan onRemoved rekursif', async () => {
  const files = buildExtensionPackageFiles(MINIMAL_EXTENSION_DEFAULTS);
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookmark-rules-sw-'));

  try {
    for (const file of files) {
      const target = path.join(tempDir, file.name);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      if (typeof file.content === 'string') {
        fs.writeFileSync(target, file.content, 'utf8');
      } else {
        fs.writeFileSync(target, file.content);
      }
    }

    const storageState: Record<string, unknown> = {};
    const listeners = {
      onInstalled: [] as Array<() => void>,
      onCreated: [] as Array<(id: string, bookmark: Record<string, unknown>) => Promise<void>>,
      onRemoved: [] as Array<(id: string, removeInfo: Record<string, unknown>) => Promise<void>>,
    };

    const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const mockChrome = {
      storage: {
        local: {
          async get(keys: string[]) {
            await delay(2);
            const out: Record<string, unknown> = {};
            for (const k of keys) {
              if (k in storageState) out[k] = structuredClone(storageState[k]);
            }
            return out;
          },
          async set(obj: Record<string, unknown>) {
            await delay(2);
            for (const [k, v] of Object.entries(obj)) {
              storageState[k] = structuredClone(v);
            }
          },
        },
      },
      runtime: {
        onInstalled: {
          addListener(fn: () => void) {
            listeners.onInstalled.push(fn);
          },
        },
        onMessage: {
          addListener() {
            // noop
          },
        },
      },
      bookmarks: {
        onCreated: {
          addListener(fn: (id: string, bookmark: Record<string, unknown>) => Promise<void>) {
            listeners.onCreated.push(fn);
          },
        },
        onRemoved: {
          addListener(fn: (id: string, removeInfo: Record<string, unknown>) => Promise<void>) {
            listeners.onRemoved.push(fn);
          },
        },
        async update() {
          return {};
        },
        async move() {
          return {};
        },
        async getTree() {
          return [{ id: '0', children: [{ id: '1', title: 'Bookmarks Bar', children: [] }] }];
        },
        async getChildren() {
          return [];
        },
        async create(node: Record<string, unknown>) {
          return { id: 'folder-new', ...node };
        },
      },
    };

    const prevChrome = (globalThis as Record<string, unknown>).chrome;
    (globalThis as Record<string, unknown>).chrome = mockChrome;

    try {
      await import(pathToFileURL(path.join(tempDir, 'background.js')).href);

      // 1. onInstalled pertama kali mengisi preset minimal (1 aturan nonaktif, autoSort false)
      assert.equal(listeners.onInstalled.length, 1);
      listeners.onInstalled[0]();
      await delay(30);

      const seededRules = storageState.bookmark_rules_list as Array<{ enabled: boolean }>;
      assert.equal(seededRules.length, 1);
      assert.equal(seededRules[0].enabled, false);
      assert.equal(
        (storageState.bookmark_rules_settings as { autoSortOnCreate: boolean }).autoSortOnCreate,
        false,
      );

      // 2. onInstalled ulang (saat update ekstensi) TIDAK boleh menimpa aturan milik pengguna
      storageState.bookmark_rules_list = [{ id: 'user-custom', name: 'Aturan Pengguna', enabled: true }];
      listeners.onInstalled[0]();
      await delay(30);
      assert.equal((storageState.bookmark_rules_list as Array<{ id: string }>)[0].id, 'user-custom');

      // 3. 10 event onCreated paralel dengan #tag tidak boleh saling menimpa metadata (storageQueue mutex)
      await Promise.all(
        Array.from({ length: 10 }, (_, idx) =>
          listeners.onCreated[0](`bm-${idx}`, {
            id: `bm-${idx}`,
            parentId: '1',
            title: `Artikel Uji ${idx} #tag-${idx}`,
            url: `https://example.com/post/${idx}`,
          }),
        ),
      );
      const metaAfterCreate = storageState.bookmark_rules_metadata as Record<
        string,
        { tags: string[]; category: string }
      >;
      for (let i = 0; i < 10; i++) {
        assert.deepEqual(metaAfterCreate[`bm-${i}`]?.tags, [`tag-${i}`]);
      }

      // 4. onRemoved membersihkan bookmark tunggal DAN seluruh bookmark dalam folder terhapus secara rekursif
      await listeners.onRemoved[0]('bm-0', { node: { id: 'bm-0', title: 'Artikel Uji 0' } });
      await listeners.onRemoved[0]('folder-del', {
        node: {
          id: 'folder-del',
          title: 'Folder Lama',
          children: [
            { id: 'bm-1', url: 'https://example.com/post/1' },
            {
              id: 'sub-folder',
              children: [{ id: 'bm-2', url: 'https://example.com/post/2' }],
            },
          ],
        },
      });
      const metaAfterRemove = storageState.bookmark_rules_metadata as Record<string, unknown>;
      assert.equal('bm-0' in metaAfterRemove, false);
      assert.equal('bm-1' in metaAfterRemove, false);
      assert.equal('bm-2' in metaAfterRemove, false);
      assert.equal('bm-3' in metaAfterRemove, true);
    } finally {
      if (prevChrome === undefined) {
        delete (globalThis as Record<string, unknown>).chrome;
      } else {
        (globalThis as Record<string, unknown>).chrome = prevChrome;
      }
    }
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('[Bundel Ekstensi MV3] options.html & rules-engine.js memuat Analisis Folder Alami dan Paginasi di seluruh panel daftar', async () => {
  const files = buildExtensionPackageFiles(MINIMAL_EXTENSION_DEFAULTS);
  const optionsHtml = String(files.find((f) => f.name === 'options.html')?.content ?? '');
  const optionsJs = String(files.find((f) => f.name === 'options.js')?.content ?? '');
  const rulesEngineJs = String(files.find((f) => f.name === 'rules-engine.js')?.content ?? '');

  assert.ok(optionsHtml.includes('id="panel-analyzer"'), 'Tab Analisis Folder Alami wajib ada di options.html');
  assert.ok(optionsHtml.includes('id="rulesPagination"'), 'Navigasi paginasi aturan wajib ada di options.html');
  assert.ok(optionsHtml.includes('id="analyzerPagination"'), 'Navigasi paginasi analisis folder wajib ada di options.html');
  assert.ok(optionsHtml.includes('id="bookmarksPagination"'), 'Navigasi paginasi bookmark wajib ada di options.html');
  assert.ok(optionsHtml.includes('id="bookmarksPageSizeSelect"'), 'Dropdown per halaman bookmark wajib ada di options.html');
  assert.ok(optionsHtml.includes('id="duplicatesPagination"'), 'Navigasi paginasi duplikat wajib ada di options.html');
  assert.ok(optionsHtml.includes('id="dupPageSizeSelect"'), 'Dropdown per halaman duplikat wajib ada di options.html');
  assert.ok(optionsHtml.includes('id="modalMovePagination"'), 'Navigasi paginasi modal pratinjau sortir wajib ada di options.html');
  assert.ok(!optionsJs.includes('.slice(0, 150)'), 'renderBookmarks tidak boleh memotong daftar secara statis di 150 item');
  assert.ok(optionsJs.includes('analyzeNaturalFolders'), 'options.js wajib memanggil analyzeNaturalFolders');
  assert.ok(optionsJs.includes('paginateList'), 'options.js wajib memakai paginateList untuk paginasi');
  assert.ok(rulesEngineJs.includes('export function analyzeNaturalFolders'), 'rules-engine.js wajib mengekspor analyzeNaturalFolders');
  assert.ok(rulesEngineJs.includes('export function paginateList'), 'rules-engine.js wajib mengekspor paginateList');
});

test('[Stabilitas Ekstensi MV3] background.js: jeda impor HTML, lewati bookmark managed, batch APPLY_SORT_MOVES anti-duplikat folder & GC metadata yatim', async () => {
  const files = buildExtensionPackageFiles(MINIMAL_EXTENSION_DEFAULTS);
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookmark-rules-stability-'));

  try {
    for (const file of files) {
      const target = path.join(tempDir, file.name);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, file.content);
    }

    const storageState: Record<string, unknown> = {
      bookmark_rules_list: [
        {
          id: 'r-gh',
          name: 'GitHub Dev',
          enabled: true,
          priority: 1,
          domainPattern: 'github.com',
          pathPattern: '',
          pathMatchType: 'contains',
          titleKeyword: '',
          matchTags: [],
          matchCategory: '',
          targetFolderPath: 'Kerja / Riset / 2026',
          assignTags: ['dev'],
          assignCategory: 'Kerja',
        },
      ],
      bookmark_rules_settings: { autoSortOnCreate: true, confirmBeforeManualSort: true },
      bookmark_rules_metadata: {
        'live-1': { tags: ['lama'], category: '' },
        'orphan-999': { tags: ['yatim'], category: 'Lama' },
      },
      bookmark_rules_tags: ['lama'],
    };

    interface MockNode {
      id: string;
      parentId?: string;
      title: string;
      url?: string;
      unmodifiable?: string;
      children?: MockNode[];
    }

    let nextFolderNum = 100;
    const nodesById = new Map<string, MockNode>();
    const rootTree: MockNode = {
      id: '0',
      title: '',
      children: [
        {
          id: '1',
          parentId: '0',
          title: 'Bookmarks Bar',
          children: [
            { id: 'live-1', parentId: '1', title: 'Repo 1', url: 'https://github.com/org/repo-1' },
            { id: 'live-2', parentId: '1', title: 'Repo 2', url: 'https://github.com/org/repo-2' },
            {
              id: 'managed-1',
              parentId: '1',
              title: 'Kebijakan Perusahaan',
              url: 'https://github.com/corp/policy',
              unmodifiable: 'managed',
            },
          ],
        },
      ],
    };

    const indexTree = (node: MockNode) => {
      nodesById.set(node.id, node);
      if (node.children) {
        for (const c of node.children) indexTree(c);
      }
    };
    indexTree(rootTree);

    const movedEvents: Array<{ id: string; parentId: string }> = [];
    const createdFolders: Array<{ id: string; parentId: string; title: string }> = [];

    const listeners = {
      onInstalled: [] as Array<() => void>,
      onStartup: [] as Array<() => void>,
      onImportBegan: [] as Array<() => void>,
      onImportEnded: [] as Array<() => void>,
      onCreated: [] as Array<(id: string, bm: MockNode) => Promise<void>>,
      onRemoved: [] as Array<(id: string, info: unknown) => Promise<void>>,
      onMessage: [] as Array<
        (msg: unknown, sender: unknown, sendResponse: (res: unknown) => void) => boolean
      >,
    };

    const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

    const mockChrome = {
      storage: {
        local: {
          async get(keys: string[]) {
            await delay(1);
            const out: Record<string, unknown> = {};
            for (const k of keys) {
              if (k in storageState) out[k] = structuredClone(storageState[k]);
            }
            return out;
          },
          async set(obj: Record<string, unknown>) {
            await delay(1);
            for (const [k, v] of Object.entries(obj)) {
              storageState[k] = structuredClone(v);
            }
          },
        },
      },
      runtime: {
        onInstalled: { addListener: (fn: () => void) => listeners.onInstalled.push(fn) },
        onStartup: { addListener: (fn: () => void) => listeners.onStartup.push(fn) },
        onMessage: {
          addListener: (
            fn: (msg: unknown, sender: unknown, sendResponse: (res: unknown) => void) => boolean,
          ) => listeners.onMessage.push(fn),
        },
      },
      bookmarks: {
        onImportBegan: { addListener: (fn: () => void) => listeners.onImportBegan.push(fn) },
        onImportEnded: { addListener: (fn: () => void) => listeners.onImportEnded.push(fn) },
        onCreated: {
          addListener: (fn: (id: string, bm: MockNode) => Promise<void>) => listeners.onCreated.push(fn),
        },
        onRemoved: {
          addListener: (fn: (id: string, info: unknown) => Promise<void>) => listeners.onRemoved.push(fn),
        },
        async getTree() {
          return [structuredClone(rootTree)];
        },
        async get(id: string) {
          const n = nodesById.get(id);
          if (!n) throw new Error('Not found');
          return [structuredClone(n)];
        },
        async getChildren(parentId: string) {
          await delay(2);
          const parent = nodesById.get(parentId);
          return (parent?.children || []).map((c) => structuredClone(c));
        },
        async create(payload: { parentId: string; title: string; url?: string }) {
          await delay(3);
          const id = `f-${nextFolderNum++}`;
          const node: MockNode = {
            id,
            parentId: payload.parentId,
            title: payload.title,
            ...(payload.url ? { url: payload.url } : { children: [] }),
          };
          const parent = nodesById.get(payload.parentId);
          if (parent) {
            parent.children = parent.children || [];
            parent.children.push(node);
          }
          nodesById.set(id, node);
          if (!payload.url) {
            createdFolders.push({ id, parentId: payload.parentId, title: payload.title });
          }
          return structuredClone(node);
        },
        async move(id: string, dest: { parentId: string }) {
          const node = nodesById.get(id);
          if (!node) throw new Error('Not found');
          if (node.unmodifiable) throw new Error('Cannot modify managed bookmark');
          const oldParent = node.parentId ? nodesById.get(node.parentId) : null;
          if (oldParent?.children) {
            oldParent.children = oldParent.children.filter((c) => c.id !== id);
          }
          node.parentId = dest.parentId;
          const newParent = nodesById.get(dest.parentId);
          if (newParent) {
            newParent.children = newParent.children || [];
            newParent.children.push(node);
          }
          movedEvents.push({ id, parentId: dest.parentId });
          return structuredClone(node);
        },
        async update() {
          return {};
        },
      },
    };

    const sendMessage = (msg: unknown) =>
      new Promise<Record<string, unknown>>((resolve) => {
        for (const fn of listeners.onMessage) {
          const handled = fn(msg, {}, (res) => resolve(res as Record<string, unknown>));
          if (handled) return;
        }
        resolve({ ok: false, error: 'unhandled' });
      });

    const prevChrome = (globalThis as Record<string, unknown>).chrome;
    (globalThis as Record<string, unknown>).chrome = mockChrome;

    try {
      await import(`${pathToFileURL(path.join(tempDir, 'background.js')).href}?v=stability`);

      // 1. onImportBegan menjeda auto-sort agar impor HTML massal tidak merusak folder
      assert.equal(listeners.onImportBegan.length, 1);
      assert.equal(listeners.onImportEnded.length, 1);
      listeners.onImportBegan[0]();
      await listeners.onCreated[0]('imp-1', {
        id: 'imp-1',
        parentId: '1',
        title: 'Imported GitHub',
        url: 'https://github.com/imported/repo',
      });
      assert.equal(movedEvents.length, 0, 'Auto-sort wajib jeda selama onImportBegan aktif');
      listeners.onImportEnded[0]();

      // 2. Bookmark unmodifiable (enterprise/policy) wajib dilewati aman tanpa error
      await listeners.onCreated[0]('managed-1', {
        id: 'managed-1',
        parentId: '1',
        title: 'Policy Bookmark',
        url: 'https://github.com/corp/policy',
        unmodifiable: 'managed',
      });
      assert.equal(movedEvents.length, 0, 'Bookmark managed tidak boleh dipindahkan');

      // 3. Dua batch APPLY_SORT_MOVES paralel ke folder bersarang baru TIDAK boleh membuat folder duplikat
      const [resA, resB] = await Promise.all([
        sendMessage({
          type: 'APPLY_SORT_MOVES',
          payload: {
            moves: [
              {
                bookmarkId: 'live-1',
                targetFolderPath: 'Kerja / Riset / 2026',
                assignTags: ['dev'],
                assignCategory: 'Kerja',
              },
              {
                bookmarkId: 'managed-1',
                targetFolderPath: 'Kerja / Riset / 2026',
              },
            ],
          },
        }),
        sendMessage({
          type: 'APPLY_SORT_MOVES',
          payload: {
            moves: [
              {
                bookmarkId: 'live-2',
                targetFolderPath: 'Kerja / Riset / 2026',
                assignTags: ['dev'],
                assignCategory: 'Kerja',
              },
            ],
          },
        }),
      ]);

      assert.equal(resA.ok, true);
      assert.equal(resA.moved, 1);
      assert.equal(resA.skipped, 1, 'Bookmark managed-1 wajib dilewati aman');
      assert.equal(resB.ok, true);
      assert.equal(resB.moved, 1);

      // Pastikan tepat 3 folder tercipta ("Kerja", "Riset", "2026") — 0 folder duplikat!
      assert.equal(
        createdFolders.length,
        3,
        `Harus tepat 3 folder bersarang tanpa duplikat, tercipta ${createdFolders.length}`,
      );

      // Pastikan assignTags & assignCategory tersimpan atomik di metadata
      const metaAfterBatch = storageState.bookmark_rules_metadata as Record<
        string,
        { tags: string[]; category: string }
      >;
      assert.deepEqual(metaAfterBatch['live-1'].tags, ['lama', 'dev']);
      assert.equal(metaAfterBatch['live-1'].category, 'Kerja');
      assert.deepEqual(metaAfterBatch['live-2'].tags, ['dev']);

      // 4. onStartup / PRUNE_ORPHAN_METADATA membersihkan metadata yatim ('orphan-999') sambil menjaga live-1 & live-2
      const pruneRes = await sendMessage({ type: 'PRUNE_ORPHAN_METADATA' });
      assert.equal(pruneRes.ok, true);
      assert.equal(pruneRes.pruned, 1);
      const metaAfterPrune = storageState.bookmark_rules_metadata as Record<string, unknown>;
      assert.equal('orphan-999' in metaAfterPrune, false, 'Metadata yatim wajib dibersihkan');
      assert.equal('live-1' in metaAfterPrune, true, 'Metadata aktif wajib dipertahankan');
      assert.equal('live-2' in metaAfterPrune, true, 'Metadata aktif wajib dipertahankan');
    } finally {
      if (prevChrome === undefined) {
        delete (globalThis as Record<string, unknown>).chrome;
      } else {
        (globalThis as Record<string, unknown>).chrome = prevChrome;
      }
    }
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});



