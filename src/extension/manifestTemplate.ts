import type { DomainAlias, ExtensionSettings, SortRule } from '../types/bookmark';
import type { ZipFileEntry } from '../utils/zipBuilder';
import {
  createOptionsCss,
  createOptionsHtml,
  createOptionsJs,
} from './optionsPageTemplate';

export interface ManifestAuditCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export const CHROME_BRAVE_MANIFEST = {
  manifest_version: 3,
  name: 'Bookmark Rules',
  version: '1.1.0',
  minimum_chrome_version: '109',
  description:
    'Sortir bookmark otomatis berdasarkan domain, path, tag, dan kategori serta deteksi duplikat lintas domain. 100% lokal tanpa pelacakan.',
  permissions: ['bookmarks', 'storage'],
  action: {
    default_title: 'Bookmark Rules',
    default_popup: 'popup.html',
  },
  options_ui: {
    page: 'options.html',
    open_in_tab: true,
  },
  background: {
    service_worker: 'background.js',
    type: 'module',
  },
  content_security_policy: {
    extension_pages: "script-src 'self'; object-src 'self'; connect-src 'none';",
  },
} as const;

export function auditExtensionManifest(
  manifest: Record<string, unknown> = CHROME_BRAVE_MANIFEST as unknown as Record<string, unknown>,
): ManifestAuditCheck[] {
  const permissions = Array.isArray(manifest.permissions)
    ? (manifest.permissions as string[])
    : [];
  const hostPermissions = Array.isArray(manifest.host_permissions)
    ? (manifest.host_permissions as string[])
    : [];
  const csp =
    manifest.content_security_policy &&
    typeof manifest.content_security_policy === 'object' &&
    'extension_pages' in manifest.content_security_policy
      ? String((manifest.content_security_policy as Record<string, unknown>).extension_pages)
      : '';

  const forbiddenPermissions = [
    'tabs',
    'history',
    'cookies',
    'webRequest',
    'scripting',
    '<all_urls>',
  ];
  const hasForbidden = permissions.some((p) => forbiddenPermissions.includes(p));

  return [
    {
      id: 'mv3',
      label: 'Standar Manifest V3 (Chrome 109+ & Brave 1.48+)',
      passed: manifest.manifest_version === 3 && Boolean(manifest.minimum_chrome_version),
      detail: `manifest_version: 3, minimum_chrome_version: ${String(manifest.minimum_chrome_version ?? '-')} dengan service worker ES module dan halaman Opsi penuh.`,
    },
    {
      id: 'minimal-perms',
      label: 'Izin Minimal (Hanya bookmarks & storage)',
      passed:
        permissions.includes('bookmarks') &&
        permissions.includes('storage') &&
        permissions.length === 2 &&
        !hasForbidden,
      detail: `Izin aktif: ${permissions.join(', ')} — tanpa akses tab, riwayat, atau cookie.`,
    },
    {
      id: 'zero-host-perms',
      label: 'Tanpa Host Permissions / Akses Situs Web',
      passed: hostPermissions.length === 0,
      detail: 'Ekstensi tidak membaca isi halaman web atau menyuntikkan skrip ke situs pengguna.',
    },
    {
      id: 'csp-no-network',
      label: 'CSP Memblokir Koneksi Jaringan (connect-src none)',
      passed: csp.includes("connect-src 'none'") && csp.includes("script-src 'self'"),
      detail: 'Kebijakan Content Security Policy mencegah pengiriman data ke server eksternal.',
    },
  ];
}

function createRulesEngineJs(): string {
  return `// Bookmark Rules — Pure Rules & Duplicate Engine (Zero Network, 100% Local)
const TRACKING_PARAMS = new Set([
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
  'utm_id', 'fbclid', 'gclid', 'dclid', 'mc_cid', 'mc_eid',
  'ref', 'ref_src', 'ref_url', 'source', 'si', 'igshid'
]);

const GENERIC_PATHS = new Set([
  '/', '/index', '/home', '/login', '/signin', '/signup', '/about',
  '/contact', '/pricing', '/docs', '/blog', '/search', '/settings'
]);

export function parseUrl(rawUrl, stripTracking = true) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const hostname = parsed.hostname.toLowerCase().replace(/^www\\./, '');
    let pathname = parsed.pathname.toLowerCase().replace(/\\/{2,}/g, '/');
    try {
      pathname = decodeURIComponent(pathname);
    } catch {
      // keep raw pathname if malformed percent-encoding
    }
    if (pathname.length > 1 && pathname.endsWith('/')) pathname = pathname.slice(0, -1);
    const kept = [];
    parsed.searchParams.forEach((v, k) => {
      const lk = k.toLowerCase();
      if (stripTracking && (TRACKING_PARAMS.has(lk) || lk.startsWith('utm_'))) return;
      kept.push([lk, v]);
    });
    kept.sort((a, b) => (a[0] === b[0] ? a[1].localeCompare(b[1]) : a[0].localeCompare(b[0])));
    const search = kept.length
      ? '?' + kept.map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&')
      : '';
    return {
      hostname,
      pathname: pathname || '/',
      canonical: hostname + (pathname || '/') + search,
    };
  } catch {
    return null;
  }
}

export function normalizeCrossDomainPath(pathname) {
  const cleaned = (pathname || '/')
    .toLowerCase()
    .replace(/\\/{2,}/g, '/')
    .replace(/\\.(html?|php|aspx?)$/, '')
    .replace(/\\/index$/, '');
  return cleaned.length > 1 && cleaned.endsWith('/') ? cleaned.slice(0, -1) : cleaned || '/';
}

function globMatch(pattern, value) {
  const escaped = pattern.toLowerCase().replace(/[.+?^$()|[\\]\\\\]/g, '\\\\$&').replace(/\\*/g, '.*');
  return new RegExp('^' + escaped + '$').test(value.toLowerCase());
}

export function matchRule(bookmark, rules) {
  if (!bookmark || !bookmark.url || !Array.isArray(rules)) return null;
  const parsed = parseUrl(bookmark.url);
  if (!parsed) return null;

  const bmTags = new Set(
    Array.isArray(bookmark.tags) ? bookmark.tags.map((t) => String(t).toLowerCase()) : []
  );
  const bmCategory = typeof bookmark.category === 'string' ? bookmark.category.trim().toLowerCase() : '';

  const ordered = [...rules]
    .filter((r) => r && r.enabled)
    .sort((a, b) => (a.priority ?? 999) - (b.priority ?? 999));

  for (const rule of ordered) {
    const ruleTags = Array.isArray(rule.matchTags)
      ? rule.matchTags.map((t) => String(t).trim().toLowerCase()).filter(Boolean)
      : [];
    const ruleCategory = typeof rule.matchCategory === 'string' ? rule.matchCategory.trim().toLowerCase() : '';

    const hasCondition = Boolean(
      (rule.domainPattern && rule.domainPattern.trim()) ||
      (rule.pathPattern && rule.pathPattern.trim()) ||
      (rule.titleKeyword && rule.titleKeyword.trim()) ||
      ruleTags.length > 0 ||
      ruleCategory
    );
    if (!hasCondition) continue;

    if (rule.domainPattern && rule.domainPattern.trim()) {
      const pats = rule.domainPattern
        .split(',')
        .map((p) => p.trim().toLowerCase().replace(/^www\\./, ''))
        .filter(Boolean);
      const ok = pats.some((p) => {
        if (p.startsWith('*.')) {
          const base = p.slice(2);
          return parsed.hostname === base || parsed.hostname.endsWith('.' + base);
        }
        if (p.includes('*')) return globMatch(p, parsed.hostname);
        return parsed.hostname === p || parsed.hostname.endsWith('.' + p);
      });
      if (!ok) continue;
    }

    if (rule.pathPattern && rule.pathPattern.trim()) {
      const pat = rule.pathPattern.trim().toLowerCase();
      const mode = rule.pathMatchType || 'contains';
      if (mode === 'prefix' && !parsed.pathname.startsWith(pat)) continue;
      if (mode === 'exact' && parsed.pathname !== pat.replace(/\\/$/, '')) continue;
      if (mode === 'glob' && !globMatch(pat, parsed.pathname)) continue;
      if (mode === 'contains' && !parsed.pathname.includes(pat)) continue;
    }

    if (rule.titleKeyword && rule.titleKeyword.trim()) {
      const kws = rule.titleKeyword.split(',').map((k) => k.trim().toLowerCase()).filter(Boolean);
      const title = String(bookmark.title || '').toLowerCase();
      if (!kws.some((k) => title.includes(k))) continue;
    }

    if (ruleTags.length > 0) {
      if (!ruleTags.some((t) => bmTags.has(t))) continue;
    }

    if (ruleCategory && bmCategory !== ruleCategory) {
      continue;
    }

    return rule;
  }
  return null;
}

export function findDuplicateGroups(
  bookmarks,
  aliases = [],
  minPathSegments = 2,
  stripTracking = true
) {
  const groups = [];
  const used = new Set();
  const parsedMap = new Map();
  for (const bm of bookmarks) {
    const p = parseUrl(bm.url, stripTracking);
    if (p) parsedMap.set(bm.id, p);
  }

  // Pass 1: Exact canonical duplicates
  const exactMap = new Map();
  for (const bm of bookmarks) {
    const p = parsedMap.get(bm.id);
    if (!p) continue;
    const list = exactMap.get(p.canonical) || [];
    list.push(bm);
    exactMap.set(p.canonical, list);
  }
  for (const [key, items] of exactMap.entries()) {
    if (items.length > 1) {
      items.forEach((i) => used.add(i.id));
      groups.push({ reason: 'exact_canonical', key, items });
    }
  }

  // Pass 2: Domain migration alias + identical normalized path
  const aliasLookup = new Map(
    aliases.map((a) => [
      String(a.fromDomain).toLowerCase().replace(/^www\\./, ''),
      String(a.toDomain).toLowerCase().replace(/^www\\./, ''),
    ])
  );
  const aliasMap = new Map();
  for (const bm of bookmarks) {
    if (used.has(bm.id)) continue;
    const p = parsedMap.get(bm.id);
    if (!p) continue;
    const normPath = normalizeCrossDomainPath(p.pathname);
    if (normPath === '/') continue;
    const canonicalHost = aliasLookup.get(p.hostname) || p.hostname;
    const key = canonicalHost + normPath;
    const list = aliasMap.get(key) || [];
    list.push(bm);
    aliasMap.set(key, list);
  }
  for (const [key, items] of aliasMap.entries()) {
    const hosts = new Set(items.map((i) => parsedMap.get(i.id)?.hostname));
    if (items.length > 1 && hosts.size > 1) {
      items.forEach((i) => used.add(i.id));
      groups.push({ reason: 'domain_alias_path', key, items });
    }
  }

  // Pass 3: Heuristic cross-domain identical deep path
  const pathMap = new Map();
  for (const bm of bookmarks) {
    if (used.has(bm.id)) continue;
    const p = parsedMap.get(bm.id);
    if (!p) continue;
    const normPath = normalizeCrossDomainPath(p.pathname);
    if (GENERIC_PATHS.has(normPath)) continue;
    const segments = normPath.split('/').filter(Boolean);
    if (segments.length < minPathSegments || normPath.length < 10) continue;
    const list = pathMap.get(normPath) || [];
    list.push(bm);
    pathMap.set(normPath, list);
  }
  for (const [key, items] of pathMap.entries()) {
    const hosts = new Set(items.map((i) => parsedMap.get(i.id)?.hostname));
    if (items.length > 1 && hosts.size > 1) {
      groups.push({ reason: 'cross_domain_same_path', key, items });
    }
  }

  return groups;
}
`;
}

function createBackgroundJs(): string {
  return `// Bookmark Rules — Manifest V3 Background Service Worker (Chrome & Brave)
import { matchRule } from './rules-engine.js';

// Mutex queue prevents duplicate folder creation during rapid Chrome/Brave Sync or HTML import bursts
let folderQueue = Promise.resolve();

async function getConfig() {
  try {
    const data = await chrome.storage.local.get([
      'bookmark_rules_list',
      'bookmark_rules_settings',
      'bookmark_rules_metadata',
    ]);
    return {
      rules: Array.isArray(data.bookmark_rules_list) ? data.bookmark_rules_list : [],
      settings: data.bookmark_rules_settings || { autoSortOnCreate: false, confirmBeforeManualSort: true },
      metadata: data.bookmark_rules_metadata && typeof data.bookmark_rules_metadata === 'object'
        ? data.bookmark_rules_metadata
        : {},
    };
  } catch {
    return {
      rules: [],
      settings: { autoSortOnCreate: false, confirmBeforeManualSort: true },
      metadata: {},
    };
  }
}

async function resolveDefaultRootId() {
  const tree = await chrome.bookmarks.getTree();
  const rootChildren = tree[0]?.children || [];
  const preferred = rootChildren.find((n) => n.id === '1') || rootChildren[0];
  return preferred ? preferred.id : '1';
}

function ensureFolderByPathSerialized(folderPath) {
  const task = folderQueue.then(async () => {
    const parts = String(folderPath)
      .split('/')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return resolveDefaultRootId();

    let currentParentId = await resolveDefaultRootId();
    for (const part of parts) {
      const children = await chrome.bookmarks.getChildren(currentParentId);
      const found = children.find((c) => !c.url && c.title.toLowerCase() === part.toLowerCase());
      if (found) {
        currentParentId = found.id;
      } else {
        const created = await chrome.bookmarks.create({ parentId: currentParentId, title: part });
        currentParentId = created.id;
      }
    }
    return currentParentId;
  });
  folderQueue = task.catch(() => {});
  return task;
}

// Otomatis sortir ketika pengguna menambahkan bookmark baru (jika mode otomatis aktif)
chrome.bookmarks.onCreated.addListener(async (id, bookmark) => {
  try {
    if (!bookmark || !bookmark.url) return;
    if (!/^https?:\\/\\//i.test(bookmark.url)) return;

    const { rules, settings, metadata } = await getConfig();
    if (!settings.autoSortOnCreate) return;

    const meta = metadata[id] || { tags: [], category: '' };
    const matched = matchRule({ ...bookmark, tags: meta.tags, category: meta.category }, rules);
    if (!matched || !matched.targetFolderPath) return;

    const targetFolderId = await ensureFolderByPathSerialized(matched.targetFolderPath);
    if (targetFolderId && bookmark.parentId !== targetFolderId) {
      await chrome.bookmarks.move(id, { parentId: targetFolderId });
    }

    const assignTags = Array.isArray(matched.assignTags) ? matched.assignTags : [];
    const assignCategory = matched.assignCategory || '';
    if (assignTags.length > 0 || assignCategory) {
      const nextMeta = {
        ...metadata,
        [id]: {
          tags: Array.from(new Set([...(meta.tags || []), ...assignTags])),
          category: assignCategory || meta.category || '',
        },
      };
      await chrome.storage.local.set({ bookmark_rules_metadata: nextMeta });
    }
  } catch (err) {
    console.warn('[Bookmark Rules] Gagal memindahkan bookmark baru secara aman:', err);
  }
});
`;
}

function createPopupHtml(): string {
  return `<!doctype html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    <title>Bookmark Rules</title>
    <link rel="stylesheet" href="popup.css" />
  </head>
  <body>
    <main class="shell">
      <header class="topbar">
        <h1>Bookmark Rules</h1>
        <span class="privacy-note">Lokal · Tanpa Pelacakan</span>
      </header>
      <section class="summary-bar">
        <span id="ruleCountSummary">Memuat aturan...</span>
        <button type="button" id="openOptionsBtn" class="btn-link">Kelola Aturan →</button>
      </section>
      <section class="controls">
        <label class="toggle-row">
          <input type="checkbox" id="autoSortToggle" />
          <span>Sortir otomatis saat tambah bookmark</span>
        </label>
        <div class="actions">
          <button type="button" id="previewBtn" class="btn-primary">Pratinjau &amp; Sortir</button>
          <button type="button" id="scanDupBtn" class="btn-secondary">Cek Duplikat</button>
        </div>
        <button type="button" id="openManagerFullBtn" class="btn-outline-full">
          Buka Pengaturan Aturan, Tag &amp; Impor/Ekspor
        </button>
      </section>
      <section id="previewSection" class="panel" hidden>
        <h2 id="previewTitle">Pratinjau Perubahan</h2>
        <div id="previewList" class="list"></div>
        <div class="actions">
          <button type="button" id="confirmApplyBtn" class="btn-primary">Terapkan Perubahan</button>
          <button type="button" id="cancelPreviewBtn" class="btn-secondary">Batal</button>
        </div>
      </section>
      <p id="statusMsg" class="status" role="status"></p>
    </main>
    <script type="module" src="popup.js"></script>
  </body>
</html>
`;
}

function createPopupCss(): string {
  return `body { margin: 0; font-family: system-ui, -apple-system, sans-serif; width: 360px; color: #0f172a; background: #f8fafc; }
.shell { padding: 16px; display: flex; flex-direction: column; gap: 12px; }
.topbar { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 1px solid #e2e8f0; padding-bottom: 10px; }
.topbar h1 { margin: 0; font-size: 16px; font-weight: 700; }
.privacy-note { font-size: 11px; color: #475569; }
.summary-bar { display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: #475569; }
.btn-link { background: none; border: none; padding: 0; color: #2563eb; font-size: 12px; font-weight: 600; cursor: pointer; }
.btn-link:hover { text-decoration: underline; }
.toggle-row { display: flex; align-items: center; gap: 8px; font-size: 13px; cursor: pointer; }
.actions { display: flex; gap: 8px; margin-top: 10px; }
button { padding: 8px 12px; border-radius: 6px; font-size: 13px; font-weight: 600; cursor: pointer; border: 1px solid transparent; }
.actions button { flex: 1; }
.btn-primary { background: #2563eb; color: #fff; }
.btn-primary:hover { background: #1d4ed8; }
.btn-secondary { background: #fff; color: #0f172a; border-color: #cbd5e1; }
.btn-secondary:hover { background: #f1f5f9; }
.btn-outline-full { width: 100%; margin-top: 8px; background: #ffffff; color: #1e293b; border-color: #cbd5e1; font-size: 12px; }
.btn-outline-full:hover { background: #f1f5f9; }
.panel { background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; }
.panel h2 { margin: 0 0 8px; font-size: 13px; }
.list { display: flex; flex-direction: column; gap: 6px; font-size: 12px; max-height: 180px; overflow-y: auto; }
.preview-item { display: flex; align-items: flex-start; gap: 6px; cursor: pointer; }
.status { margin: 0; font-size: 12px; color: #334155; }
`;
}

function createPopupJs(): string {
  return `import { findDuplicateGroups, matchRule } from './rules-engine.js';

const ruleCountSummary = document.getElementById('ruleCountSummary');
const openOptionsBtn = document.getElementById('openOptionsBtn');
const openManagerFullBtn = document.getElementById('openManagerFullBtn');
const autoToggle = document.getElementById('autoSortToggle');
const previewBtn = document.getElementById('previewBtn');
const scanDupBtn = document.getElementById('scanDupBtn');
const previewSection = document.getElementById('previewSection');
const previewList = document.getElementById('previewList');
const confirmApplyBtn = document.getElementById('confirmApplyBtn');
const cancelPreviewBtn = document.getElementById('cancelPreviewBtn');
const statusMsg = document.getElementById('statusMsg');

let pendingMoves = [];

function openOptionsTab() {
  chrome.runtime.openOptionsPage();
}

openOptionsBtn.addEventListener('click', openOptionsTab);
openManagerFullBtn.addEventListener('click', openOptionsTab);

async function init() {
  try {
    const stored = await chrome.storage.local.get([
      'bookmark_rules_settings',
      'bookmark_rules_list',
    ]);
    let rules = stored.bookmark_rules_list;
    let settings = stored.bookmark_rules_settings || { autoSortOnCreate: false };

    if (!Array.isArray(rules)) {
      const res = await fetch(chrome.runtime.getURL('default-rules.json'));
      const defaults = await res.json();
      rules = defaults.rules || [];
      settings = defaults.settings || { autoSortOnCreate: false };
      await chrome.storage.local.set({
        bookmark_rules_list: rules,
        bookmark_rules_settings: settings,
        bookmark_rules_aliases: defaults.domainAliases || [],
        bookmark_rules_categories: defaults.categories || [],
        bookmark_rules_tags: defaults.tags || [],
      });
    }

    autoToggle.checked = Boolean(settings.autoSortOnCreate);
    const activeCount = rules.filter((r) => r.enabled).length;
    ruleCountSummary.textContent = activeCount + ' aturan aktif (' + rules.length + ' total)';
  } catch {
    statusMsg.textContent = 'Gagal memuat konfigurasi lokal.';
  }
}

autoToggle.addEventListener('change', async () => {
  const stored = await chrome.storage.local.get(['bookmark_rules_settings']);
  const next = { ...(stored.bookmark_rules_settings || {}), autoSortOnCreate: autoToggle.checked };
  await chrome.storage.local.set({ bookmark_rules_settings: next });
  statusMsg.textContent = autoToggle.checked
    ? 'Mode sortir otomatis aktif saat bookmark baru ditambahkan.'
    : 'Mode manual aktif. Sortir hanya berjalan setelah Anda konfirmasi.';
});

async function flattenBookmarks(metadata = {}) {
  const tree = await chrome.bookmarks.getTree();
  const out = [];
  const walk = (nodes, folderPath) => {
    for (const n of nodes) {
      if (n.url) {
        const meta = metadata[n.id] || { tags: [], category: '' };
        out.push({ ...n, folderPath, tags: meta.tags || [], category: meta.category || '' });
      }
      if (n.children) {
        const nextPath = n.title ? (folderPath ? folderPath + ' / ' + n.title : n.title) : folderPath;
        walk(n.children, nextPath);
      }
    }
  };
  walk(tree, '');
  return out;
}

previewBtn.addEventListener('click', async () => {
  const stored = await chrome.storage.local.get(['bookmark_rules_list', 'bookmark_rules_metadata']);
  const rules = stored.bookmark_rules_list || [];
  const metadata = stored.bookmark_rules_metadata || {};
  const all = await flattenBookmarks(metadata);
  pendingMoves = [];
  previewList.replaceChildren();

  for (const bm of all) {
    const matched = matchRule(bm, rules);
    if (!matched || !matched.targetFolderPath) continue;
    const normTarget = matched.targetFolderPath.split('/').map((s) => s.trim()).filter(Boolean).join(' / ');
    if (bm.folderPath.toLowerCase().endsWith(normTarget.toLowerCase())) continue;

    const item = { bm, rule: matched, selected: true };
    pendingMoves.push(item);

    const label = document.createElement('label');
    label.className = 'preview-item';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = true;
    cb.addEventListener('change', () => {
      item.selected = cb.checked;
    });
    const txt = document.createElement('span');
    txt.textContent = (bm.title || bm.url) + ' → ' + normTarget;
    label.append(cb, txt);
    previewList.appendChild(label);
  }

  if (pendingMoves.length === 0) {
    previewSection.hidden = true;
    statusMsg.textContent = 'Semua bookmark sudah sesuai aturan.';
    return;
  }
  previewSection.hidden = false;
  statusMsg.textContent = pendingMoves.length + ' bookmark siap dipindahkan. Konfirmasi untuk melanjutkan.';
});

cancelPreviewBtn.addEventListener('click', () => {
  previewSection.hidden = true;
  pendingMoves = [];
});

confirmApplyBtn.addEventListener('click', async () => {
  const tree = await chrome.bookmarks.getTree();
  const barId = tree[0]?.children?.[0]?.id || '1';
  let moved = 0;

  for (const item of pendingMoves) {
    if (!item.selected) continue;
    try {
      const parts = item.rule.targetFolderPath.split('/').map((s) => s.trim()).filter(Boolean);
      let parentId = barId;
      for (const part of parts) {
        const children = await chrome.bookmarks.getChildren(parentId);
        const found = children.find((c) => !c.url && c.title.toLowerCase() === part.toLowerCase());
        parentId = found ? found.id : (await chrome.bookmarks.create({ parentId, title: part })).id;
      }
      if (item.bm.parentId !== parentId) {
        await chrome.bookmarks.move(item.bm.id, { parentId });
        moved++;
      }
    } catch {
      // Lanjutkan dengan aman jika satu node terkunci/dihapus
    }
  }

  previewSection.hidden = true;
  pendingMoves = [];
  statusMsg.textContent = moved + ' bookmark berhasil dipindahkan.';
});

scanDupBtn.addEventListener('click', async () => {
  const stored = await chrome.storage.local.get(['bookmark_rules_aliases', 'bookmark_rules_settings']);
  const aliases = Array.isArray(stored.bookmark_rules_aliases) ? stored.bookmark_rules_aliases : [];
  const settings = stored.bookmark_rules_settings || {};
  const all = await flattenBookmarks();
  const dupGroups = findDuplicateGroups(
    all,
    aliases,
    settings.minPathSegmentsForCrossDomain || 2,
    settings.stripTrackingParams !== false
  );
  statusMsg.textContent = dupGroups.length
    ? 'Ditemukan ' + dupGroups.length + ' grup duplikat. Buka "Kelola Aturan" → tab Deteksi Duplikat untuk membersihkan.'
    : 'Tidak ditemukan bookmark duplikat.';
});

init();
`;
}

function createSelfTestScriptMjs(): string {
  return `// Skrip Pengujian Mandiri Ekstensi Chrome & Brave (Jalankan dengan: node tests/extension-self-test.mjs)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findDuplicateGroups, matchRule, parseUrl } from '../rules-engine.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0;

function runCheck(name, fn) {
  fn();
  passed++;
  console.log('OK:', name);
}

runCheck('manifest.json valid Manifest V3 dengan options_ui & izin minimal', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ['bookmarks', 'storage']);
  assert.equal(manifest.options_ui?.page, 'options.html');
  assert.equal(manifest.host_permissions, undefined);
  assert.ok(manifest.content_security_policy.extension_pages.includes("connect-src 'none'"));
});

runCheck('popup.html dan options.html mematuhi CSP Manifest V3 (tanpa inline script / onclick)', () => {
  for (const page of ['popup.html', 'options.html']) {
    const html = fs.readFileSync(path.join(root, page), 'utf8');
    assert.ok(!/<script(?![^>]*\\bsrc=)/i.test(html), 'Inline <script> dilarang di ' + page);
    assert.ok(!/\\son\\w+=/i.test(html), 'Inline event handler dilarang di ' + page);
  }
});

runCheck('rules-engine.js menghapus parameter pelacak dan menolak URL internal', () => {
  const a = parseUrl('https://www.example.com/docs/a/?utm_source=x&fbclid=1');
  const b = parseUrl('http://example.com/docs/a');
  assert.equal(a.canonical, b.canonical);
  assert.equal(parseUrl('chrome://extensions'), null);
  assert.equal(parseUrl('brave://bookmarks'), null);
  assert.equal(parseUrl('javascript:alert(1)'), null);
});

runCheck('rules-engine.js mencocokkan aturan domain, path, tag, dan kategori', () => {
  const rules = [
    { id: '1', enabled: true, priority: 1, domainPattern: 'github.com', pathPattern: '/pull', pathMatchType: 'contains', targetFolderPath: 'Dev / PR' },
    { id: '2', enabled: true, priority: 2, matchTags: ['riset'], targetFolderPath: 'Riset' },
    { id: '3', enabled: true, priority: 3, matchCategory: 'Keuangan', targetFolderPath: 'Keuangan' },
  ];
  assert.equal(matchRule({ title: 'PR', url: 'https://github.com/org/repo/pull/12' }, rules)?.targetFolderPath, 'Dev / PR');
  assert.equal(matchRule({ title: 'Catatan', url: 'https://example.org/a', tags: ['riset'] }, rules)?.targetFolderPath, 'Riset');
  assert.equal(matchRule({ title: 'Pajak', url: 'https://example.org/b', category: 'Keuangan' }, rules)?.targetFolderPath, 'Keuangan');
});

runCheck('rules-engine.js mendeteksi duplikat path lintas domain & migrasi domain', () => {
  const bookmarks = [
    { id: '1', title: 'Old', url: 'https://twitter.com/brave/status/999' },
    { id: '2', title: 'New', url: 'https://x.com/brave/status/999' },
  ];
  const groups = findDuplicateGroups(bookmarks, [{ fromDomain: 'twitter.com', toDomain: 'x.com' }], 2);
  assert.equal(groups.length, 1);
});

console.log('\\nSemua ' + passed + ' pengujian mandiri ekstensi Chrome/Brave LULUS.');
`;
}

function createReadmeMd(): string {
  return `# Bookmark Rules — Ekstensi Pengelola Bookmark Otomatis (Chrome & Brave)

Ekstensi Manifest V3 yang berjalan 100% lokal tanpa pelacakan dan tanpa koneksi jaringan eksternal.

## Cara Memasang di Google Chrome / Brave Browser
1. Ekstrak file ZIP ini ke folder lokal di komputer Anda.
2. Buka \`chrome://extensions\` (di Chrome) atau \`brave://extensions\` (di Brave).
3. Aktifkan **Developer mode** di pojok kanan atas.
4. Klik **Load unpacked** lalu pilih folder hasil ekstrak ini.
5. Sematkan ikon **Bookmark Rules** di toolbar browser.

## Cara Mengatur Aturan, Tag, Duplikat, dan Impor/Ekspor di Ekstensi
- Klik ikon **Bookmark Rules** di toolbar browser, lalu klik **Kelola Aturan →** atau tombol **Buka Pengaturan Aturan, Tag & Impor/Ekspor** (bisa juga lewat klik kanan ikon ekstensi → **Options / Opsi**).
- Halaman pengaturan penuh (\`options.html\`) akan terbuka di tab baru dengan fitur lengkap: tambah/ubah/prioritaskan aturan sortir, beri tag & kategori lokal pada bookmark, pindai & hapus duplikat lintas domain, serta ekspor/impor aturan JSON.

## Menjalankan Pengujian Mandiri Sebelum Dipasang
Pastikan Node.js 18+ terpasang, lalu jalankan di dalam folder hasil ekstrak:
\`\`\`bash
node tests/extension-self-test.mjs
\`\`\`

## Keamanan & Privasi
- Izin minimal: hanya \`bookmarks\` dan \`storage\`.
- Content Security Policy: \`connect-src 'none'\` (memblokir seluruh panggilan jaringan eksternal).
- Tidak mengumpulkan, mencatat, atau mengirim data pengguna ke pihak mana pun.
`;
}

export function buildExtensionPackageFiles(config: {
  rules: SortRule[];
  categories: string[];
  tags: string[];
  domainAliases: DomainAlias[];
  settings: ExtensionSettings;
}): ZipFileEntry[] {
  const defaultRulesJson = JSON.stringify(
    {
      schemaVersion: 1,
      app: 'bookmark-rules-extension',
      exportedAt: new Date().toISOString(),
      ...config,
    },
    null,
    2,
  );

  return [
    { name: 'manifest.json', content: JSON.stringify(CHROME_BRAVE_MANIFEST, null, 2) },
    { name: 'background.js', content: createBackgroundJs() },
    { name: 'rules-engine.js', content: createRulesEngineJs() },
    { name: 'popup.html', content: createPopupHtml() },
    { name: 'popup.css', content: createPopupCss() },
    { name: 'popup.js', content: createPopupJs() },
    { name: 'options.html', content: createOptionsHtml() },
    { name: 'options.css', content: createOptionsCss() },
    { name: 'options.js', content: createOptionsJs() },
    { name: 'default-rules.json', content: defaultRulesJson },
    { name: 'tests/extension-self-test.mjs', content: createSelfTestScriptMjs() },
    { name: 'README.md', content: createReadmeMd() },
  ];
}
