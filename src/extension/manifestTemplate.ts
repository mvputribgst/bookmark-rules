import type { DomainAlias, ExtensionSettings, SortRule } from '../types/bookmark';
import { getExtensionIconEntries } from '../utils/pngIconGenerator';
import type { ZipFileEntry } from '../utils/zipBuilder';
import { MINIMAL_EXTENSION_DEFAULTS } from './minimalDefaults';
import {
  createOptionsCss,
  createOptionsHtml,
  createOptionsJs,
} from './optionsPageTemplate';
import { EXTENSION_VERSION } from './version';

export interface ManifestAuditCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export const EXTENSION_ZIP_ROOT_FOLDER = 'bookmark-rules-extension';

export const CHROME_BRAVE_MANIFEST = {
  manifest_version: 3,
  name: 'Bookmark Rules',
  version: EXTENSION_VERSION,
  minimum_chrome_version: '109',
  description:
    'Sortir bookmark otomatis berdasarkan domain, path, tag, dan kategori serta deteksi duplikat lintas domain. 100% lokal tanpa pelacakan.',
  permissions: ['bookmarks', 'storage', 'activeTab'],
  icons: {
    '16': 'icons/icon-16.png',
    '32': 'icons/icon-32.png',
    '48': 'icons/icon-48.png',
    '128': 'icons/icon-128.png',
  },
  action: {
    default_title: 'Bookmark Rules (Alt+Shift+D)',
    default_popup: 'popup.html',
    default_icon: {
      '16': 'icons/icon-16.png',
      '32': 'icons/icon-32.png',
      '48': 'icons/icon-48.png',
      '128': 'icons/icon-128.png',
    },
  },
  commands: {
    _execute_action: {
      suggested_key: {
        default: 'Alt+Shift+D',
        mac: 'Alt+Shift+D',
      },
      description: 'Buka Bookmark Rules untuk simpan tab aktif dengan tag & kategori',
    },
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
  const allowedMinimal = new Set(['bookmarks', 'storage', 'activeTab']);
  const hasForbidden = permissions.some((p) => forbiddenPermissions.includes(p));
  const onlyAllowed = permissions.every((p) => allowedMinimal.has(p));

  const icons =
    manifest.icons && typeof manifest.icons === 'object'
      ? (manifest.icons as Record<string, unknown>)
      : {};
  const hasRequiredIcons = ['16', '32', '48', '128'].every(
    (size) => typeof icons[size] === 'string' && String(icons[size]).endsWith('.png'),
  );

  return [
    {
      id: 'mv3',
      label: 'Standar Manifest V3 (Chrome 109+ & Brave 1.48+)',
      passed: manifest.manifest_version === 3 && Boolean(manifest.minimum_chrome_version),
      detail: `manifest_version: 3, minimum_chrome_version: ${String(manifest.minimum_chrome_version ?? '-')} dengan service worker ES module, pintasan Alt+Shift+D, dan halaman Opsi penuh.`,
    },
    {
      id: 'official-icons',
      label: 'Ikon PNG Resmi Lengkap (16, 32, 48, 128 px)',
      passed: hasRequiredIcons,
      detail: hasRequiredIcons
        ? 'Ikon PNG resmi 16px, 32px, 48px, dan 128px terdaftar pada manifest.icons & action.default_icon (siap Chrome Web Store).'
        : 'Manifest belum mendaftarkan ikon PNG lengkap 16/32/48/128 px.',
    },
    {
      id: 'minimal-perms',
      label: 'Izin Minimal (Hanya bookmarks, storage & activeTab saat diklik)',
      passed:
        permissions.includes('bookmarks') &&
        permissions.includes('storage') &&
        permissions.includes('activeTab') &&
        onlyAllowed &&
        !hasForbidden,
      detail: `Izin aktif: ${permissions.join(', ')} — activeTab hanya membaca URL tab aktif tepat saat Anda membuka popup (tanpa izin tabs, riwayat, atau cookie).`,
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

export function globMatch(pattern, value) {
  const p = String(pattern || '').toLowerCase();
  const s = String(value || '').toLowerCase();
  let pi = 0;
  let si = 0;
  let starIdx = -1;
  let matchIdx = 0;

  while (si < s.length) {
    if (pi < p.length && p[pi] === s[si]) {
      pi++;
      si++;
    } else if (pi < p.length && p[pi] === '*') {
      starIdx = pi;
      matchIdx = si;
      pi++;
    } else if (starIdx !== -1) {
      pi = starIdx + 1;
      matchIdx++;
      si = matchIdx;
    } else {
      return false;
    }
  }
  while (pi < p.length && p[pi] === '*') {
    pi++;
  }
  return pi === p.length;
}

export function extractHashtagsFromTitle(rawTitle) {
  const input = String(rawTitle || '').trim();
  if (!input) return { cleanTitle: '', extractedTags: [] };
  const tags = [];
  const seen = new Set();
  const hashtagRe = /(^|\\s)#([a-z0-9_-]*[a-z][a-z0-9_-]*)(?=$|\\s|[.,;!?])/gi;
  const stripped = input
    .replace(hashtagRe, (full, leadingWs, token) => {
      const normalized = String(token || '').toLowerCase();
      if (normalized.length > 0 && normalized.length <= 32) {
        if (!seen.has(normalized)) {
          seen.add(normalized);
          tags.push(normalized);
        }
        return leadingWs ? ' ' : '';
      }
      return full;
    })
    .replace(/\\s{2,}/g, ' ')
    .trim();
  return { cleanTitle: stripped || input, extractedTags: tags };
}

export function matchAllRules(bookmark, rules) {
  if (!bookmark || !bookmark.url || !Array.isArray(rules)) return [];
  const parsed = parseUrl(bookmark.url);
  if (!parsed) return [];

  const bmTags = new Set(
    Array.isArray(bookmark.tags) ? bookmark.tags.map((t) => String(t).toLowerCase()) : []
  );
  const bmCategory = typeof bookmark.category === 'string' ? bookmark.category.trim().toLowerCase() : '';

  const ordered = [...rules]
    .filter((r) => r && r.enabled)
    .sort((a, b) => (a.priority ?? 999) - (b.priority ?? 999));

  const matches = [];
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

    matches.push(rule);
  }
  return matches;
}

export function matchRule(bookmark, rules) {
  const all = matchAllRules(bookmark, rules);
  return all.length > 0 ? all[0] : null;
}

export function findDuplicateGroups(
  bookmarks,
  aliases = [],
  minPathSegments = 2,
  stripTracking = true
) {
  const safeBookmarks = Array.isArray(bookmarks) ? bookmarks.filter((b) => b && typeof b === 'object' && b.id) : [];
  const safeAliases = Array.isArray(aliases) ? aliases.filter((a) => a && typeof a === 'object' && a.fromDomain && a.toDomain) : [];
  const groups = [];
  const used = new Set();
  const parsedMap = new Map();
  for (const bm of safeBookmarks) {
    const p = parseUrl(bm.url, stripTracking);
    if (p) parsedMap.set(bm.id, p);
  }

  // Pass 1: Exact canonical duplicates
  const exactMap = new Map();
  for (const bm of safeBookmarks) {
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
    safeAliases.map((a) => [
      String(a.fromDomain).toLowerCase().replace(/^www\\./, ''),
      String(a.toDomain).toLowerCase().replace(/^www\\./, ''),
    ])
  );
  const aliasMap = new Map();
  for (const bm of safeBookmarks) {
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
  for (const bm of safeBookmarks) {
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

const VALID_DOMAIN_TOKEN_RE =
  /^(\\*\\.)?[a-z0-9*]([a-z0-9*-]*[a-z0-9*])?(\\.[a-z0-9*]([a-z0-9*-]*[a-z0-9*])?)+$/i;

function normFolderPath(raw) {
  return String(raw || '').split('/').map((s) => s.trim()).filter(Boolean).join(' / ');
}

function splitDomains(raw) {
  return String(raw || '').split(',').map((p) => p.trim().toLowerCase().replace(/^www\\./, '')).filter(Boolean);
}

function splitKws(raw) {
  return String(raw || '').split(',').map((k) => k.trim().toLowerCase()).filter(Boolean);
}

function normTags(arr) {
  return Array.from(new Set((Array.isArray(arr) ? arr : []).map((t) => String(t).trim().replace(/^#/, '').toLowerCase()).filter(Boolean)));
}

function hasAnyCond(r) {
  return Boolean(
    (r.domainPattern && r.domainPattern.trim()) ||
    (r.pathPattern && r.pathPattern.trim()) ||
    (r.titleKeyword && r.titleKeyword.trim()) ||
    normTags(r.matchTags).length > 0 ||
    (r.matchCategory && r.matchCategory.trim())
  );
}

function singleDomainSubsumes(a, b) {
  const aWild = a.includes('*');
  const bWild = b.includes('*');
  const aSub = a.startsWith('*.') && !a.slice(2).includes('*');
  const bSub = b.startsWith('*.') && !b.slice(2).includes('*');
  const aBase = aSub ? a.slice(2) : a;
  const bBase = bSub ? b.slice(2) : b;
  if ((!aWild || aSub) && (!bWild || bSub)) return bBase === aBase || bBase.endsWith('.' + aBase);
  if (aWild && !bWild) return globMatch(a, b);
  return a === b;
}

function domainSubsumes(patA, patB) {
  const tA = splitDomains(patA);
  const tB = splitDomains(patB);
  if (tA.length === 0) return true;
  if (tB.length === 0) return false;
  return tB.every((b) => tA.some((a) => singleDomainSubsumes(a, b)));
}

function domainOverlaps(patA, patB) {
  const tA = splitDomains(patA);
  const tB = splitDomains(patB);
  if (tA.length === 0 || tB.length === 0) return true;
  return tA.some((a) => tB.some((b) => singleDomainSubsumes(a, b) || singleDomainSubsumes(b, a)));
}

function matchPathVal(pathname, pat, mode) {
  const p = String(pat || '').trim().toLowerCase();
  if (!p) return true;
  const norm = String(pathname || '').toLowerCase();
  const m = mode || 'contains';
  if (m === 'exact') return norm === (p.length > 1 && p.endsWith('/') ? p.slice(0, -1) : p);
  if (m === 'prefix') {
    const pref = p.startsWith('/') ? p : '/' + p;
    return norm === pref || norm.startsWith(pref);
  }
  if (m === 'glob') {
    const pref = p.startsWith('/') ? p : '/' + p;
    return globMatch(pref, norm);
  }
  return norm.includes(p);
}

function pathSubsumes(patA, modeA, patB, modeB) {
  const a = String(patA || '').trim().toLowerCase();
  const b = String(patB || '').trim().toLowerCase();
  if (!a) return true;
  if (!b) return false;
  const mA = modeA || 'contains';
  const mB = modeB || 'contains';
  if (mA === mB && a === b) return true;
  const aPref = a.startsWith('/') ? a : '/' + a;
  const bPref = b.startsWith('/') ? b : '/' + b;
  const bExact = b.length > 1 && b.endsWith('/') ? b.slice(0, -1) : b;
  if (mA === 'contains') {
    if (mB === 'contains' || mB === 'prefix' || mB === 'exact') return b.includes(a) || bPref.includes(a);
    if (mB === 'glob') return b.split('*').some((seg) => seg.length > 0 && seg.includes(a));
  }
  if (mA === 'prefix') {
    if (mB === 'prefix' || mB === 'exact') return bPref === aPref || bPref.startsWith(aPref);
    if (mB === 'glob') return (bPref.split('*')[0] || '').startsWith(aPref);
  }
  if (mA === 'glob') {
    if (aPref === '/*' || a === '*') return true;
    if (mB === 'exact') return matchPathVal(bExact, a, 'glob');
    if (mB === 'prefix' && aPref.endsWith('/*')) return bPref.startsWith(aPref.slice(0, -1));
  }
  return false;
}

function pathOverlaps(patA, modeA, patB, modeB) {
  const a = String(patA || '').trim().toLowerCase();
  const b = String(patB || '').trim().toLowerCase();
  if (!a || !b) return true;
  const mA = modeA || 'contains';
  const mB = modeB || 'contains';
  if (pathSubsumes(a, mA, b, mB) || pathSubsumes(b, mB, a, mA)) return true;
  const aPref = a.startsWith('/') ? a : '/' + a;
  const bPref = b.startsWith('/') ? b : '/' + b;
  const aExact = a.length > 1 && a.endsWith('/') ? a.slice(0, -1) : a;
  const bExact = b.length > 1 && b.endsWith('/') ? b.slice(0, -1) : b;
  if (mA === 'exact') return matchPathVal(aExact, b, mB);
  if (mB === 'exact') return matchPathVal(bExact, a, mA);
  if (mA === 'prefix' && mB === 'prefix') return aPref.startsWith(bPref) || bPref.startsWith(aPref);
  if (mA === 'glob' && mB === 'prefix') return matchPathVal(bPref, a, 'glob') || matchPathVal(bPref.replace(/\\/$/, '') + '/x', a, 'glob');
  if (mB === 'glob' && mA === 'prefix') return matchPathVal(aPref, b, 'glob') || matchPathVal(aPref.replace(/\\/$/, '') + '/x', b, 'glob');
  return false;
}

function ruleSubsumes(a, b) {
  const kA = splitKws(a.titleKeyword);
  const kB = splitKws(b.titleKeyword);
  const titleSub = kA.length === 0 ? true : kB.length === 0 ? false : kB.every((kb) => kA.some((ka) => kb.includes(ka)));
  const tA = normTags(a.matchTags);
  const tB = normTags(b.matchTags);
  const setA = new Set(tA);
  const tagsSub = tA.length === 0 ? true : tB.length === 0 ? false : tB.every((t) => setA.has(t));
  const cA = String(a.matchCategory || '').trim().toLowerCase();
  const cB = String(b.matchCategory || '').trim().toLowerCase();
  const catSub = !cA ? true : !cB ? false : cA === cB;
  return domainSubsumes(a.domainPattern, b.domainPattern) &&
    pathSubsumes(a.pathPattern, a.pathMatchType, b.pathPattern, b.pathMatchType) &&
    titleSub && tagsSub && catSub;
}

function rulesOverlap(a, b) {
  const kA = splitKws(a.titleKeyword);
  const kB = splitKws(b.titleKeyword);
  const titleOv = kA.length === 0 || kB.length === 0 || kA.some((ka) => kB.some((kb) => ka.includes(kb) || kb.includes(ka)));
  const tA = normTags(a.matchTags);
  const tB = normTags(b.matchTags);
  const setA = new Set(tA);
  const tagsOv = tA.length === 0 || tB.length === 0 || tB.some((t) => setA.has(t));
  const cA = String(a.matchCategory || '').trim().toLowerCase();
  const cB = String(b.matchCategory || '').trim().toLowerCase();
  const catOv = !cA || !cB || cA === cB;
  return domainOverlaps(a.domainPattern, b.domainPattern) &&
    pathOverlaps(a.pathPattern, a.pathMatchType, b.pathPattern, b.pathMatchType) &&
    titleOv && tagsOv && catOv;
}

function rulesExplicitlyCompete(a, b) {
  return Boolean(
    (a.domainPattern && a.domainPattern.trim() && b.domainPattern && b.domainPattern.trim()) ||
    (a.pathPattern && a.pathPattern.trim() && b.pathPattern && b.pathPattern.trim()) ||
    (a.titleKeyword && a.titleKeyword.trim() && b.titleKeyword && b.titleKeyword.trim()) ||
    (normTags(a.matchTags).length > 0 && normTags(b.matchTags).length > 0) ||
    (a.matchCategory && a.matchCategory.trim() && b.matchCategory && b.matchCategory.trim())
  );
}

export function validateRuleset(rules) {
  const ordered = [...(Array.isArray(rules) ? rules : [])]
    .filter((r) => r && typeof r === 'object')
    .sort((a, b) => (a.priority ?? 999) - (b.priority ?? 999));
  const issues = [];

  for (const rule of ordered) {
    const label = (rule.name || '').trim() || 'Aturan Tanpa Nama';
    if (!(rule.name || '').trim()) {
      issues.push({
        id: rule.id + ':missing_name', code: 'missing_name', severity: 'error',
        ruleId: rule.id, ruleName: label, title: 'Nama aturan kosong',
        message: 'Aturan wajib memiliki nama.', suggestion: 'Isi nama aturan.',
      });
    }
    if (!normFolderPath(rule.targetFolderPath)) {
      issues.push({
        id: rule.id + ':missing_target', code: 'missing_target', severity: 'error',
        ruleId: rule.id, ruleName: label, title: 'Folder tujuan kosong',
        message: 'Folder tujuan tidak boleh kosong.', suggestion: 'Isi folder tujuan.',
      });
    }
    if (!hasAnyCond(rule)) {
      issues.push({
        id: rule.id + ':empty_conditions', code: 'empty_conditions', severity: 'error',
        ruleId: rule.id, ruleName: label, title: 'Tidak ada kondisi pencocokan',
        message: 'Aturan tanpa kondisi tidak akan pernah dijalankan.', suggestion: 'Tambahkan minimal satu kondisi atau nonaktifkan.',
        suggestedAction: 'disable_rule',
      });
    }
    if (rule.domainPattern && rule.domainPattern.trim()) {
      for (const token of rule.domainPattern.split(',').map((t) => t.trim()).filter(Boolean)) {
        if (/:\\/\\//.test(token) || token.includes('/') || /\\s/.test(token)) {
          issues.push({
            id: rule.id + ':invalid_domain_protocol', code: 'invalid_domain_pattern', severity: 'error',
            ruleId: rule.id, ruleName: label, title: 'Format domain tidak valid',
            message: 'Pola domain "' + token + '" tidak boleh mengandung protokol (https://), path (/), atau spasi.',
            suggestion: 'Tulis nama domain saja (contoh: github.com) dan pindahkan path ke kolom Pola Path.',
          });
          break;
        }
        const cleaned = token.toLowerCase().replace(/^www\\./, '');
        if ((cleaned !== 'localhost' && !VALID_DOMAIN_TOKEN_RE.test(cleaned)) || cleaned === '*' || cleaned === '*.') {
          issues.push({
            id: rule.id + ':invalid_domain_syntax', code: 'invalid_domain_pattern', severity: 'error',
            ruleId: rule.id, ruleName: label, title: 'Pola domain tidak valid',
            message: 'Pola domain "' + token + '" bukan hostname atau wildcard yang valid.',
            suggestion: 'Gunakan format seperti "github.com" atau "*.gitlab.com".',
          });
          break;
        }
      }
    }
    if (rule.pathPattern && rule.pathPattern.trim()) {
      const p = rule.pathPattern.trim();
      const mode = rule.pathMatchType || 'contains';
      if (/^https?:\\/\\//i.test(p)) {
        issues.push({
          id: rule.id + ':invalid_path_url', code: 'invalid_path_pattern', severity: 'error',
          ruleId: rule.id, ruleName: label, title: 'Pola path mengandung URL penuh',
          message: 'Kolom Pola Path berisi "' + p + '". Tulis bagian path setelah domain saja.',
          suggestion: 'Contoh: /docs atau /pull.',
        });
      } else if ((mode === 'prefix' || mode === 'exact') && p.includes('*')) {
        issues.push({
          id: rule.id + ':path_wildcard_mode', code: 'invalid_path_pattern', severity: 'warning',
          ruleId: rule.id, ruleName: label, title: 'Wildcard (*) pada mode path non-glob',
          message: 'Pola "' + p + '" memakai "*" pada mode "' + mode + '".',
          suggestion: 'Ubah Mode Path ke "Wildcard (glob *)".',
        });
      } else if (mode === 'glob' && !p.includes('*')) {
        issues.push({
          id: rule.id + ':path_glob_no_star', code: 'invalid_path_pattern', severity: 'warning',
          ruleId: rule.id, ruleName: label, title: 'Mode glob tanpa wildcard (*)',
          message: 'Mode "glob" dipilih pada "' + p + '" tanpa tanda "*".',
          suggestion: 'Tambahkan "*" atau gunakan mode prefix/exact.',
        });
      }
    }
    if (rule.enabled && !(rule.domainPattern || '').trim() && !(rule.titleKeyword || '').trim() && normTags(rule.matchTags).length === 0 && !(rule.matchCategory || '').trim()) {
      const p = (rule.pathPattern || '').trim();
      if (p === '/' || p === '/*' || p === '*') {
        issues.push({
          id: rule.id + ':overly_broad', code: 'overly_broad_rule', severity: 'warning',
          ruleId: rule.id, ruleName: label, title: 'Aturan terlalu luas (catch-all)',
          message: 'Pola path "' + p + '" tanpa batasan lain akan menangkap hampir semua bookmark.',
          suggestion: 'Persempit kondisi atau letakkan di prioritas paling bawah.',
        });
      }
    }
  }

  const prioMap = new Map();
  for (const r of ordered) {
    if (!r.enabled) continue;
    const list = prioMap.get(r.priority) || [];
    list.push(r);
    prioMap.set(r.priority, list);
  }
  for (const [prio, list] of prioMap.entries()) {
    if (list.length > 1) {
      for (let i = 1; i < list.length; i++) {
        issues.push({
          id: list[i].id + ':dup_prio:' + prio, code: 'duplicate_priority', severity: 'warning',
          ruleId: list[i].id, ruleName: list[i].name, relatedRuleId: list[0].id, relatedRuleName: list[0].name,
          title: 'Nomor prioritas ganda',
          message: 'Prioritas ' + prio + ' sama dengan aturan "' + list[0].name + '".',
          suggestion: 'Rapikan urutan prioritas.', suggestedAction: 'fix_priority',
        });
      }
    }
  }

  const active = ordered.filter((r) => r.enabled && hasAnyCond(r));
  const rankById = new Map(ordered.map((r, idx) => [r.id, idx + 1]));

  for (let i = 0; i < active.length; i++) {
    const higher = active[i];
    const higherRank = rankById.get(higher.id) || (i + 1);
    const hTarget = normFolderPath(higher.targetFolderPath).toLowerCase();
    for (let j = i + 1; j < active.length; j++) {
      const lower = active[j];
      const lTarget = normFolderPath(lower.targetFolderPath).toLowerCase();
      const sameTarget = hTarget !== '' && hTarget === lTarget;
      const hCoversL = ruleSubsumes(higher, lower);
      const lCoversH = ruleSubsumes(lower, higher);

      if (hCoversL && lCoversH) {
        if (!sameTarget) {
          issues.push({
            id: lower.id + ':contradictory:' + higher.id, code: 'contradictory_duplicate', severity: 'conflict',
            ruleId: lower.id, ruleName: lower.name, relatedRuleId: higher.id, relatedRuleName: higher.name,
            title: 'Konflik kondisi identik beda folder',
            message: 'Kondisi identik dengan #' + higherRank + ' "' + higher.name + '" (' + higher.targetFolderPath + '), sehingga aturan ini tidak akan pernah terpilih.',
            suggestion: 'Nonaktifkan salah satu aturan atau ubah kondisinya.', suggestedAction: 'disable_rule',
          });
        } else {
          issues.push({
            id: lower.id + ':redundant:' + higher.id, code: 'redundant_duplicate', severity: 'warning',
            ruleId: lower.id, ruleName: lower.name, relatedRuleId: higher.id, relatedRuleName: higher.name,
            title: 'Aturan duplikat (redundan)',
            message: 'Kondisi dan folder tujuan identik dengan #' + higherRank + ' "' + higher.name + '".',
            suggestion: 'Nonaktifkan atau hapus aturan duplikat.', suggestedAction: 'disable_rule',
          });
        }
        continue;
      }
      if (hCoversL) {
        issues.push({
          id: lower.id + ':shadowed:' + higher.id, code: 'shadowed_rule', severity: 'conflict',
          ruleId: lower.id, ruleName: lower.name, relatedRuleId: higher.id, relatedRuleName: higher.name,
          title: 'Tertutup oleh aturan #' + higherRank,
          message: 'Aturan #' + higherRank + ' "' + higher.name + '" lebih luas dan berprioritas lebih tinggi sehingga aturan ini tidak pernah berjalan.',
          suggestion: 'Naikkan aturan ini di atas #' + higherRank + '.', suggestedAction: 'move_above_related',
        });
        continue;
      }
      if (lCoversH) continue;
      if (!sameTarget && rulesExplicitlyCompete(higher, lower) && rulesOverlap(higher, lower)) {
        issues.push({
          id: lower.id + ':overlap:' + higher.id, code: 'overlapping_conflict', severity: 'conflict',
          ruleId: lower.id, ruleName: lower.name, relatedRuleId: higher.id, relatedRuleName: higher.name,
          title: 'Konflik tumpang tindih dengan #' + higherRank,
          message: 'Dapat cocok pada bookmark yang sama dengan #' + higherRank + ' "' + higher.name + '" (' + higher.targetFolderPath + '), tetapi folder tujuan berbeda.',
          suggestion: 'Persempit kondisi atau naikkan prioritas jika aturan ini seharusnya menang.',
          suggestedAction: 'move_above_related',
        });
      }
    }
  }

  const issuesByRuleId = {};
  let errorCount = 0;
  let conflictCount = 0;
  let warningCount = 0;
  for (const iss of issues) {
    if (iss.severity === 'error') errorCount++;
    else if (iss.severity === 'conflict') conflictCount++;
    else warningCount++;
    if (!issuesByRuleId[iss.ruleId]) issuesByRuleId[iss.ruleId] = [];
    issuesByRuleId[iss.ruleId].push(iss);
  }
  return {
    isHealthy: errorCount === 0 && conflictCount === 0 && warningCount === 0,
    errorCount,
    conflictCount,
    warningCount,
    issues,
    issuesByRuleId,
  };
}

export function validateDraftRule(draft, existingRules) {
  const withoutSelf = (Array.isArray(existingRules) ? existingRules : []).filter((r) => r.id !== draft.id);
  const maxPrio = withoutSelf.reduce((m, r) => Math.max(m, r.priority || 0), 0);
  const candidate = { ...draft, priority: draft.priority > 0 ? draft.priority : maxPrio + 1 };
  const report = validateRuleset([...withoutSelf, candidate]);
  return report.issues.filter((iss) => iss.ruleId === candidate.id || iss.relatedRuleId === candidate.id);
}

const ANALYZER_MULTI_TENANT_ROOTS = new Set([
  'github.io', 'gitlab.io', 'vercel.app', 'netlify.app', 'pages.dev', 'web.app',
  'firebaseapp.com', 'herokuapp.com', 'blogspot.com', 'wordpress.com', 'medium.com',
  'substack.com', 'notion.site', 'wixsite.com', 'tumblr.com', 'myshopify.com',
  'amazonaws.com', 'cloudfront.net', 'azurewebsites.net', 'googleapis.com',
  'googleusercontent.com', 'google.com', 'yahoo.com', 'live.com', 'microsoft.com',
  'apple.com', 'amazon.com', 'facebook.com', 'instagram.com', 'twitter.com',
  'x.com', 'reddit.com', 'linkedin.com', 'youtube.com', 'wikipedia.org',
  'fandom.com', 'readthedocs.io', 'gitbook.io', 'carrd.co', 'bit.ly', 't.co',
  'tinyurl.com', 'linktr.ee',
]);

const ANALYZER_GENERIC_SEGMENTS = new Set([
  'en', 'en-us', 'en-gb', 'id', 'id-id', 'fr', 'de', 'es', 'ja', 'zh', 'pt',
  'www', 'index', 'home', 'page', 'pages', 'p', 's', 'c', 'r', 'u', 'm', 'i',
  't', 'q', 'v1', 'v2', 'v3', 'about', 'search', 'login', 'signin', 'signup',
  'auth', 'account', 'profile', 'settings', 'share', 'app', 'dashboard', 'help',
  'support', 'contact', 'terms', 'privacy', 'tag', 'tags', 'category', 'categories',
  'archive', 'archives', 'feed', 'rss',
]);

const ANALYZER_BROAD_CONTENT_SEGMENTS = new Set([
  'blog', 'article', 'articles', 'post', 'posts', 'news', 'guide', 'guides',
  'doc', 'docs', 'watch', 'video', 'videos', 'wiki', 'questions', 'story',
  'stories', 'note', 'notes', 'tutorial', 'tutorials', 'learn', 'course',
  'courses', 'status', 'explore', 'discover', 'topics', 'topic', 'item',
  'items', 'product', 'products', 'view', 'detail', 'details',
]);

const ANALYZER_STOPWORDS = new Set([
  'yang', 'untuk', 'dengan', 'dalam', 'pada', 'dari', 'atau', 'akan', 'bisa',
  'dapat', 'tidak', 'sudah', 'belum', 'juga', 'lebih', 'sangat', 'semua',
  'setiap', 'lain', 'lainnya', 'tentang', 'seperti', 'sebagai', 'adalah',
  'oleh', 'karena', 'agar', 'bagi', 'serta', 'namun', 'tetapi', 'hanya',
  'cara', 'buat', 'membuat', 'menggunakan', 'pakai',
  'the', 'and', 'for', 'with', 'from', 'your', 'about', 'into', 'how', 'what',
  'when', 'where', 'which', 'while', 'this', 'that', 'these', 'those', 'their',
  'there', 'them', 'then', 'than', 'have', 'has', 'had', 'will', 'would',
  'could', 'should', 'using', 'more', 'less', 'also', 'very', 'just', 'only',
  'over', 'under', 'after', 'before',
  'guide', 'guides', 'panduan', 'tutorial', 'artikel', 'article', 'articles',
  'video', 'videos', 'blog', 'news', 'berita', 'home', 'beranda', 'page',
  'halaman', 'docs', 'documentation', 'dokumentasi', 'official', 'resmi',
  'index', 'list', 'daftar', 'best', 'terbaik', 'free', 'gratis', 'online',
  'review', 'tips', 'tricks', 'trik', 'intro', 'introduction', 'pengantar',
  'overview', 'getting', 'started', 'learn', 'belajar', 'course', 'kursus',
  'part', 'bagian', 'episode', 'chapter', 'update', 'latest', 'terbaru',
  'baru', 'lama', 'utama', 'main', 'link', 'tautan', 'site', 'website',
  'tools', 'tool', 'alat', 'lengkap', 'dasar', 'lanjutan', 'complete',
  'basic', 'advanced', 'simple', 'quick', 'reference', 'referensi', 'notes',
  'catatan', 'contoh', 'example', 'examples', 'http', 'https',
]);

const ANALYZER_BLOCKING_ISSUE_CODES = new Set([
  'shadowed_rule',
  'contradictory_duplicate',
  'redundant_duplicate',
  'overly_broad_rule',
]);

const BROWSER_ROOT_TITLES = new Set([
  'bookmarks bar', 'bilah bookmark', 'bookmarks toolbar',
  'other bookmarks', 'bookmark lainnya',
  'mobile bookmarks', 'bookmark seluler', 'bookmarks'
]);

function getRootDomainForAnalyzer(hostname) {
  const parts = String(hostname || '').toLowerCase().replace(/^www\\./, '').split('.').filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  const lastTwo = parts.slice(-2).join('.');
  if (/^(co|go|ac|or|sch|web|my|org|com|net|edu)\\.(id|uk|jp|au|sg|nz)$/.test(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return lastTwo;
}

function isSafeWildcardRootForAnalyzer(rootDomain) {
  if (!rootDomain || !rootDomain.includes('.')) return false;
  if (ANALYZER_MULTI_TENANT_ROOTS.has(rootDomain)) return false;
  if (/^(co|go|ac|or|sch|web|my|org|com|net|edu)\\.[a-z]{2}$/.test(rootDomain)) return false;
  return true;
}

function splitPathSegmentsForAnalyzer(pathname) {
  return String(pathname || '').toLowerCase().split('/').map((s) => s.trim()).filter(Boolean);
}

function isMeaningfulPathSegmentForAnalyzer(seg) {
  if (seg.length < 2) return false;
  if (/^\\d+$/.test(seg)) return false;
  if (ANALYZER_GENERIC_SEGMENTS.has(seg)) return false;
  return true;
}

function extractDomainPathPrefixesForAnalyzer(segments) {
  const out = [];
  if (segments.length === 0) return out;
  const s1 = segments[0];
  if (isMeaningfulPathSegmentForAnalyzer(s1)) {
    out.push({ prefix: '/' + s1, depth: 1 });
  }
  if (segments.length >= 2) {
    const s2 = segments[1];
    const s1Usable = s1.length >= 1 && !/^\\d+$/.test(s1) && !/^(en|en-us|en-gb|id|id-id|fr|de|es|ja|zh|pt|v1|v2|v3)$/.test(s1);
    const s2Meaningful = isMeaningfulPathSegmentForAnalyzer(s2) && !ANALYZER_BROAD_CONTENT_SEGMENTS.has(s2) && !/^[a-f0-9]{8,}$/i.test(s2);
    if (s1Usable && s2Meaningful) {
      out.push({ prefix: '/' + s1 + '/' + s2, depth: 2 });
    }
  }
  return out;
}

function extractDistinctiveCrossDomainPrefixesForAnalyzer(segments) {
  const out = [];
  if (segments.length === 0) return out;
  const s1 = segments[0];
  if (isMeaningfulPathSegmentForAnalyzer(s1) && !ANALYZER_BROAD_CONTENT_SEGMENTS.has(s1) && s1.length >= 3) {
    out.push({ prefix: '/' + s1, depth: 1 });
  }
  if (segments.length >= 2) {
    const s2 = segments[1];
    const bothMeaningful = isMeaningfulPathSegmentForAnalyzer(s1) && isMeaningfulPathSegmentForAnalyzer(s2);
    const atLeastOneSpecific = !ANALYZER_BROAD_CONTENT_SEGMENTS.has(s1) || !ANALYZER_BROAD_CONTENT_SEGMENTS.has(s2);
    if (bothMeaningful && atLeastOneSpecific && !/^[a-f0-9]{8,}$/i.test(s2)) {
      out.push({ prefix: '/' + s1 + '/' + s2, depth: 2 });
    }
  }
  return out;
}

function extractTitleTokensForAnalyzer(title) {
  return Array.from(
    new Set(
      String(title || '')
        .toLowerCase()
        .replace(/[^a-z0-9\\s-]/g, ' ')
        .split(/\\s+/)
        .map((w) => w.replace(/^-+|-+$/g, ''))
        .filter((w) => {
          if (w.length < 4 || w.length > 32) return false;
          if (/^\\d+$/.test(w)) return false;
          if (/^(19|20)\\d{2}$/.test(w)) return false;
          if (/^[a-f0-9]{6,}$/.test(w)) return false;
          if (ANALYZER_STOPWORDS.has(w)) return false;
          return true;
        })
    )
  );
}

function matchesSingleDomainUnitForAnalyzer(hostname, pattern) {
  const host = String(hostname || '').toLowerCase().replace(/^www\\./, '');
  const pat = String(pattern || '').toLowerCase().replace(/^www\\./, '');
  if (pat.startsWith('*.')) {
    const base = pat.slice(2);
    return host === base || host.endsWith('.' + base);
  }
  return host === pat || host.endsWith('.' + pat);
}

export function stripBrowserRootPrefix(folderPath) {
  const parts = String(folderPath || '').split('/').map((s) => s.trim()).filter(Boolean);
  if (parts.length > 0 && BROWSER_ROOT_TITLES.has(parts[0].toLowerCase())) {
    parts.shift();
  }
  return parts.join(' / ');
}

export function isAlreadyInTargetFolder(currentFolderPath, targetFolderPath) {
  const normTarget = normFolderPath(targetFolderPath).toLowerCase();
  if (!normTarget) return true;
  const normCurrent = stripBrowserRootPrefix(currentFolderPath).toLowerCase();
  return normCurrent === normTarget;
}

export function sanitizeFolderPathSegments(folderPath, maxDepth = 12, maxSegmentLength = 120) {
  return String(folderPath || '')
    .split('/')
    .map((s) => s.trim().slice(0, maxSegmentLength))
    .filter(Boolean)
    .slice(0, maxDepth);
}

const ALLOWED_PATH_MATCH_TYPES = new Set(['contains', 'prefix', 'exact', 'glob']);

export function sanitizeRule(raw, fallbackPriority = 1) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const name = String(raw.name || '').trim().slice(0, 120);
  const targetFolderPath = sanitizeFolderPathSegments(raw.targetFolderPath).join(' / ');
  if (!name || !targetFolderPath) return null;
  const prioNum = Number(raw.priority);
  const priority = Number.isFinite(prioNum) && prioNum >= 1 ? Math.floor(prioNum) : fallbackPriority;
  const pathMatchType = ALLOWED_PATH_MATCH_TYPES.has(raw.pathMatchType) ? raw.pathMatchType : 'contains';
  const id = String(raw.id || '').trim().slice(0, 80) || ('rule-' + fallbackPriority + '-' + Math.random().toString(36).slice(2, 7));
  return {
    id,
    name,
    enabled: raw.enabled !== false,
    priority,
    domainPattern: String(raw.domainPattern || '').trim().slice(0, 500),
    pathPattern: String(raw.pathPattern || '').trim().slice(0, 300),
    pathMatchType,
    titleKeyword: String(raw.titleKeyword || '').trim().slice(0, 300),
    matchTags: normTags(raw.matchTags).slice(0, 20),
    matchCategory: String(raw.matchCategory || '').trim().slice(0, 60),
    targetFolderPath,
    assignTags: normTags(raw.assignTags).slice(0, 20),
    assignCategory: String(raw.assignCategory || '').trim().slice(0, 60),
  };
}

function hasUnsafeKeysBounded(obj, depth = 0) {
  if (depth > 20) return true;
  if (!obj || typeof obj !== 'object') return false;
  if (Array.isArray(obj)) return obj.some((item) => hasUnsafeKeysBounded(item, depth + 1));
  for (const key of Object.keys(obj)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') return true;
    if (hasUnsafeKeysBounded(obj[key], depth + 1)) return true;
  }
  return false;
}

export function sanitizeImportedPayload(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return { ok: false, error: 'Konten JSON kosong.' };
  }
  if (rawText.length > 5 * 1024 * 1024) {
    return { ok: false, error: 'Ukuran berkas melebihi batas aman 5 MB.' };
  }
  let parsed;
  try {
    parsed = JSON.parse(rawText.trim());
  } catch {
    return { ok: false, error: 'Format JSON tidak valid (gagal diparsing).' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || hasUnsafeKeysBounded(parsed)) {
    return { ok: false, error: 'Berkas JSON tidak valid atau mengandung kunci tidak aman.' };
  }
  const validApps = new Set(['bookmark-rules-extension', 'marka-bookmark-extension']);
  if (!validApps.has(parsed.app) || parsed.schemaVersion !== 1 || !Array.isArray(parsed.rules)) {
    return { ok: false, error: 'Format bukan berkas ekspor Bookmark Rules v1.' };
  }
  if (parsed.rules.length > 500) {
    return { ok: false, error: 'Jumlah aturan melebihi batas aman (maksimal 500 aturan).' };
  }

  const sanitizedRules = [];
  const seenRuleIds = new Set();
  for (let i = 0; i < parsed.rules.length; i++) {
    const clean = sanitizeRule(parsed.rules[i], i + 1);
    if (!clean) continue;
    if (seenRuleIds.has(clean.id)) {
      clean.id = clean.id + '-' + (i + 1);
    }
    seenRuleIds.add(clean.id);
    sanitizedRules.push(clean);
  }

  const domainAliases = [];
  if (Array.isArray(parsed.domainAliases)) {
    for (let i = 0; i < Math.min(parsed.domainAliases.length, 300); i++) {
      const a = parsed.domainAliases[i];
      if (!a || typeof a !== 'object') continue;
      const fromDomain = String(a.fromDomain || '').trim().toLowerCase().replace(/^https?:\\/\\//, '').replace(/\\/.*$/, '');
      const toDomain = String(a.toDomain || '').trim().toLowerCase().replace(/^https?:\\/\\//, '').replace(/\\/.*$/, '');
      if (!fromDomain || !toDomain || fromDomain === toDomain) continue;
      domainAliases.push({
        id: String(a.id || ('alias-' + (i + 1))).slice(0, 80),
        fromDomain: fromDomain.slice(0, 120),
        toDomain: toDomain.slice(0, 120),
        note: String(a.note || '').trim().slice(0, 160),
      });
    }
  }

  const categories = Array.isArray(parsed.categories)
    ? Array.from(new Set(parsed.categories.map((c) => String(c || '').trim().slice(0, 60)).filter(Boolean))).slice(0, 100)
    : [];
  const tags = Array.isArray(parsed.tags)
    ? normTags(parsed.tags).slice(0, 200)
    : [];

  const settings = {};
  if (parsed.settings && typeof parsed.settings === 'object' && !Array.isArray(parsed.settings)) {
    if (typeof parsed.settings.autoSortOnCreate === 'boolean') settings.autoSortOnCreate = parsed.settings.autoSortOnCreate;
    if (typeof parsed.settings.confirmBeforeManualSort === 'boolean') settings.confirmBeforeManualSort = parsed.settings.confirmBeforeManualSort;
    if (typeof parsed.settings.stripTrackingParams === 'boolean') settings.stripTrackingParams = parsed.settings.stripTrackingParams;
    const minSeg = Number(parsed.settings.minPathSegmentsForCrossDomain);
    if (Number.isFinite(minSeg) && minSeg >= 1 && minSeg <= 5) {
      settings.minPathSegmentsForCrossDomain = Math.floor(minSeg);
    }
  }

  return {
    ok: true,
    payload: {
      rules: sanitizedRules,
      droppedRules: parsed.rules.length - sanitizedRules.length,
      domainAliases,
      categories,
      tags,
      settings,
    },
  };
}

export function analyzeNaturalFolders({
  folders = [],
  bookmarks = [],
  existingRules = [],
  rootContainerIds = ['0', '1', '2', '3'],
}) {
  const rootSet = new Set((Array.isArray(rootContainerIds) ? rootContainerIds : ['0', '1', '2', '3']).map(String));
  const safeFolders = Array.isArray(folders) ? folders.filter((f) => f && typeof f === 'object') : [];
  const safeBookmarks = Array.isArray(bookmarks) ? bookmarks.filter((b) => b && typeof b === 'object') : [];
  const safeExistingRules = Array.isArray(existingRules) ? existingRules.filter((r) => r && typeof r === 'object') : [];
  const bookmarksByFolder = new Map();
  const organizedBookmarks = [];

  for (const bm of safeBookmarks) {
    const fId = String(bm.parentId ?? bm.folderId ?? '');
    if (!fId || rootSet.has(fId)) continue;
    const parsed = parseUrl(bm.url, true);
    if (!parsed) continue;
    const list = bookmarksByFolder.get(fId) || [];
    list.push(bm);
    bookmarksByFolder.set(fId, list);
    organizedBookmarks.push({ bm, fId, hostname: parsed.hostname });
  }

  let analyzedFolders = 0;
  let alreadyCoveredFolders = 0;
  let skippedLowSignalFolders = 0;
  const proposals = [];

  for (const folder of safeFolders) {
    const fId = String(folder.id || '');
    if (!fId || rootSet.has(fId)) continue;
    const items = bookmarksByFolder.get(fId) || [];
    if (items.length < 2) continue;

    const targetPath = stripBrowserRootPrefix(folder.path || folder.name || '');
    if (!targetPath) continue;
    const targetLower = targetPath.toLowerCase();

    analyzedFolders++;

    const uncoveredItems = items.filter((bm) => {
      const matched = matchRule(bm, safeExistingRules);
      if (!matched) return true;
      return normFolderPath(matched.targetFolderPath).toLowerCase() !== targetLower;
    });

    if (uncoveredItems.length === 0) {
      alreadyCoveredFolders++;
      continue;
    }

    const coveredRatio = (items.length - uncoveredItems.length) / items.length;
    if (coveredRatio >= 0.7 && uncoveredItems.length < 2) {
      alreadyCoveredFolders++;
      continue;
    }

    const workingItems = uncoveredItems.length >= 2 ? uncoveredItems : items;
    const parsedEntries = [];
    for (const bm of workingItems) {
      const parsed = parseUrl(bm.url, true);
      if (!parsed) continue;
      parsedEntries.push({
        bm,
        hostname: parsed.hostname,
        rootDomain: getRootDomainForAnalyzer(parsed.hostname),
        pathname: parsed.pathname,
        pathSegments: splitPathSegmentsForAnalyzer(parsed.pathname),
      });
    }
    if (parsedEntries.length < 2) {
      skippedLowSignalFolders++;
      continue;
    }

    const otherFolderItems = organizedBookmarks.filter((o) => o.fId !== fId);
    const exactHostEntries = new Map();
    const rootDomainEntries = new Map();
    const rootDomainSubhosts = new Map();
    const crossDomainPathDomains = new Map();
    const tagCounts = new Map();
    const categoryCounts = new Map();
    const titleTokenCounts = new Map();

    for (const entry of parsedEntries) {
      const hList = exactHostEntries.get(entry.hostname) || [];
      hList.push(entry);
      exactHostEntries.set(entry.hostname, hList);

      const rList = rootDomainEntries.get(entry.rootDomain) || [];
      rList.push(entry);
      rootDomainEntries.set(entry.rootDomain, rList);

      const subSet = rootDomainSubhosts.get(entry.rootDomain) || new Set();
      subSet.add(entry.hostname);
      rootDomainSubhosts.set(entry.rootDomain, subSet);

      for (const { prefix, depth } of extractDistinctiveCrossDomainPrefixesForAnalyzer(entry.pathSegments)) {
        const rec = crossDomainPathDomains.get(prefix) || { count: 0, domains: new Set(), depth };
        rec.count++;
        rec.domains.add(entry.hostname);
        crossDomainPathDomains.set(prefix, rec);
      }

      for (const tag of Array.isArray(entry.bm.tags) ? entry.bm.tags : []) {
        const clean = String(tag || '').trim().toLowerCase();
        if (clean) tagCounts.set(clean, (tagCounts.get(clean) || 0) + 1);
      }
      if (typeof entry.bm.category === 'string' && entry.bm.category.trim()) {
        const cat = entry.bm.category.trim();
        categoryCounts.set(cat, (categoryCounts.get(cat) || 0) + 1);
      }
      for (const tok of extractTitleTokensForAnalyzer(entry.bm.title)) {
        titleTokenCounts.set(tok, (titleTokenCounts.get(tok) || 0) + 1);
      }
    }

    const dominantCategoryEntry = Array.from(categoryCounts.entries()).sort((a, b) => b[1] - a[1])[0];
    const dominantCategory =
      dominantCategoryEntry && dominantCategoryEntry[1] >= 2 && dominantCategoryEntry[1] / parsedEntries.length >= 0.7
        ? dominantCategoryEntry[0]
        : '';

    const dominantTags = Array.from(tagCounts.entries())
      .filter(([, count]) => count >= 2 && count / parsedEntries.length >= 0.6)
      .sort((a, b) => b[1] - a[1]);

    const domainUnits = [];
    const coveredByWildcardRoots = new Set();

    for (const [root, subSet] of rootDomainSubhosts.entries()) {
      const entries = rootDomainEntries.get(root) || [];
      if (subSet.size >= 2 && entries.length >= 2 && isSafeWildcardRootForAnalyzer(root)) {
        domainUnits.push({ pattern: '*.' + root, entries, isWildcard: true });
        coveredByWildcardRoots.add(root);
      }
    }

    for (const [host, entries] of exactHostEntries.entries()) {
      if (entries.length < 2) continue;
      const root = getRootDomainForAnalyzer(host);
      if (coveredByWildcardRoots.has(root)) continue;
      domainUnits.push({ pattern: host, entries, isWildcard: false });
    }

    domainUnits.sort((a, b) => b.entries.length - a.entries.length);

    const candidates = [];

    for (const unit of domainUnits) {
      const prefixCounts = new Map();
      for (const entry of unit.entries) {
        const seen = new Set();
        for (const { prefix, depth } of extractDomainPathPrefixesForAnalyzer(entry.pathSegments)) {
          if (seen.has(prefix)) continue;
          seen.add(prefix);
          const rec = prefixCounts.get(prefix) || { count: 0, depth };
          rec.count++;
          prefixCounts.set(prefix, rec);
        }
      }

      const domainPct = Math.round((unit.entries.length / parsedEntries.length) * 100);
      for (const [prefix, info] of prefixCounts.entries()) {
        if (info.count < 2 || info.count / unit.entries.length < 0.75) continue;
        candidates.push({
          domainPattern: unit.pattern,
          pathPattern: prefix,
          pathMatchType: 'prefix',
          titleKeyword: '',
          matchTags: [],
          matchCategory: '',
          signals: [
            unit.isWildcard
              ? 'Subdomain berulang ' + unit.pattern + ' (' + domainPct + '% isi folder)'
              : 'Domain berulang ' + unit.pattern + ' (' + domainPct + '% isi folder)',
            'Path konsisten diawali "' + prefix + '"',
          ],
          specificityBonus: info.depth >= 2 ? 20 : 18,
          minMatches: 2,
          minRecall: 0.6,
          minPrecision: 0.75,
          pathDepth: info.depth,
        });
      }

      candidates.push({
        domainPattern: unit.pattern,
        pathPattern: '',
        pathMatchType: 'contains',
        titleKeyword: '',
        matchTags: [],
        matchCategory: '',
        signals: [
          unit.isWildcard
            ? 'Banyak subdomain konsisten pada ' + unit.pattern + ' (' + unit.entries.length + '/' + parsedEntries.length + ' bookmark)'
            : domainPct + '% domain berasal dari ' + unit.pattern,
        ],
        specificityBonus: 14,
        minMatches: 2,
        minRecall: 0.6,
        minPrecision: 0.75,
        pathDepth: 0,
      });
    }

    const cleanRecurringUnits = domainUnits.filter((unit) => {
      const otherHits = otherFolderItems.filter((o) => matchesSingleDomainUnitForAnalyzer(o.hostname, unit.pattern)).length;
      return unit.entries.length / (unit.entries.length + otherHits) >= 0.75;
    });

    if (cleanRecurringUnits.length >= 2) {
      const topUnits = cleanRecurringUnits.slice(0, 3);
      const joined = topUnits.map((u) => u.pattern).join(', ');
      candidates.push({
        domainPattern: joined,
        pathPattern: '',
        pathMatchType: 'contains',
        titleKeyword: '',
        matchTags: [],
        matchCategory: '',
        signals: [topUnits.length + ' domain berulang eksklusif (' + joined + ', masing-masing ≥ 2 bookmark)'],
        specificityBonus: 11,
        minMatches: 4,
        minRecall: 0.65,
        minPrecision: 0.8,
        pathDepth: 0,
      });
    }

    for (const [tag, count] of dominantTags.slice(0, 2)) {
      candidates.push({
        domainPattern: '',
        pathPattern: '',
        pathMatchType: 'contains',
        titleKeyword: '',
        matchTags: [tag],
        matchCategory: '',
        signals: ['Tag #' + tag + ' konsisten (' + count + '/' + parsedEntries.length + ' bookmark)'],
        specificityBonus: 13,
        minMatches: 2,
        minRecall: 0.6,
        minPrecision: 0.8,
        pathDepth: 0,
      });
    }

    if (dominantCategory) {
      const catCount = categoryCounts.get(dominantCategory) || 0;
      candidates.push({
        domainPattern: '',
        pathPattern: '',
        pathMatchType: 'contains',
        titleKeyword: '',
        matchTags: [],
        matchCategory: dominantCategory,
        signals: ['Kategori "' + dominantCategory + '" konsisten (' + catCount + '/' + parsedEntries.length + ' bookmark)'],
        specificityBonus: 11,
        minMatches: 2,
        minRecall: 0.7,
        minPrecision: 0.85,
        pathDepth: 0,
      });
    }

    for (const [prefix, info] of crossDomainPathDomains.entries()) {
      if (info.count < 3 || info.domains.size < 2 || info.count / parsedEntries.length < 0.75) continue;
      candidates.push({
        domainPattern: '',
        pathPattern: prefix,
        pathMatchType: 'prefix',
        titleKeyword: '',
        matchTags: [],
        matchCategory: '',
        signals: ['Path spesifik "' + prefix + '" berulang di ' + info.domains.size + ' domain (' + info.count + '/' + parsedEntries.length + ' bookmark)'],
        specificityBonus: info.depth >= 2 ? 10 : 8,
        minMatches: 3,
        minRecall: 0.75,
        minPrecision: 0.85,
        pathDepth: info.depth,
      });
    }

    const topTitleTokens = Array.from(titleTokenCounts.entries())
      .filter(([, count]) => count >= 3 && count / parsedEntries.length >= 0.75)
      .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
      .slice(0, 2);

    for (const [token, count] of topTitleTokens) {
      candidates.push({
        domainPattern: '',
        pathPattern: '',
        pathMatchType: 'contains',
        titleKeyword: token,
        matchTags: [],
        matchCategory: '',
        signals: ['Kata kunci judul spesifik "' + token + '" (' + count + '/' + parsedEntries.length + ' bookmark)'],
        specificityBonus: 8,
        minMatches: 3,
        minRecall: 0.75,
        minPrecision: 0.85,
        pathDepth: 0,
      });
    }

    const folderName = folder.name || targetPath.split(' / ').pop() || 'Folder';
    const passing = [];

    for (const draft of candidates) {
      const candidateRule = {
        id: 'proposal-' + fId,
        name: 'Auto: ' + folderName,
        enabled: true,
        priority: existingRules.length + proposals.length + 1,
        domainPattern: draft.domainPattern,
        pathPattern: draft.pathPattern,
        pathMatchType: draft.pathMatchType,
        titleKeyword: draft.titleKeyword,
        matchTags: draft.matchTags,
        matchCategory: draft.matchCategory,
        targetFolderPath: targetPath,
        assignTags: dominantTags.length > 0 && draft.matchTags.length === 0 ? [dominantTags[0][0]] : [],
        assignCategory: dominantCategory && !draft.matchCategory ? dominantCategory : '',
      };

      const matchedBookmarks = workingItems.filter((bm) => matchAllRules(bm, [candidateRule]).length > 0);
      const inFolderMatched = matchedBookmarks.length;
      if (inFolderMatched < draft.minMatches) continue;

      const recall = inFolderMatched / workingItems.length;
      if (recall < draft.minRecall) continue;

      const crossFolderMatchCount = otherFolderItems.filter((o) => matchAllRules(o.bm, [candidateRule]).length > 0).length;
      const precision = inFolderMatched / (inFolderMatched + crossFolderMatchCount);
      if (precision < draft.minPrecision) continue;
      if (inFolderMatched === 2 && crossFolderMatchCount > 0) continue;

      const draftIssues = validateDraftRule(candidateRule, existingRules);
      if (draftIssues.some((i) => i.severity === 'error')) continue;
      if (draftIssues.some((i) => ANALYZER_BLOCKING_ISSUE_CODES.has(i.code))) continue;

      const conflictCount = draftIssues.filter((i) => i.severity === 'conflict').length;
      const warningCount = draftIssues.filter((i) => i.severity === 'warning').length;

      const f1 = (2 * precision * recall) / (precision + recall);
      let confidence = Math.round(f1 * 72) + draft.specificityBonus;
      if (inFolderMatched >= 5) confidence += 8;
      else if (inFolderMatched >= 3) confidence += 5;
      confidence -= Math.round((1 - precision) * 25);
      confidence -= conflictCount * 20;
      confidence = Math.max(0, Math.min(98, confidence));
      if (confidence < 65) continue;

      passing.push({
        draft,
        rule: candidateRule,
        matchedBookmarks,
        crossFolderMatchCount,
        recall,
        precision,
        confidence,
        conflictCount,
        warningCount,
      });
    }

    if (passing.length === 0) {
      skippedLowSignalFolders++;
      continue;
    }

    passing.sort((a, b) => {
      if (b.confidence !== a.confidence) return b.confidence - a.confidence;
      if (b.precision !== a.precision) return b.precision - a.precision;
      if (b.recall !== a.recall) return b.recall - a.recall;
      if (b.draft.specificityBonus !== a.draft.specificityBonus) return b.draft.specificityBonus - a.draft.specificityBonus;
      return b.draft.pathDepth - a.draft.pathDepth;
    });

    const best = passing[0];
    const precisionPct = Math.round(best.precision * 100);
    const enrichedSignals = [
      ...best.draft.signals,
      best.crossFolderMatchCount === 0
        ? 'Eksklusif di folder ini (0 bentrok folder lain)'
        : 'Presisi lintas folder ' + precisionPct + '% (' + best.crossFolderMatchCount + ' cocok di folder lain)',
    ];

    proposals.push({
      id: best.rule.id,
      folderId: fId,
      folderName,
      targetFolderPath: targetPath,
      proposedName: best.rule.name,
      domainPattern: best.rule.domainPattern,
      pathPattern: best.rule.pathPattern,
      pathMatchType: best.rule.pathMatchType,
      titleKeyword: best.rule.titleKeyword,
      matchTags: best.rule.matchTags,
      matchCategory: best.rule.matchCategory,
      assignTags: best.rule.assignTags,
      assignCategory: best.rule.assignCategory,
      confidence: best.confidence,
      precision: precisionPct,
      crossFolderMatchCount: best.crossFolderMatchCount,
      matchedCount: best.matchedBookmarks.length,
      totalInFolder: items.length,
      signals: enrichedSignals,
      sampleBookmarks: best.matchedBookmarks.slice(0, 3).map((b) => ({
        id: b.id,
        title: b.title,
        url: b.url,
      })),
      conflictCount: best.conflictCount,
      warningCount: best.warningCount,
    });
  }

  proposals.sort((a, b) => b.confidence - a.confidence || b.precision - a.precision || b.matchedCount - a.matchedCount);

  return {
    analyzedFolders,
    alreadyCoveredFolders,
    skippedLowSignalFolders,
    proposals,
  };
}

export function paginateList(allItems, requestedPage = 1, requestedPageSize = 10) {
  const list = Array.isArray(allItems) ? allItems : [];
  const pageSize = Math.max(1, Math.floor(Number(requestedPageSize) || 10));
  const totalItems = list.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safeRequested = Math.floor(Number(requestedPage) || 1);
  const currentPage = Math.min(Math.max(1, safeRequested), totalPages);
  if (totalItems === 0) {
    return {
      items: [],
      currentPage: 1,
      pageSize,
      totalItems: 0,
      totalPages: 1,
      startIndex: 0,
      endIndex: 0,
      hasPrev: false,
      hasNext: false,
    };
  }
  const start = (currentPage - 1) * pageSize;
  const end = Math.min(start + pageSize, totalItems);
  return {
    items: list.slice(start, end),
    currentPage,
    pageSize,
    totalItems,
    totalPages,
    startIndex: start + 1,
    endIndex: end,
    hasPrev: currentPage > 1,
    hasNext: currentPage < totalPages,
  };
}

export function buildPageTokens(currentPage, totalPages) {
  const safeTotal = Math.max(1, Math.floor(Number(totalPages) || 1));
  const safeCurrent = Math.min(Math.max(1, Math.floor(Number(currentPage) || 1)), safeTotal);
  if (safeTotal <= 7) {
    return Array.from({ length: safeTotal }, (_, i) => i + 1);
  }
  const tokens = [1];
  const windowStart = Math.max(2, safeCurrent - 1);
  const windowEnd = Math.min(safeTotal - 1, safeCurrent + 1);
  if (windowStart > 2) tokens.push('ellipsis');
  for (let p = windowStart; p <= windowEnd; p++) tokens.push(p);
  if (windowEnd < safeTotal - 1) tokens.push('ellipsis');
  tokens.push(safeTotal);
  return tokens;
}
`;
}

function createBackgroundJs(): string {
  return `// Bookmark Rules — Manifest V3 Background Service Worker (Chrome & Brave)
import { DEFAULT_EXTENSION_CONFIG } from './default-rules.js';
import {
  extractHashtagsFromTitle,
  matchRule,
  sanitizeFolderPathSegments,
} from './rules-engine.js';

// Mutex queue mencegah pembuatan folder duplikat saat Chrome/Brave Sync, batch sortir, atau impor paralel
let folderQueue = Promise.resolve();
// Mutex queue mencegah race-condition saling menimpa pada penulisan chrome.storage.local
let storageQueue = Promise.resolve();
// Ref-counted map melacak URL yang sedang disimpan lewat popup agar onCreated tidak memproses ganda
const popupManagedUrls = new Map();
// Jeda auto-sort saat pengguna sedang melakukan impor HTML massal (onImportBegan -> onImportEnded)
let isBulkImporting = false;
let bulkImportGuardTimer = null;

function markPopupManagedUrl(url) {
  popupManagedUrls.set(url, (popupManagedUrls.get(url) || 0) + 1);
}

function unmarkPopupManagedUrl(url) {
  const count = (popupManagedUrls.get(url) || 0) - 1;
  if (count <= 0) popupManagedUrls.delete(url);
  else popupManagedUrls.set(url, count);
}

function enqueueStorageWrite(taskFn) {
  const nextTask = storageQueue.then(() => taskFn());
  storageQueue = nextTask.catch(() => {});
  return nextTask;
}

async function ensureDefaultStorageInitialized() {
  return enqueueStorageWrite(async () => {
    const existing = await chrome.storage.local.get([
      'bookmark_rules_list',
      'bookmark_rules_settings',
      'bookmark_rules_aliases',
      'bookmark_rules_categories',
      'bookmark_rules_tags',
      'bookmark_rules_metadata',
    ]);
    // Jangan pernah menimpa aturan milik pengguna yang sudah ada saat ekstensi diperbarui
    if (Array.isArray(existing.bookmark_rules_list)) return;

    const defaults = DEFAULT_EXTENSION_CONFIG || {};
    await chrome.storage.local.set({
      bookmark_rules_list: Array.isArray(defaults.rules) ? defaults.rules : [],
      bookmark_rules_settings: {
        autoSortOnCreate: false,
        confirmBeforeManualSort: true,
        stripTrackingParams: true,
        minPathSegmentsForCrossDomain: 2,
        ...(defaults.settings || {}),
      },
      bookmark_rules_aliases: Array.isArray(defaults.domainAliases) ? defaults.domainAliases : [],
      bookmark_rules_categories: Array.isArray(defaults.categories) ? defaults.categories : [],
      bookmark_rules_tags: Array.isArray(defaults.tags) ? defaults.tags : [],
      bookmark_rules_metadata:
        existing.bookmark_rules_metadata && typeof existing.bookmark_rules_metadata === 'object'
          ? existing.bookmark_rules_metadata
          : {},
    });
  });
}

function collectLiveBookmarkIds(nodes, acc = new Set()) {
  if (!Array.isArray(nodes)) return acc;
  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;
    if (node.id && node.url) acc.add(String(node.id));
    if (Array.isArray(node.children)) {
      collectLiveBookmarkIds(node.children, acc);
    }
  }
  return acc;
}

async function pruneOrphanMetadata() {
  return enqueueStorageWrite(async () => {
    const [tree, stored] = await Promise.all([
      chrome.bookmarks.getTree(),
      chrome.storage.local.get(['bookmark_rules_metadata']),
    ]);
    const currentMeta =
      stored.bookmark_rules_metadata && typeof stored.bookmark_rules_metadata === 'object'
        ? stored.bookmark_rules_metadata
        : null;
    if (!currentMeta) return 0;

    const liveIds = collectLiveBookmarkIds(tree);
    let pruned = 0;
    const nextMeta = {};
    for (const [id, value] of Object.entries(currentMeta)) {
      if (liveIds.has(String(id))) {
        nextMeta[id] = value;
      } else {
        pruned++;
      }
    }
    if (pruned > 0) {
      await chrome.storage.local.set({ bookmark_rules_metadata: nextMeta });
    }
    return pruned;
  });
}

chrome.runtime.onInstalled.addListener(() => {
  ensureDefaultStorageInitialized()
    .then(() => pruneOrphanMetadata())
    .catch((err) => {
      console.warn('[Bookmark Rules] Gagal menginisialisasi konfigurasi awal:', err);
    });
});

if (chrome.runtime.onStartup && typeof chrome.runtime.onStartup.addListener === 'function') {
  chrome.runtime.onStartup.addListener(() => {
    pruneOrphanMetadata().catch((err) => {
      console.warn('[Bookmark Rules] Gagal membersihkan metadata yatim saat startup:', err);
    });
  });
}

if (chrome.bookmarks.onImportBegan && typeof chrome.bookmarks.onImportBegan.addListener === 'function') {
  chrome.bookmarks.onImportBegan.addListener(() => {
    isBulkImporting = true;
    if (bulkImportGuardTimer) clearTimeout(bulkImportGuardTimer);
    // Pengaman: buka kembali jeda otomatis setelah 60 detik bila impor dibatalkan tiba-tiba
    bulkImportGuardTimer = setTimeout(() => {
      isBulkImporting = false;
      bulkImportGuardTimer = null;
    }, 60000);
  });
}

if (chrome.bookmarks.onImportEnded && typeof chrome.bookmarks.onImportEnded.addListener === 'function') {
  chrome.bookmarks.onImportEnded.addListener(() => {
    isBulkImporting = false;
    if (bulkImportGuardTimer) {
      clearTimeout(bulkImportGuardTimer);
      bulkImportGuardTimer = null;
    }
  });
}

async function getConfig() {
  try {
    const data = await chrome.storage.local.get([
      'bookmark_rules_list',
      'bookmark_rules_settings',
      'bookmark_rules_metadata',
      'bookmark_rules_tags',
    ]);
    return {
      rules: Array.isArray(data.bookmark_rules_list) ? data.bookmark_rules_list : [],
      settings: data.bookmark_rules_settings || { autoSortOnCreate: false, confirmBeforeManualSort: true },
      metadata: data.bookmark_rules_metadata && typeof data.bookmark_rules_metadata === 'object'
        ? data.bookmark_rules_metadata
        : {},
      knownTags: Array.isArray(data.bookmark_rules_tags) ? data.bookmark_rules_tags : [],
    };
  } catch {
    return {
      rules: [],
      settings: { autoSortOnCreate: false, confirmBeforeManualSort: true },
      metadata: {},
      knownTags: [],
    };
  }
}

async function upsertBookmarkMetadataSerialized(bookmarkId, tags, category) {
  return enqueueStorageWrite(async () => {
    const data = await chrome.storage.local.get(['bookmark_rules_metadata', 'bookmark_rules_tags']);
    const currentMeta =
      data.bookmark_rules_metadata && typeof data.bookmark_rules_metadata === 'object'
        ? data.bookmark_rules_metadata
        : {};
    const currentTags = Array.isArray(data.bookmark_rules_tags) ? data.bookmark_rules_tags : [];

    const nextMeta = {
      ...currentMeta,
      [String(bookmarkId)]: { tags, category },
    };
    const nextKnownTags = Array.from(new Set([...currentTags, ...tags]));
    await chrome.storage.local.set({
      bookmark_rules_metadata: nextMeta,
      bookmark_rules_tags: nextKnownTags,
    });
  });
}

async function upsertMetadataBatchSerialized(updates) {
  if (!Array.isArray(updates) || updates.length === 0) return;
  return enqueueStorageWrite(async () => {
    const data = await chrome.storage.local.get(['bookmark_rules_metadata', 'bookmark_rules_tags']);
    const currentMeta =
      data.bookmark_rules_metadata && typeof data.bookmark_rules_metadata === 'object'
        ? data.bookmark_rules_metadata
        : {};
    const currentTags = Array.isArray(data.bookmark_rules_tags) ? data.bookmark_rules_tags : [];
    const nextMeta = { ...currentMeta };
    const extraTags = [];

    for (const upd of updates) {
      const id = String(upd.bookmarkId);
      const prev = nextMeta[id] || { tags: [], category: '' };
      const mergedTags = Array.from(
        new Set([...(Array.isArray(prev.tags) ? prev.tags : []), ...(Array.isArray(upd.assignTags) ? upd.assignTags : [])])
      );
      const nextCat = upd.assignCategory || prev.category || '';
      nextMeta[id] = { tags: mergedTags, category: nextCat };
      for (const t of mergedTags) extraTags.push(t);
    }

    await chrome.storage.local.set({
      bookmark_rules_metadata: nextMeta,
      bookmark_rules_tags: Array.from(new Set([...currentTags, ...extraTags])),
    });
  });
}

function collectRemovedNodeIds(rootId, node, acc = new Set()) {
  if (rootId) acc.add(String(rootId));
  if (node && typeof node === 'object') {
    if (node.id) acc.add(String(node.id));
    if (Array.isArray(node.children)) {
      for (const child of node.children) {
        collectRemovedNodeIds(null, child, acc);
      }
    }
  }
  return acc;
}

async function resolveDefaultRootId() {
  const tree = await chrome.bookmarks.getTree();
  const rootChildren = Array.isArray(tree?.[0]?.children) ? tree[0].children : [];
  const writable = rootChildren.filter((n) => n && !n.unmodifiable);
  const preferred =
    writable.find((n) => n.id === '1') ||
    writable[0] ||
    rootChildren.find((n) => n.id === '1') ||
    rootChildren[0];
  return preferred ? preferred.id : '1';
}

function ensureFolderByPathSerialized(folderPath) {
  const task = folderQueue.then(async () => {
    const parts = sanitizeFolderPathSegments(folderPath, 12, 120);
    if (parts.length === 0) return resolveDefaultRootId();

    let currentParentId = await resolveDefaultRootId();
    for (const part of parts) {
      const children = await chrome.bookmarks.getChildren(currentParentId);
      const found = children.find(
        (c) => c && !c.url && !c.unmodifiable && String(c.title || '').toLowerCase() === part.toLowerCase()
      );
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

async function applyBatchSortMoves(payload) {
  const moves = Array.isArray(payload?.moves) ? payload.moves : [];
  if (moves.length === 0) {
    return { ok: true, moved: 0, skipped: 0, failed: 0 };
  }

  let moved = 0;
  let skipped = 0;
  let failed = 0;
  const folderCache = new Map();
  const metadataUpdates = [];

  for (const item of moves) {
    const bookmarkId = String(item?.bookmarkId || '').trim();
    const targetPath = sanitizeFolderPathSegments(item?.targetFolderPath, 12, 120).join(' / ');
    if (!bookmarkId || !targetPath) {
      skipped++;
      continue;
    }

    try {
      const nodes = typeof chrome.bookmarks.get === 'function' ? await chrome.bookmarks.get(bookmarkId) : null;
      const currentNode = Array.isArray(nodes) ? nodes[0] : null;
      if (currentNode) {
        if (!currentNode.url || currentNode.unmodifiable) {
          skipped++;
          continue;
        }
      }

      const cacheKey = targetPath.toLowerCase();
      let targetFolderId = folderCache.get(cacheKey);
      if (!targetFolderId) {
        targetFolderId = await ensureFolderByPathSerialized(targetPath);
        folderCache.set(cacheKey, targetFolderId);
      }

      if (!currentNode || currentNode.parentId !== targetFolderId) {
        await chrome.bookmarks.move(bookmarkId, { parentId: targetFolderId });
        moved++;
      } else {
        skipped++;
      }

      const assignTags = Array.isArray(item.assignTags)
        ? item.assignTags.map((t) => String(t).trim().replace(/^#/, '').toLowerCase()).filter(Boolean)
        : [];
      const assignCategory = typeof item.assignCategory === 'string' ? item.assignCategory.trim() : '';
      if (assignTags.length > 0 || assignCategory) {
        metadataUpdates.push({ bookmarkId, assignTags, assignCategory });
      }
    } catch {
      failed++;
    }
  }

  if (metadataUpdates.length > 0) {
    try {
      await upsertMetadataBatchSerialized(metadataUpdates);
    } catch (err) {
      console.warn('[Bookmark Rules] Gagal menyimpan metadata batch sortir:', err);
    }
  }

  return { ok: true, moved, skipped, failed };
}

async function saveBookmarkFromPopup(payload) {
  const rawUrl = String(payload?.url || '').trim();
  if (!/^https?:\\/\\//i.test(rawUrl)) {
    return { ok: false, error: 'Hanya URL http:// atau https:// yang dapat disimpan.' };
  }

  await ensureDefaultStorageInitialized();
  const { rules, settings } = await getConfig();
  const { cleanTitle, extractedTags } = extractHashtagsFromTitle(payload?.title || rawUrl);
  const inputTags = Array.isArray(payload?.tags) ? payload.tags : [];
  const combinedTags = Array.from(
    new Set(
      [...inputTags, ...extractedTags]
        .map((t) => String(t).trim().replace(/^#/, '').toLowerCase())
        .filter(Boolean)
    )
  );
  const inputCategory = String(payload?.category || '').trim();

  const candidate = { title: cleanTitle, url: rawUrl, tags: combinedTags, category: inputCategory };
  const matched = matchRule(candidate, rules);
  const shouldRouteByRule = Boolean(matched && matched.targetFolderPath && (payload?.applyRule !== false || settings.autoSortOnCreate));

  const targetFolderId = shouldRouteByRule
    ? await ensureFolderByPathSerialized(matched.targetFolderPath)
    : await resolveDefaultRootId();

  const finalTags = Array.from(
    new Set([
      ...combinedTags,
      ...(shouldRouteByRule && Array.isArray(matched.assignTags) ? matched.assignTags : []),
    ])
  );
  const finalCategory =
    (shouldRouteByRule && matched.assignCategory ? matched.assignCategory : '') || inputCategory;

  let bookmarkId = payload?.existingId ? String(payload.existingId) : '';
  let updated = false;

  if (bookmarkId) {
    try {
      const nodes = await chrome.bookmarks.get(bookmarkId);
      if (nodes[0] && nodes[0].unmodifiable) {
        return { ok: false, error: 'Bookmark ini dikelola oleh kebijakan organisasi dan tidak dapat diubah.' };
      }
      await chrome.bookmarks.update(bookmarkId, { title: cleanTitle });
      if (shouldRouteByRule && targetFolderId && nodes[0] && nodes[0].parentId !== targetFolderId) {
        await chrome.bookmarks.move(bookmarkId, { parentId: targetFolderId });
      }
      updated = true;
    } catch {
      bookmarkId = '';
    }
  }

  if (!bookmarkId) {
    markPopupManagedUrl(rawUrl);
    try {
      const created = await chrome.bookmarks.create({
        parentId: targetFolderId,
        title: cleanTitle,
        url: rawUrl,
      });
      bookmarkId = created.id;
    } finally {
      setTimeout(() => unmarkPopupManagedUrl(rawUrl), 2500);
    }
  }

  await upsertBookmarkMetadataSerialized(bookmarkId, finalTags, finalCategory);

  return {
    ok: true,
    id: bookmarkId,
    title: cleanTitle,
    updated,
    tags: finalTags,
    category: finalCategory,
    matchedRuleName: shouldRouteByRule && matched ? matched.name : null,
    folderPath: shouldRouteByRule && matched ? matched.targetFolderPath : 'Bookmark Bar',
  };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message !== 'object') return false;
  if (message.type === 'SAVE_ACTIVE_TAB_BOOKMARK') {
    saveBookmarkFromPopup(message.payload)
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: err?.message || 'Gagal menyimpan bookmark.' }));
    return true;
  }
  if (message.type === 'APPLY_SORT_MOVES') {
    applyBatchSortMoves(message.payload)
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: err?.message || 'Gagal menerapkan sortir bookmark.' }));
    return true;
  }
  if (message.type === 'PRUNE_ORPHAN_METADATA') {
    pruneOrphanMetadata()
      .then((pruned) => sendResponse({ ok: true, pruned }))
      .catch((err) => sendResponse({ ok: false, error: err?.message || 'Gagal membersihkan metadata.' }));
    return true;
  }
  return false;
});

// Otomatis mengekstrak #tag dari judul (Ctrl+D) & menyortir jika mode otomatis aktif
chrome.bookmarks.onCreated.addListener(async (id, bookmark) => {
  try {
    if (isBulkImporting) return;
    if (!bookmark || !bookmark.url || bookmark.unmodifiable) return;
    if (!/^https?:\\/\\//i.test(bookmark.url)) return;
    if ((popupManagedUrls.get(bookmark.url) || 0) > 0) return;

    await ensureDefaultStorageInitialized();
    const { rules, settings, metadata } = await getConfig();
    const existingMeta = metadata[id] || { tags: [], category: '' };
    const { cleanTitle, extractedTags } = extractHashtagsFromTitle(bookmark.title || '');

    let mergedTags = Array.from(new Set([...(existingMeta.tags || []), ...extractedTags]));
    let finalCategory = existingMeta.category || '';
    let metaChanged = false;

    if (extractedTags.length > 0) {
      metaChanged = true;
      if (cleanTitle && cleanTitle !== bookmark.title) {
        try {
          await chrome.bookmarks.update(id, { title: cleanTitle });
        } catch {
          // Abaikan jika judul tidak dapat diperbarui
        }
      }
    }

    if (settings.autoSortOnCreate) {
      const matched = matchRule(
        { ...bookmark, title: cleanTitle || bookmark.title, tags: mergedTags, category: finalCategory },
        rules
      );
      if (matched && matched.targetFolderPath) {
        const targetFolderId = await ensureFolderByPathSerialized(matched.targetFolderPath);
        if (targetFolderId && bookmark.parentId !== targetFolderId) {
          await chrome.bookmarks.move(id, { parentId: targetFolderId });
        }
        const assignTags = Array.isArray(matched.assignTags) ? matched.assignTags : [];
        if (assignTags.length > 0) {
          mergedTags = Array.from(new Set([...mergedTags, ...assignTags]));
          metaChanged = true;
        }
        if (matched.assignCategory) {
          finalCategory = matched.assignCategory;
          metaChanged = true;
        }
      }
    }

    if (metaChanged) {
      await upsertBookmarkMetadataSerialized(id, mergedTags, finalCategory);
    }
  } catch (err) {
    console.warn('[Bookmark Rules] Gagal memproses bookmark baru secara aman:', err);
  }
});

// Bersihkan metadata yatim secara otomatis saat bookmark atau seluruh folder dihapus pengguna
chrome.bookmarks.onRemoved.addListener(async (id, removeInfo) => {
  try {
    const removedIds = collectRemovedNodeIds(id, removeInfo?.node);
    if (removedIds.size === 0) return;

    await enqueueStorageWrite(async () => {
      const data = await chrome.storage.local.get(['bookmark_rules_metadata']);
      const currentMeta =
        data.bookmark_rules_metadata && typeof data.bookmark_rules_metadata === 'object'
          ? data.bookmark_rules_metadata
          : null;
      if (!currentMeta) return;

      let changed = false;
      const nextMeta = { ...currentMeta };
      for (const removedId of removedIds) {
        if (Object.prototype.hasOwnProperty.call(nextMeta, removedId)) {
          delete nextMeta[removedId];
          changed = true;
        }
      }
      if (changed) {
        await chrome.storage.local.set({ bookmark_rules_metadata: nextMeta });
      }
    });
  } catch (err) {
    console.warn('[Bookmark Rules] Gagal membersihkan metadata bookmark terhapus:', err);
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

      <!-- Form Simpan Tab Aktif dengan Tag & Kategori -->
      <section id="saveTabSection" class="panel save-card">
        <div class="save-header">
          <h2 id="saveCardTitle">Simpan Tab Ini</h2>
          <span id="savedStateBadge" class="state-note">Tab Aktif</span>
        </div>

        <p id="unsupportedTabMsg" class="muted" hidden>
          Halaman internal browser tidak dapat disimpan ke bookmark.
        </p>

        <form id="saveTabForm" class="save-form">
          <div class="field">
            <label for="tabTitleInput">Judul (mendukung #tag di akhir judul)</label>
            <input id="tabTitleInput" type="text" placeholder="Judul halaman..." required />
          </div>

          <p id="tabUrlDisplay" class="url-preview"></p>

          <div class="field">
            <label for="tabTagsInput">Tag (pisah koma atau klik cepat)</label>
            <input id="tabTagsInput" type="text" placeholder="riset, keamanan, baca-nanti" />
            <div id="quickTagList" class="tag-grid" aria-label="Pilih tag cepat"></div>
          </div>

          <div class="field">
            <label for="tabCategorySelect">Kategori (opsional)</label>
            <select id="tabCategorySelect">
              <option value="">Tanpa kategori</option>
            </select>
          </div>

          <div id="liveRulePreview" class="rule-preview">
            Memeriksa aturan sortir yang cocok...
          </div>

          <button type="submit" id="saveTabBtn" class="btn-primary btn-full">
            Simpan Bookmark
          </button>
          <p class="shortcut-hint">Pintasan: Alt+Shift+D · atau ketik #tag saat Ctrl+D</p>
        </form>
      </section>

      <section class="controls">
        <label class="toggle-row">
          <input type="checkbox" id="autoSortToggle" />
          <span>Sortir otomatis saat tambah via Ctrl+D</span>
        </label>
        <div class="actions">
          <button type="button" id="previewBtn" class="btn-secondary">Pratinjau &amp; Sortir</button>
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
  return `body { margin: 0; font-family: system-ui, -apple-system, sans-serif; width: 380px; color: #0f172a; background: #f8fafc; }
* { box-sizing: border-box; }
.shell { padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; }
.topbar { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px; }
.topbar h1 { margin: 0; font-size: 16px; font-weight: 700; }
.privacy-note { font-size: 11px; color: #475569; }
.summary-bar { display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: #475569; }
.btn-link { background: none; border: none; padding: 0; color: #2563eb; font-size: 12px; font-weight: 600; cursor: pointer; }
.btn-link:hover { text-decoration: underline; }
.panel { background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; }
.panel h2 { margin: 0; font-size: 13px; font-weight: 700; color: #0f172a; }
.save-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.state-note { font-size: 11px; font-weight: 600; color: #2563eb; }
.state-note.saved { color: #047857; }
.save-form { display: flex; flex-direction: column; gap: 8px; }
.field { display: flex; flex-direction: column; gap: 4px; }
.field label { font-size: 11px; font-weight: 600; color: #475569; }
.field input, .field select { width: 100%; padding: 6px 8px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 12px; color: #0f172a; background: #fff; }
.field input:focus, .field select:focus { outline: 2px solid #2563eb; outline-offset: -1px; }
.url-preview { margin: 0; font-family: ui-monospace, SFMono-Regular, monospace; font-size: 11px; color: #64748b; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tag-grid { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 2px; }
.tag-btn { padding: 3px 7px; font-size: 11px; font-family: ui-monospace, SFMono-Regular, monospace; border: 1px solid #cbd5e1; border-radius: 4px; background: #f8fafc; color: #334155; cursor: pointer; font-weight: 500; }
.tag-btn.active { background: #eff6ff; border-color: #2563eb; color: #1d4ed8; font-weight: 600; }
.rule-preview { padding: 7px 9px; border-radius: 6px; background: #f8fafc; border: 1px solid #e2e8f0; font-size: 11px; color: #334155; line-height: 1.4; }
.rule-preview.matched { background: #ecfdf5; border-color: #a7f3d0; color: #065f46; }
.shortcut-hint { margin: 0; font-size: 10.5px; color: #64748b; text-align: center; }
.muted { margin: 4px 0 0; font-size: 12px; color: #64748b; }
.toggle-row { display: flex; align-items: center; gap: 8px; font-size: 12.5px; cursor: pointer; }
.actions { display: flex; gap: 8px; margin-top: 8px; }
button { padding: 8px 12px; border-radius: 6px; font-size: 12.5px; font-weight: 600; cursor: pointer; border: 1px solid transparent; }
.actions button { flex: 1; }
.btn-full { width: 100%; }
.btn-primary { background: #2563eb; color: #fff; }
.btn-primary:hover { background: #1d4ed8; }
.btn-secondary { background: #fff; color: #0f172a; border-color: #cbd5e1; }
.btn-secondary:hover { background: #f1f5f9; }
.btn-outline-full { width: 100%; margin-top: 8px; background: #ffffff; color: #1e293b; border-color: #cbd5e1; font-size: 12px; }
.btn-outline-full:hover { background: #f1f5f9; }
.list { display: flex; flex-direction: column; gap: 6px; font-size: 12px; max-height: 150px; overflow-y: auto; margin-top: 8px; }
.preview-item { display: flex; align-items: flex-start; gap: 6px; cursor: pointer; }
.status { margin: 0; font-size: 12px; color: #0f172a; font-weight: 500; }
`;
}

function createPopupJs(): string {
  return `import { DEFAULT_EXTENSION_CONFIG } from './default-rules.js';
import {
  extractHashtagsFromTitle,
  findDuplicateGroups,
  isAlreadyInTargetFolder,
  matchRule,
} from './rules-engine.js';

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

// Active-tab save elements
const saveCardTitle = document.getElementById('saveCardTitle');
const savedStateBadge = document.getElementById('savedStateBadge');
const unsupportedTabMsg = document.getElementById('unsupportedTabMsg');
const saveTabForm = document.getElementById('saveTabForm');
const tabTitleInput = document.getElementById('tabTitleInput');
const tabUrlDisplay = document.getElementById('tabUrlDisplay');
const tabTagsInput = document.getElementById('tabTagsInput');
const quickTagList = document.getElementById('quickTagList');
const tabCategorySelect = document.getElementById('tabCategorySelect');
const liveRulePreview = document.getElementById('liveRulePreview');
const saveTabBtn = document.getElementById('saveTabBtn');

let pendingMoves = [];
let loadedRules = [];
let knownTags = [];
let activeTabUrl = '';
let existingBookmarkId = null;

function openOptionsTab() {
  chrome.runtime.openOptionsPage();
}

openOptionsBtn.addEventListener('click', openOptionsTab);
openManagerFullBtn.addEventListener('click', openOptionsTab);

function parseTagsInput() {
  return Array.from(
    new Set(
      String(tabTagsInput.value || '')
        .split(',')
        .map((t) => t.trim().replace(/^#/, '').toLowerCase())
        .filter(Boolean)
    )
  );
}

function renderQuickTags() {
  quickTagList.replaceChildren();
  const activeSet = new Set(parseTagsInput());
  for (const tag of knownTags.slice(0, 8)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = activeSet.has(tag) ? 'tag-btn active' : 'tag-btn';
    btn.textContent = '#' + tag;
    btn.addEventListener('click', () => {
      const current = new Set(parseTagsInput());
      if (current.has(tag)) current.delete(tag);
      else current.add(tag);
      tabTagsInput.value = Array.from(current).join(', ');
      renderQuickTags();
      updateLiveRulePreview();
    });
    quickTagList.appendChild(btn);
  }
}

function updateLiveRulePreview() {
  if (!activeTabUrl) return;
  const { cleanTitle, extractedTags } = extractHashtagsFromTitle(tabTitleInput.value);
  const allTags = Array.from(new Set([...parseTagsInput(), ...extractedTags]));
  const matched = matchRule(
    {
      title: cleanTitle || tabTitleInput.value,
      url: activeTabUrl,
      tags: allTags,
      category: tabCategorySelect.value,
    },
    loadedRules
  );

  if (matched && matched.targetFolderPath) {
    liveRulePreview.className = 'rule-preview matched';
    liveRulePreview.textContent =
      'Cocok aturan "' + matched.name + '" → Folder: ' + matched.targetFolderPath;
  } else {
    liveRulePreview.className = 'rule-preview';
    liveRulePreview.textContent =
      'Belum ada aturan cocok → akan disimpan di Bookmark Bar (Anda bisa menambahkan tag di atas).';
  }
}

async function initActiveTabForm(categories, metadata) {
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs && tabs[0];
    if (!tab || !tab.url || !/^https?:\\/\\//i.test(tab.url)) {
      saveTabForm.hidden = true;
      unsupportedTabMsg.hidden = false;
      savedStateBadge.textContent = 'Halaman Internal';
      return;
    }

    activeTabUrl = tab.url;
    tabUrlDisplay.textContent = tab.url;
    tabUrlDisplay.title = tab.url;
    tabTitleInput.value = tab.title || tab.url;

    // Populate categories safely
    tabCategorySelect.replaceChildren();
    const emptyOpt = document.createElement('option');
    emptyOpt.value = '';
    emptyOpt.textContent = 'Tanpa kategori';
    tabCategorySelect.appendChild(emptyOpt);
    for (const cat of categories) {
      const opt = document.createElement('option');
      opt.value = cat;
      opt.textContent = cat;
      tabCategorySelect.appendChild(opt);
    }

    // Detect whether this URL is already bookmarked
    const matches = await chrome.bookmarks.search({ url: activeTabUrl });
    if (matches && matches.length > 0) {
      const existing = matches[0];
      existingBookmarkId = existing.id;
      tabTitleInput.value = existing.title || tabTitleInput.value;
      const meta = metadata[existing.id] || { tags: [], category: '' };
      if (Array.isArray(meta.tags) && meta.tags.length > 0) {
        tabTagsInput.value = meta.tags.join(', ');
      }
      if (meta.category) {
        tabCategorySelect.value = meta.category;
      }
      saveCardTitle.textContent = 'Edit Bookmark Tab Ini';
      savedStateBadge.textContent = 'Sudah Tersimpan';
      savedStateBadge.className = 'state-note saved';
      saveTabBtn.textContent = 'Perbarui Tag & Sortir';
    }

    renderQuickTags();
    updateLiveRulePreview();
  } catch {
    saveTabForm.hidden = true;
    unsupportedTabMsg.hidden = false;
    unsupportedTabMsg.textContent = 'Tidak dapat membaca tab aktif.';
  }
}

tabTitleInput.addEventListener('input', updateLiveRulePreview);
tabTagsInput.addEventListener('input', () => {
  renderQuickTags();
  updateLiveRulePreview();
});
tabCategorySelect.addEventListener('change', updateLiveRulePreview);

saveTabForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!activeTabUrl) return;
  saveTabBtn.disabled = true;
  try {
    const response = await chrome.runtime.sendMessage({
      type: 'SAVE_ACTIVE_TAB_BOOKMARK',
      payload: {
        existingId: existingBookmarkId,
        title: tabTitleInput.value.trim() || activeTabUrl,
        url: activeTabUrl,
        tags: parseTagsInput(),
        category: tabCategorySelect.value,
        applyRule: true,
      },
    });

    if (!response || !response.ok) {
      statusMsg.textContent = response?.error || 'Gagal menyimpan bookmark.';
      return;
    }

    existingBookmarkId = response.id;
    tabTitleInput.value = response.title;
    tabTagsInput.value = (response.tags || []).join(', ');
    knownTags = Array.from(new Set([...knownTags, ...(response.tags || [])]));
    saveCardTitle.textContent = 'Edit Bookmark Tab Ini';
    savedStateBadge.textContent = 'Sudah Tersimpan';
    savedStateBadge.className = 'state-note saved';
    saveTabBtn.textContent = 'Perbarui Tag & Sortir';
    renderQuickTags();
    updateLiveRulePreview();

    statusMsg.textContent = response.matchedRuleName
      ? (response.updated ? 'Diperbarui' : 'Tersimpan') +
        ' di "' + response.folderPath + '" (Aturan: ' + response.matchedRuleName + ').'
      : (response.updated ? 'Tag & bookmark diperbarui' : 'Bookmark disimpan') +
        ' di "' + response.folderPath + '".';
  } catch {
    statusMsg.textContent = 'Gagal berkomunikasi dengan service worker lokal.';
  } finally {
    saveTabBtn.disabled = false;
  }
});

async function init() {
  try {
    const stored = await chrome.storage.local.get([
      'bookmark_rules_settings',
      'bookmark_rules_list',
      'bookmark_rules_categories',
      'bookmark_rules_tags',
      'bookmark_rules_metadata',
    ]);
    let rules = stored.bookmark_rules_list;
    let settings = stored.bookmark_rules_settings || { autoSortOnCreate: false };
    let categories = Array.isArray(stored.bookmark_rules_categories) ? stored.bookmark_rules_categories : [];
    let tags = Array.isArray(stored.bookmark_rules_tags) ? stored.bookmark_rules_tags : [];
    const metadata = stored.bookmark_rules_metadata || {};

    if (!Array.isArray(rules)) {
      const defaults = DEFAULT_EXTENSION_CONFIG || {};
      rules = Array.isArray(defaults.rules) ? defaults.rules : [];
      settings = defaults.settings || { autoSortOnCreate: false };
      categories = Array.isArray(defaults.categories) ? defaults.categories : [];
      tags = Array.isArray(defaults.tags) ? defaults.tags : [];
      await chrome.storage.local.set({
        bookmark_rules_list: rules,
        bookmark_rules_settings: settings,
        bookmark_rules_aliases: Array.isArray(defaults.domainAliases) ? defaults.domainAliases : [],
        bookmark_rules_categories: categories,
        bookmark_rules_tags: tags,
      });
    }

    loadedRules = rules;
    knownTags = tags;
    autoToggle.checked = Boolean(settings.autoSortOnCreate);
    const activeCount = rules.filter((r) => r.enabled).length;
    ruleCountSummary.textContent = activeCount + ' aturan aktif (' + rules.length + ' total)';

    await initActiveTabForm(categories, metadata);
  } catch {
    statusMsg.textContent = 'Gagal memuat konfigurasi lokal.';
  }
}

let isActionBusy = false;

autoToggle.addEventListener('change', async () => {
  autoToggle.disabled = true;
  try {
    const stored = await chrome.storage.local.get(['bookmark_rules_settings']);
    const next = { ...(stored.bookmark_rules_settings || {}), autoSortOnCreate: autoToggle.checked };
    await chrome.storage.local.set({ bookmark_rules_settings: next });
    statusMsg.textContent = autoToggle.checked
      ? 'Mode sortir otomatis aktif saat bookmark baru ditambahkan.'
      : 'Mode manual aktif. Sortir hanya berjalan setelah Anda konfirmasi.';
  } catch {
    autoToggle.checked = !autoToggle.checked;
    statusMsg.textContent = 'Gagal menyimpan pengaturan sortir otomatis.';
  } finally {
    autoToggle.disabled = false;
  }
});

async function flattenBookmarks(metadata = {}) {
  const tree = await chrome.bookmarks.getTree();
  const out = [];
  const walk = (nodes, folderPath) => {
    for (const n of nodes) {
      if (n.url) {
        if (n.unmodifiable) continue;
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

function updatePopupApplyButtonState() {
  const selectedCount = pendingMoves.filter((m) => m.selected).length;
  confirmApplyBtn.disabled = isActionBusy || selectedCount === 0;
}

previewBtn.addEventListener('click', async () => {
  if (isActionBusy) return;
  isActionBusy = true;
  previewBtn.disabled = true;
  try {
    const stored = await chrome.storage.local.get(['bookmark_rules_list', 'bookmark_rules_metadata']);
    const rules = Array.isArray(stored.bookmark_rules_list) ? stored.bookmark_rules_list : [];
    const metadata = stored.bookmark_rules_metadata && typeof stored.bookmark_rules_metadata === 'object'
      ? stored.bookmark_rules_metadata
      : {};
    const all = await flattenBookmarks(metadata);
    pendingMoves = [];
    previewList.replaceChildren();

    for (const bm of all) {
      const matched = matchRule(bm, rules);
      if (!matched || !matched.targetFolderPath) continue;
      const normTarget = matched.targetFolderPath.split('/').map((s) => s.trim()).filter(Boolean).join(' / ');
      if (!normTarget || isAlreadyInTargetFolder(bm.folderPath, normTarget)) continue;

      const item = { bm, rule: matched, targetPath: normTarget, selected: true };
      pendingMoves.push(item);

      const label = document.createElement('label');
      label.className = 'preview-item';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = true;
      cb.addEventListener('change', () => {
        item.selected = cb.checked;
        updatePopupApplyButtonState();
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
  } catch {
    statusMsg.textContent = 'Gagal memindai bookmark untuk pratinjau sortir.';
  } finally {
    isActionBusy = false;
    previewBtn.disabled = false;
    updatePopupApplyButtonState();
  }
});

cancelPreviewBtn.addEventListener('click', () => {
  if (isActionBusy) return;
  previewSection.hidden = true;
  pendingMoves = [];
});

confirmApplyBtn.addEventListener('click', async () => {
  if (isActionBusy) return;
  const selectedMoves = pendingMoves
    .filter((item) => item.selected)
    .map((item) => ({
      bookmarkId: item.bm.id,
      targetFolderPath: item.targetPath,
      assignTags: Array.isArray(item.rule.assignTags) ? item.rule.assignTags : [],
      assignCategory: item.rule.assignCategory || '',
    }));
  if (selectedMoves.length === 0) return;

  isActionBusy = true;
  confirmApplyBtn.disabled = true;
  cancelPreviewBtn.disabled = true;
  try {
    const res = await chrome.runtime.sendMessage({
      type: 'APPLY_SORT_MOVES',
      payload: { moves: selectedMoves },
    });
    if (!res || !res.ok) {
      statusMsg.textContent = res?.error || 'Gagal menerapkan sortir bookmark.';
      return;
    }
    previewSection.hidden = true;
    pendingMoves = [];
    statusMsg.textContent =
      res.failed > 0
        ? res.moved + ' bookmark dipindahkan (' + res.failed + ' dilewati karena terkunci/dihapus).'
        : res.moved + ' bookmark berhasil dipindahkan.';
  } catch {
    statusMsg.textContent = 'Gagal berkomunikasi dengan service worker saat menyortir.';
  } finally {
    isActionBusy = false;
    cancelPreviewBtn.disabled = false;
    updatePopupApplyButtonState();
  }
});

scanDupBtn.addEventListener('click', async () => {
  if (isActionBusy) return;
  isActionBusy = true;
  scanDupBtn.disabled = true;
  try {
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
  } catch {
    statusMsg.textContent = 'Gagal memindai bookmark duplikat.';
  } finally {
    isActionBusy = false;
    scanDupBtn.disabled = false;
  }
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
import {
  analyzeNaturalFolders,
  buildPageTokens,
  extractHashtagsFromTitle,
  findDuplicateGroups,
  globMatch,
  isAlreadyInTargetFolder,
  matchAllRules,
  matchRule,
  paginateList,
  parseUrl,
  sanitizeImportedPayload,
  validateRuleset,
} from '../rules-engine.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0;

function runCheck(name, fn) {
  fn();
  passed++;
  console.log('OK:', name);
}

runCheck('manifest.json valid Manifest V3 dengan ikon PNG lengkap, options_ui, pintasan keyboard & izin minimal', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ['bookmarks', 'storage', 'activeTab']);
  assert.equal(manifest.options_ui?.page, 'options.html');
  assert.ok(manifest.commands?._execute_action?.suggested_key?.default);
  assert.equal(manifest.host_permissions, undefined);
  assert.ok(manifest.content_security_policy.extension_pages.includes("connect-src 'none'"));
  for (const size of ['16', '32', '48', '128']) {
    const iconRel = manifest.icons?.[size];
    assert.ok(iconRel, 'Ikon ukuran ' + size + ' wajib terdaftar di manifest.icons');
    const bytes = fs.readFileSync(path.join(root, iconRel));
    assert.deepEqual(Array.from(bytes.subarray(0, 8)), [137, 80, 78, 71, 13, 10, 26, 10]);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    assert.equal(view.getUint32(16, false), Number(size));
    assert.equal(view.getUint32(20, false), Number(size));
  }
});

runCheck('background.js dilengkapi onInstalled, onStartup GC, onImportBegan/Ended pause, APPLY_SORT_MOVES & mutex antrean', () => {
  const bg = fs.readFileSync(path.join(root, 'background.js'), 'utf8');
  assert.ok(bg.includes('chrome.runtime.onInstalled.addListener'), 'onInstalled wajib ada');
  assert.ok(bg.includes('chrome.runtime.onStartup'), 'onStartup orphan GC wajib ada');
  assert.ok(bg.includes('chrome.bookmarks.onImportBegan'), 'onImportBegan pause wajib ada');
  assert.ok(bg.includes('chrome.bookmarks.onRemoved.addListener'), 'onRemoved cleanup wajib ada');
  assert.ok(bg.includes('APPLY_SORT_MOVES'), 'Handler batch APPLY_SORT_MOVES wajib ada');
  assert.ok(bg.includes('storageQueue'), 'Antrean storageQueue mutex wajib ada');
  assert.ok(bg.includes('folderQueue'), 'Antrean folderQueue mutex wajib ada');
});

runCheck('popup.html dan options.html mematuhi CSP Manifest V3 (tanpa inline script / onclick)', () => {
  for (const page of ['popup.html', 'options.html']) {
    const html = fs.readFileSync(path.join(root, page), 'utf8');
    assert.ok(!/<script(?![^>]*\\bsrc=)/i.test(html), 'Inline <script> dilarang di ' + page);
    assert.ok(!/\\son\\w+=/i.test(html), 'Inline event handler dilarang di ' + page);
  }
  const popupHtml = fs.readFileSync(path.join(root, 'popup.html'), 'utf8');
  assert.ok(popupHtml.includes('id="saveTabForm"'), 'Form simpan tab aktif wajib tersedia di popup.html');
});

runCheck('rules-engine.js mengekstrak #tag dari judul tanpa merusak nomor isu seperti PR #482', () => {
  const res1 = extractHashtagsFromTitle('Artikel Privasi Browser #riset #keamanan');
  assert.equal(res1.cleanTitle, 'Artikel Privasi Browser');
  assert.deepEqual(res1.extractedTags, ['riset', 'keamanan']);

  const res2 = extractHashtagsFromTitle('PR #482: Optimasi Manifest V3 #review-kode');
  assert.equal(res2.cleanTitle, 'PR #482: Optimasi Manifest V3');
  assert.deepEqual(res2.extractedTags, ['review-kode']);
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

runCheck('rules-engine.js memvalidasi pola aturan dan mendeteksi konflik shadowing/duplikat', () => {
  const broad = { id: 'a', name: 'Semua GitHub', enabled: true, priority: 1, domainPattern: 'github.com', targetFolderPath: 'Dev' };
  const spec = { id: 'b', name: 'GitHub PR', enabled: true, priority: 2, domainPattern: 'github.com', pathPattern: '/pull', targetFolderPath: 'Dev / PR' };
  const bad = { id: 'c', name: 'Domain Salah', enabled: true, priority: 3, domainPattern: 'https://github.com/org', targetFolderPath: 'Dev' };
  const rep = validateRuleset([broad, spec, bad]);
  assert.ok(rep.issues.some((i) => i.code === 'shadowed_rule' && i.ruleId === 'b'));
  assert.ok(rep.issues.some((i) => i.code === 'invalid_domain_pattern' && i.ruleId === 'c'));
  const fixed = validateRuleset([{ ...spec, priority: 1 }, { ...broad, priority: 2 }]);
  assert.equal(fixed.conflictCount, 0);
  assert.equal(matchAllRules({ title: 'PR', url: 'https://github.com/a/b/pull/1' }, [broad, spec]).length, 2);
});

runCheck('rules-engine.js menganalisis folder alami secara ketat, menolak folder acak/multi-penyewa & menjaga presisi lintas folder', () => {
  const folders = [
    { id: '1', name: 'Bookmarks Bar', path: 'Bookmarks Bar' },
    { id: 'f-vid', name: 'Belajar Video', path: 'Bookmarks Bar / Belajar Video' },
    { id: 'f-sub', name: 'Internal', path: 'Bookmarks Bar / Kerja / Internal' },
    { id: 'f-mix', name: 'Acak', path: 'Bookmarks Bar / Acak' },
    { id: 'f-mt', name: 'Pages', path: 'Bookmarks Bar / Pages' },
  ];
  const bookmarks = [
    { id: 'b1', parentId: '1', title: 'Root item 1', url: 'https://news.ycombinator.com/a' },
    { id: 'b2', parentId: '1', title: 'Root item 2', url: 'https://news.ycombinator.com/b' },
    { id: 'b3', parentId: 'f-vid', title: 'Video 1', url: 'https://youtube.com/watch?v=1' },
    { id: 'b4', parentId: 'f-vid', title: 'Video 2', url: 'https://youtube.com/watch?v=2' },
    { id: 'b5', parentId: 'f-sub', title: 'API', url: 'https://api.koding.id/v2/users' },
    { id: 'b6', parentId: 'f-sub', title: 'Status', url: 'https://status.koding.id/uptime' },
    { id: 'b7', parentId: 'f-mix', title: 'A', url: 'https://vercel.com/a' },
    { id: 'b8', parentId: 'f-mix', title: 'B', url: 'https://kompas.com/b' },
    { id: 'b9', parentId: 'f-mix', title: 'C', url: 'https://supabase.com/c' },
    { id: 'b10', parentId: 'f-mt', title: 'Blog A', url: 'https://alice.github.io/post-1' },
    { id: 'b11', parentId: 'f-mt', title: 'Blog B', url: 'https://bob.github.io/post-2' },
  ];
  const res = analyzeNaturalFolders({ folders, bookmarks, existingRules: [] });
  assert.equal(res.proposals.length, 2);
  assert.equal(res.skippedLowSignalFolders, 2);
  const vid = res.proposals.find((p) => p.folderId === 'f-vid');
  assert.equal(vid?.targetFolderPath, 'Belajar Video');
  assert.equal(vid?.domainPattern, 'youtube.com');
  assert.equal(vid?.pathPattern, '/watch');
  assert.equal(vid?.precision, 100);
  const sub = res.proposals.find((p) => p.folderId === 'f-sub');
  assert.equal(sub?.targetFolderPath, 'Kerja / Internal');
  assert.equal(sub?.domainPattern, '*.koding.id');
  assert.equal(sub?.precision, 100);
});

runCheck('rules-engine.js mendukung paginasi aman untuk temuan duplikat & options.html memuat panel analisis + paginasi', () => {
  const list = Array.from({ length: 23 }, (_, i) => 'dup-' + (i + 1));
  const p2 = paginateList(list, 2, 10);
  assert.equal(p2.startIndex, 11);
  assert.equal(p2.endIndex, 20);
  assert.equal(p2.totalPages, 3);
  const clamped = paginateList(list, 99, 10);
  assert.equal(clamped.currentPage, 3);
  assert.equal(clamped.items.length, 3);
  assert.deepEqual(buildPageTokens(6, 12), [1, 'ellipsis', 5, 6, 7, 'ellipsis', 12]);

  const optionsHtml = fs.readFileSync(path.join(root, 'options.html'), 'utf8');
  const optionsJs = fs.readFileSync(path.join(root, 'options.js'), 'utf8');
  assert.ok(optionsHtml.includes('id="panel-analyzer"'), 'Panel Analisis Folder Alami wajib ada di options.html');
  assert.ok(optionsHtml.includes('id="rulesPagination"'), 'Kontrol paginasi aturan wajib ada di options.html');
  assert.ok(optionsHtml.includes('id="analyzerPagination"'), 'Kontrol paginasi analisis folder wajib ada di options.html');
  assert.ok(optionsHtml.includes('id="bookmarksPagination"'), 'Kontrol paginasi bookmark wajib ada di options.html');
  assert.ok(optionsHtml.includes('id="bookmarksPageSizeSelect"'), 'Pemilih jumlah per halaman bookmark wajib ada di options.html');
  assert.ok(optionsHtml.includes('id="duplicatesPagination"'), 'Kontrol paginasi duplikat wajib ada di options.html');
  assert.ok(optionsHtml.includes('id="dupPageSizeSelect"'), 'Pemilih jumlah per halaman duplikat wajib ada di options.html');
  assert.ok(optionsHtml.includes('id="modalMovePagination"'), 'Kontrol paginasi modal pratinjau sortir wajib ada di options.html');
  assert.ok(!optionsJs.includes('.slice(0, 150)'), 'Daftar bookmark tidak boleh terpotong statis 150 item lagi');
  assert.ok(optionsJs.includes('chrome.storage?.onChanged'), 'options.js wajib sinkron otomatis lewat chrome.storage.onChanged');
  assert.ok(optionsJs.includes('APPLY_SORT_MOVES'), 'options.js wajib memproses sortir massal lewat service worker');
});

runCheck('Stabilitas mesin: globMatch kebal ReDoS, komparasi folder persis & sanitasi impor ketat', () => {
  // 1. ReDoS immunity test (pola wildcard berulang pada string panjang selesai < 50ms)
  const t0 = Date.now();
  const matched = globMatch('*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*b', '/' + 'a'.repeat(4000));
  assert.equal(matched, false);
  assert.ok(Date.now() - t0 < 100, 'globMatch harus tahan ReDoS dan selesai sangat cepat');

  // 2. Folder comparison tidak terkecoh oleh akhiran nama folder (WebDev vs Dev)
  assert.equal(isAlreadyInTargetFolder('Bookmarks Bar / Dev', 'Dev'), true);
  assert.equal(isAlreadyInTargetFolder('Bookmarks Bar / WebDev', 'Dev'), false);
  assert.equal(isAlreadyInTargetFolder('Bookmarks Bar / Kerja / Dev', 'Dev'), false);

  // 3. Sanitasi impor membuang entri rusak dan menolak prototype pollution
  const dirtyJson = JSON.stringify({
    schemaVersion: 1,
    app: 'bookmark-rules-extension',
    rules: [
      { id: 'ok-1', name: 'Valid', domainPattern: 'github.com', targetFolderPath: 'Dev' },
      null,
      { id: 'bad-1', name: '', targetFolderPath: 'Dev' },
    ],
  });
  const clean = sanitizeImportedPayload(dirtyJson);
  assert.equal(clean.ok, true);
  assert.equal(clean.payload.rules.length, 1);
  assert.equal(clean.payload.droppedRules, 2);

  const protoAttack = '{"schemaVersion":1,"app":"bookmark-rules-extension","rules":[],"__proto__":{"polluted":true}}';
  assert.equal(sanitizeImportedPayload(protoAttack).ok, false);
});

console.log('\\nSemua ' + passed + ' pengujian mandiri ekstensi Chrome/Brave LULUS.');
`;
}

function createReadmeMd(): string {
  return `# Bookmark Rules — Ekstensi Pengelola Bookmark Otomatis (Chrome & Brave)

Ekstensi Manifest V3 yang berjalan 100% lokal tanpa pelacakan dan tanpa koneksi jaringan eksternal.

## Cara Memasang di Google Chrome / Brave Browser
1. Ekstrak file ZIP ini — seluruh berkas akan tersusun rapi di dalam satu folder \`bookmark-rules-extension/\`.
2. Buka \`chrome://extensions\` (di Chrome) atau \`brave://extensions\` (di Brave).
3. Aktifkan **Developer mode** di pojok kanan atas.
4. Klik **Load unpacked** lalu pilih folder \`bookmark-rules-extension/\` hasil ekstrak.
5. Sematkan ikon **Bookmark Rules** di toolbar browser.

## Dua Cara Menambah Tag Saat Mem-bookmark
1. **Lewat Popup Ekstensi (Pintasan \`Alt+Shift+D\`)**: Klik ikon **Bookmark Rules** di toolbar (atau tekan \`Alt+Shift+D\`), pilih tag cepat atau ketik tag/kategori, lihat pratinjau folder tujuan secara langsung, lalu klik **Simpan Bookmark**. Jika halaman sudah pernah disimpan, popup otomatis masuk mode edit tag tanpa membuat duplikat.
2. **Lewat Bintang Bawaan Browser (\`Ctrl+D\`)**: Tambahkan \`#tag\` di akhir judul bookmark (contoh: \`Panduan Privasi #keamanan #riset\`). Ekstensi otomatis memisahkan tag ke penyimpanan lokal, merapikan judul bookmark, dan menyortirnya ke folder yang cocok.

## Cara Mengatur Aturan, Tag, Duplikat, dan Impor/Ekspor di Ekstensi
- Klik ikon **Bookmark Rules** di toolbar browser, lalu klik **Kelola Aturan →** atau tombol **Buka Pengaturan Aturan, Tag & Impor/Ekspor** (bisa juga lewat klik kanan ikon ekstensi → **Options / Opsi**).
- Halaman pengaturan penuh (\`options.html\`) akan terbuka di tab baru dengan fitur lengkap: tambah/ubah/prioritaskan aturan sortir, **Analisis Folder Alami** untuk menemukan aturan tak tertulis dari struktur bookmark Anda, beri tag & kategori lokal, pindai & hapus duplikat lintas domain dengan paginasi, serta ekspor/impor aturan JSON.

## Menjalankan Pengujian Mandiri Sebelum Dipasang
Pastikan Node.js 18+ terpasang, lalu jalankan di dalam folder hasil ekstrak:
\`\`\`bash
node tests/extension-self-test.mjs
\`\`\`

## Keamanan & Privasi
- Izin minimal: hanya \`bookmarks\`, \`storage\`, dan \`activeTab\` (hanya membaca URL tab aktif tepat saat Anda membuka popup).
- Content Security Policy: \`connect-src 'none'\` (memblokir seluruh panggilan jaringan eksternal).
- Tidak mengumpulkan, mencatat, atau mengirim data pengguna ke pihak mana pun.
`;
}

export function buildExtensionPackageFiles(
  config: {
    rules: SortRule[];
    categories: string[];
    tags: string[];
    domainAliases: DomainAlias[];
    settings: ExtensionSettings;
  } = MINIMAL_EXTENSION_DEFAULTS,
): ZipFileEntry[] {
  const defaultPayload = {
    schemaVersion: 1,
    app: 'bookmark-rules-extension',
    exportedAt: new Date().toISOString(),
    ...config,
  };
  const defaultRulesJson = JSON.stringify(defaultPayload, null, 2);
  const defaultRulesJs = `// Konfigurasi awal lokal (tanpa fetch agar 100% patuh CSP connect-src 'none')\nexport const DEFAULT_EXTENSION_CONFIG = ${defaultRulesJson};\n`;

  const iconEntries: ZipFileEntry[] = getExtensionIconEntries().map((icon) => ({
    name: icon.name,
    content: icon.bytes,
  }));

  return [
    { name: 'manifest.json', content: JSON.stringify(CHROME_BRAVE_MANIFEST, null, 2) },
    { name: 'background.js', content: createBackgroundJs() },
    { name: 'rules-engine.js', content: createRulesEngineJs() },
    { name: 'default-rules.js', content: defaultRulesJs },
    { name: 'popup.html', content: createPopupHtml() },
    { name: 'popup.css', content: createPopupCss() },
    { name: 'popup.js', content: createPopupJs() },
    { name: 'options.html', content: createOptionsHtml() },
    { name: 'options.css', content: createOptionsCss() },
    { name: 'options.js', content: createOptionsJs() },
    { name: 'default-rules.json', content: defaultRulesJson },
    ...iconEntries,
    { name: 'tests/extension-self-test.mjs', content: createSelfTestScriptMjs() },
    { name: 'README.md', content: createReadmeMd() },
  ];
}
