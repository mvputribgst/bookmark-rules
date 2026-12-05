import type { DomainAlias, ExtensionSettings, SortRule } from '../types/bookmark';
import type { ZipFileEntry } from '../utils/zipBuilder';

export interface ManifestAuditCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export const CHROME_BRAVE_MANIFEST = {
  manifest_version: 3,
  name: 'Bookmark Rules',
  version: '1.0.0',
  description:
    'Sortir bookmark otomatis berdasarkan domain, path, tag, dan kategori serta deteksi duplikat lintas domain. 100% lokal tanpa pelacakan.',
  permissions: ['bookmarks', 'storage'],
  action: {
    default_title: 'Bookmark Rules',
    default_popup: 'popup.html',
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

  const forbiddenPermissions = ['tabs', 'history', 'cookies', 'webRequest', 'scripting', '<all_urls>'];
  const hasForbidden = permissions.some((p) => forbiddenPermissions.includes(p));

  return [
    {
      id: 'mv3',
      label: 'Standar Manifest V3 (Chrome & Brave)',
      passed: manifest.manifest_version === 3,
      detail: 'Menggunakan manifest_version: 3 dengan service worker lokal.',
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
  'fbclid', 'gclid', 'ref', 'ref_src', 'si', 'igshid'
]);

export function parseUrl(rawUrl, stripTracking = true) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const hostname = parsed.hostname.toLowerCase().replace(/^www\\./, '');
    let pathname = parsed.pathname.toLowerCase().replace(/\\/{2,}/g, '/');
    if (pathname.length > 1 && pathname.endsWith('/')) pathname = pathname.slice(0, -1);
    const kept = [];
    parsed.searchParams.forEach((v, k) => {
      const lk = k.toLowerCase();
      if (stripTracking && (TRACKING_PARAMS.has(lk) || lk.startsWith('utm_'))) return;
      kept.push([lk, v]);
    });
    kept.sort((a, b) => a[0].localeCompare(b[0]));
    const search = kept.length ? '?' + kept.map(([k, v]) => k + '=' + v).join('&') : '';
    return { hostname, pathname: pathname || '/', canonical: hostname + (pathname || '/') + search };
  } catch {
    return null;
  }
}

export function matchRule(bookmark, rules) {
  const parsed = parseUrl(bookmark.url);
  if (!parsed) return null;
  const ordered = [...rules].filter((r) => r.enabled).sort((a, b) => a.priority - b.priority);

  for (const rule of ordered) {
    if (rule.domainPattern) {
      const pats = rule.domainPattern.split(',').map((p) => p.trim().toLowerCase().replace(/^www\\./, '')).filter(Boolean);
      const ok = pats.some((p) => {
        if (p.startsWith('*.')) return parsed.hostname === p.slice(2) || parsed.hostname.endsWith('.' + p.slice(2));
        return parsed.hostname === p || parsed.hostname.endsWith('.' + p);
      });
      if (!ok) continue;
    }
    if (rule.pathPattern) {
      const pat = rule.pathPattern.trim().toLowerCase();
      if (rule.pathMatchType === 'prefix' && !parsed.pathname.startsWith(pat)) continue;
      if (rule.pathMatchType === 'exact' && parsed.pathname !== pat) continue;
      if (rule.pathMatchType === 'contains' && !parsed.pathname.includes(pat)) continue;
    }
    if (rule.titleKeyword) {
      const kws = rule.titleKeyword.split(',').map((k) => k.trim().toLowerCase()).filter(Boolean);
      if (!kws.some((k) => (bookmark.title || '').toLowerCase().includes(k))) continue;
    }
    return rule;
  }
  return null;
}
`;
}

function createBackgroundJs(): string {
  return `// Bookmark Rules — Manifest V3 Background Service Worker (Chrome & Brave)
import { matchRule } from './rules-engine.js';

async function getConfig() {
  const data = await chrome.storage.local.get(['bookmark_rules_list', 'bookmark_rules_settings']);
  return {
    rules: Array.isArray(data.bookmark_rules_list) ? data.bookmark_rules_list : [],
    settings: data.bookmark_rules_settings || { autoSortOnCreate: false, confirmBeforeManualSort: true },
  };
}

async function ensureFolderByPath(folderPath) {
  const parts = folderPath.split('/').map((s) => s.trim()).filter(Boolean);
  const tree = await chrome.bookmarks.getTree();
  let currentParentId = tree[0]?.children?.[0]?.id || '1'; // Bookmarks Bar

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
}

// Otomatis sortir ketika pengguna menambahkan bookmark baru (jika mode otomatis aktif)
chrome.bookmarks.onCreated.addListener(async (id, bookmark) => {
  if (!bookmark.url) return;
  const { rules, settings } = await getConfig();
  if (!settings.autoSortOnCreate) return;

  const matched = matchRule(bookmark, rules);
  if (!matched || !matched.targetFolderPath) return;

  const targetFolderId = await ensureFolderByPath(matched.targetFolderPath);
  if (bookmark.parentId !== targetFolderId) {
    await chrome.bookmarks.move(id, { parentId: targetFolderId });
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
      <section class="controls">
        <label class="toggle-row">
          <input type="checkbox" id="autoSortToggle" />
          <span>Sortir otomatis saat tambah bookmark</span>
        </label>
        <div class="actions">
          <button id="previewBtn" class="btn-primary">Pratinjau &amp; Sortir</button>
          <button id="scanDupBtn" class="btn-secondary">Cek Duplikat</button>
        </div>
      </section>
      <section id="previewSection" class="panel" hidden>
        <h2 id="previewTitle">Pratinjau Perubahan</h2>
        <ul id="previewList" class="list"></ul>
        <div class="actions">
          <button id="confirmApplyBtn" class="btn-primary">Terapkan Perubahan</button>
          <button id="cancelPreviewBtn" class="btn-secondary">Batal</button>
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
.toggle-row { display: flex; align-items: center; gap: 8px; font-size: 13px; cursor: pointer; }
.actions { display: flex; gap: 8px; margin-top: 8px; }
button { flex: 1; padding: 8px 12px; border-radius: 6px; font-size: 13px; font-weight: 600; cursor: pointer; border: 1px solid transparent; }
.btn-primary { background: #2563eb; color: #fff; }
.btn-secondary { background: #fff; color: #0f172a; border-color: #cbd5e1; }
.panel { background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; }
.panel h2 { margin: 0 0 8px; font-size: 13px; }
.list { margin: 0; padding-left: 16px; font-size: 12px; max-height: 180px; overflow-y: auto; }
.status { margin: 0; font-size: 12px; color: #334155; }
`;
}

function createPopupJs(): string {
  return `import { matchRule, parseUrl } from './rules-engine.js';

const autoToggle = document.getElementById('autoSortToggle');
const previewBtn = document.getElementById('previewBtn');
const scanDupBtn = document.getElementById('scanDupBtn');
const previewSection = document.getElementById('previewSection');
const previewList = document.getElementById('previewList');
const confirmApplyBtn = document.getElementById('confirmApplyBtn');
const cancelPreviewBtn = document.getElementById('cancelPreviewBtn');
const statusMsg = document.getElementById('statusMsg');

let pendingMoves = [];

async function init() {
  const stored = await chrome.storage.local.get(['bookmark_rules_settings', 'bookmark_rules_list']);
  const settings = stored.bookmark_rules_settings || { autoSortOnCreate: false };
  autoToggle.checked = Boolean(settings.autoSortOnCreate);
  if (!Array.isArray(stored.bookmark_rules_list)) {
    const res = await fetch(chrome.runtime.getURL('default-rules.json'));
    const defaults = await res.json();
    await chrome.storage.local.set({ bookmark_rules_list: defaults.rules, bookmark_rules_settings: defaults.settings });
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

async function flattenBookmarks() {
  const tree = await chrome.bookmarks.getTree();
  const out = [];
  const walk = (nodes) => {
    for (const n of nodes) {
      if (n.url) out.push(n);
      if (n.children) walk(n.children);
    }
  };
  walk(tree);
  return out;
}

previewBtn.addEventListener('click', async () => {
  const stored = await chrome.storage.local.get(['bookmark_rules_list']);
  const rules = stored.bookmark_rules_list || [];
  const all = await flattenBookmarks();
  pendingMoves = [];
  previewList.innerHTML = '';

  for (const bm of all) {
    const matched = matchRule(bm, rules);
    if (matched) {
      pendingMoves.push({ bm, rule: matched });
      const li = document.createElement('li');
      li.textContent = bm.title + ' -> ' + matched.targetFolderPath;
      previewList.appendChild(li);
    }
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
  }

  previewSection.hidden = true;
  pendingMoves = [];
  statusMsg.textContent = moved + ' bookmark berhasil dipindahkan.';
});

scanDupBtn.addEventListener('click', async () => {
  const all = await flattenBookmarks();
  const byPath = new Map();
  for (const bm of all) {
    const p = parseUrl(bm.url);
    if (!p || p.pathname === '/') continue;
    const list = byPath.get(p.pathname) || [];
    list.push(bm);
    byPath.set(p.pathname, list);
  }
  const dupGroups = [...byPath.values()].filter((g) => g.length > 1);
  statusMsg.textContent = dupGroups.length
    ? 'Ditemukan ' + dupGroups.length + ' grup potensi duplikat path.'
    : 'Tidak ditemukan bookmark duplikat.';
});

init();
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
    { name: 'default-rules.json', content: defaultRulesJson },
    { name: 'README.md', content: createReadmeMd() },
  ];
}
