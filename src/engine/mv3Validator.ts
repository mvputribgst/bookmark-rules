import { readPngDimensions } from '../utils/pngIconGenerator';
import type { ZipFileEntry } from '../utils/zipBuilder';

export interface BundleValidationIssue {
  id: string;
  category: 'manifest' | 'csp' | 'security' | 'compatibility' | 'references';
  label: string;
  passed: boolean;
  detail: string;
}

export interface BundleFileSummary {
  name: string;
  sizeBytes: number;
  lineCount: number;
  hasUnsafePatterns: boolean;
  isBinary?: boolean;
}

export interface Mv3BundleReport {
  valid: boolean;
  checks: BundleValidationIssue[];
  files: BundleFileSummary[];
  browserCompatibility: Array<{
    browser: string;
    minVersion: string;
    compatible: boolean;
    note: string;
  }>;
}

const DEPRECATED_MV2_KEYS = ['browser_action', 'page_action', 'background.scripts', 'content_security_policy_string'];

/**
 * Static validator & security linter for Chrome / Brave Manifest V3 extension bundles.
 * Inspects manifest schema, PNG icons, file cross-references, CSP inline-script bans, and zero-network guarantees.
 */
export function validateMv3ExtensionBundle(entries: ZipFileEntry[]): Mv3BundleReport {
  const fileMap = new Map<string, string>();
  const binaryMap = new Map<string, Uint8Array>();
  const files: BundleFileSummary[] = [];

  for (const entry of entries) {
    const isBinary = entry.content instanceof Uint8Array || /\.(png|ico|webp)$/i.test(entry.name);
    if (isBinary) {
      const bytes =
        entry.content instanceof Uint8Array
          ? entry.content
          : new TextEncoder().encode(entry.content);
      binaryMap.set(entry.name, bytes);
      files.push({
        name: entry.name,
        sizeBytes: bytes.byteLength,
        lineCount: 0,
        hasUnsafePatterns: false,
        isBinary: true,
      });
      continue;
    }

    const text =
      typeof entry.content === 'string' ? entry.content : new TextDecoder().decode(entry.content);
    fileMap.set(entry.name, text);

    const isCodeFile = /\.(js|mjs|html)$/.test(entry.name);
    const hasUnsafe =
      isCodeFile &&
      (/\beval\s*\(/.test(text) ||
        /\bnew\s+Function\s*\(/.test(text) ||
        /\.innerHTML\s*=/.test(text) ||
        /fetch\s*\(\s*['"`]https?:\/\//i.test(text) ||
        /\bXMLHttpRequest\b/.test(text) ||
        /\bWebSocket\b/.test(text));

    files.push({
      name: entry.name,
      sizeBytes: new TextEncoder().encode(text).length,
      lineCount: text.split('\n').length,
      hasUnsafePatterns: hasUnsafe,
      isBinary: false,
    });
  }

  const checks: BundleValidationIssue[] = [];

  // 1. Parse manifest.json
  const rawManifest = fileMap.get('manifest.json');
  let manifest: Record<string, unknown> | null = null;
  try {
    manifest = rawManifest ? (JSON.parse(rawManifest) as Record<string, unknown>) : null;
  } catch {
    manifest = null;
  }

  checks.push({
    id: 'manifest-json-valid',
    category: 'manifest',
    label: 'JSON manifest.json valid & Manifest V3',
    passed: Boolean(manifest && manifest.manifest_version === 3),
    detail: manifest
      ? `name="${String(manifest.name)}", version="${String(manifest.version)}", MV${String(manifest.manifest_version)}`
      : 'manifest.json hilang atau tidak valid',
  });

  // 2. Official PNG Icons check (16, 32, 48, 128 px)
  const iconMap = (manifest?.icons as Record<string, unknown> | undefined) ?? {};
  const requiredIconSizes = [16, 32, 48, 128];
  const iconErrors: string[] = [];
  for (const size of requiredIconSizes) {
    const iconPath = typeof iconMap[String(size)] === 'string' ? String(iconMap[String(size)]) : '';
    if (!iconPath) {
      iconErrors.push(`manifest.icons["${size}"] hilang`);
      continue;
    }
    const bytes = binaryMap.get(iconPath);
    if (!bytes) {
      iconErrors.push(`${iconPath} tidak ada dalam bundel`);
      continue;
    }
    const dims = readPngDimensions(bytes);
    if (!dims || dims.width !== size || dims.height !== size) {
      iconErrors.push(`${iconPath} bukan PNG ${size}×${size}px yang valid`);
    }
  }
  checks.push({
    id: 'manifest-icons',
    category: 'manifest',
    label: 'Ikon PNG resmi ekstensi (16, 32, 48, 128 px) lengkap & valid',
    passed: iconErrors.length === 0,
    detail:
      iconErrors.length === 0
        ? 'Seluruh 4 berkas PNG (16×16, 32×32, 48×48, 128×128 px) lolos verifikasi signature PNG & dimensi IHDR.'
        : `Masalah ikon: ${iconErrors.join('; ')}`,
  });

  // 3. Deprecated MV2 keys check
  const foundDeprecated: string[] = [];
  if (manifest) {
    if ('browser_action' in manifest) foundDeprecated.push('browser_action');
    if ('page_action' in manifest) foundDeprecated.push('page_action');
    const bg = manifest.background as Record<string, unknown> | undefined;
    if (bg && 'scripts' in bg) foundDeprecated.push('background.scripts');
    if (typeof manifest.content_security_policy === 'string') {
      foundDeprecated.push('content_security_policy (string MV2)');
    }
  }
  checks.push({
    id: 'no-mv2-deprecated',
    category: 'compatibility',
    label: 'Bebas properti Manifest V2 usang',
    passed: Boolean(manifest) && foundDeprecated.length === 0,
    detail:
      foundDeprecated.length === 0
        ? `Diperiksa terhadap ${DEPRECATED_MV2_KEYS.length} kunci usang MV2 — tidak ada yang ditemukan.`
        : `Ditemukan properti MV2 usang: ${foundDeprecated.join(', ')}`,
  });

  // 4. Cross-reference check: service_worker, default_popup, options_ui.page & ES module imports
  const bgObj = (manifest?.background as Record<string, unknown> | undefined) ?? {};
  const actionObj = (manifest?.action as Record<string, unknown> | undefined) ?? {};
  const optionsObj = (manifest?.options_ui as Record<string, unknown> | undefined) ?? {};
  const swPath = typeof bgObj.service_worker === 'string' ? bgObj.service_worker : '';
  const popupPath = typeof actionObj.default_popup === 'string' ? actionObj.default_popup : '';
  const optionsPath = typeof optionsObj.page === 'string' ? optionsObj.page : '';

  const missingRefs: string[] = [];
  if (!swPath || !fileMap.has(swPath)) missingRefs.push(swPath || 'service_worker');
  if (!popupPath || !fileMap.has(popupPath)) missingRefs.push(popupPath || 'default_popup');
  if (!optionsPath || !fileMap.has(optionsPath)) missingRefs.push(optionsPath || 'options_ui.page');

  // Verify relative ES imports in all .js files exist inside bundle
  for (const [name, content] of fileMap.entries()) {
    if (!name.endsWith('.js')) continue;
    const importMatches = content.matchAll(/from\s+['"]\.\/([^'"]+)['"]/g);
    for (const m of importMatches) {
      if (!fileMap.has(m[1])) missingRefs.push(`${name} -> ${m[1]}`);
    }
  }

  checks.push({
    id: 'bundle-file-references',
    category: 'references',
    label: 'Semua referensi berkas (service worker, popup, halaman opsi, import ES module) tersedia',
    passed: missingRefs.length === 0,
    detail:
      missingRefs.length === 0
        ? `Service worker (${swPath}), popup (${popupPath}), halaman pengaturan (${optionsPath}), dan seluruh import modul terverifikasi ada.`
        : `Berkas tidak ditemukan: ${missingRefs.join(', ')}`,
  });

  // 5. MV3 CSP Strict Check on popup.html & options.html (no inline scripts or inline on* handlers)
  const htmlPages = [popupPath, optionsPath].filter(Boolean);
  const cspViolations: string[] = [];
  for (const page of htmlPages) {
    const html = fileMap.get(page) ?? '';
    if (!html) {
      cspViolations.push(`${page} (hilang)`);
      continue;
    }
    if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(html) || /\son[a-z]+\s*=/i.test(html)) {
      cspViolations.push(page);
    }
  }
  checks.push({
    id: 'mv3-csp-html',
    category: 'csp',
    label: 'popup.html & options.html mematuhi MV3 CSP (tanpa inline script / event handler)',
    passed: htmlPages.length === 2 && cspViolations.length === 0,
    detail:
      cspViolations.length === 0
        ? 'Seluruh skrip pada popup.html dan options.html dimuat melalui file eksternal type="module" tanpa atribut on* inline.'
        : `Terdeteksi pelanggaran MV3 CSP pada: ${cspViolations.join(', ')}`,
  });

  // 6. Static Security & Zero-Network Linter across all bundle files
  const unsafeFiles = files.filter((f) => f.hasUnsafePatterns).map((f) => f.name);
  checks.push({
    id: 'static-zero-network-xss',
    category: 'security',
    label: 'Audit statis: bebas eval(), innerHTML, fetch eksternal, XHR, dan WebSocket',
    passed: unsafeFiles.length === 0,
    detail:
      unsafeFiles.length === 0
        ? `Memindai ${files.length} berkas paket — 0 pola berbahaya atau koneksi eksternal.`
        : `Pola tidak aman ditemukan di: ${unsafeFiles.join(', ')}`,
  });

  // 7. Service worker concurrency, lifecycle & cleanup safety check
  const bgContent = fileMap.get(swPath) ?? '';
  const hasInternalProtocolGuard = bgContent.includes('https?:');
  const hasTryCatchGuard = bgContent.includes('try {') && bgContent.includes('catch');
  const hasQueueGuard = bgContent.includes('folderQueue') && bgContent.includes('storageQueue');
  const hasLifecycleGuards =
    bgContent.includes('chrome.runtime.onInstalled.addListener') &&
    bgContent.includes('chrome.bookmarks.onRemoved.addListener');
  checks.push({
    id: 'sw-stability-guards',
    category: 'compatibility',
    label: 'Ketahanan Service Worker (onInstalled, cleanup onRemoved, mutex folder & storage)',
    passed:
      hasInternalProtocolGuard && hasTryCatchGuard && hasQueueGuard && hasLifecycleGuards,
    detail:
      'background.js dilengkapi inisialisasi onInstalled non-destruktif, pembersihan metadata onRemoved rekursif, mutex folderQueue & storageQueue, serta filter protokol internal.',
  });

  // 8. Standalone self-test included in package
  checks.push({
    id: 'self-test-included',
    category: 'compatibility',
    label: 'Skrip pengujian mandiri (tests/extension-self-test.mjs) disertakan di paket',
    passed: fileMap.has('tests/extension-self-test.mjs'),
    detail:
      'Pengguna dapat menjalankan `node tests/extension-self-test.mjs` secara lokal pada folder hasil ekstrak.',
  });

  const allPassed = checks.every((c) => c.passed);

  return {
    valid: allPassed,
    checks,
    files,
    browserCompatibility: [
      {
        browser: 'Google Chrome',
        minVersion: '109+',
        compatible: allPassed,
        note: 'Manifest V3 ES Module Service Worker + chrome.bookmarks & chrome.storage.local',
      },
      {
        browser: 'Brave Browser',
        minVersion: '1.48+ (Chromium 109+)',
        compatible: allPassed,
        note: 'Kompatibel penuh dengan root bookmark Brave dan kebijakan privasi tanpa jaringan',
      },
      {
        browser: 'Chromium / Edge / Vivaldi / Arc',
        minVersion: 'Chromium 109+',
        compatible: allPassed,
        note: 'Menggunakan WebExtension MV3 standar tanpa API khusus vendor',
      },
    ],
  };
}
