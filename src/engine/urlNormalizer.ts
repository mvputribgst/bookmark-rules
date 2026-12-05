const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'fbclid',
  'gclid',
  'dclid',
  'mc_cid',
  'mc_eid',
  'ref',
  'ref_src',
  'ref_url',
  'source',
  'si',
  'igshid',
]);

export interface ParsedUrlInfo {
  valid: boolean;
  raw: string;
  hostname: string; // lowercase without leading www.
  pathname: string; // normalized lowercase path without trailing slash (except "/")
  search: string; // sorted canonical query string without tracking params
  canonicalUrl: string; // hostname + pathname + search
  pathSegments: string[];
}

export function parseAndNormalizeUrl(rawUrl: string, stripTracking = true): ParsedUrlInfo {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return {
      valid: false,
      raw: rawUrl,
      hostname: '',
      pathname: '',
      search: '',
      canonicalUrl: '',
      pathSegments: [],
    };
  }

  let candidate = trimmed;
  if (!/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        valid: false,
        raw: rawUrl,
        hostname: '',
        pathname: '',
        search: '',
        canonicalUrl: '',
        pathSegments: [],
      };
    }

    const hostname = parsed.hostname.toLowerCase().replace(/^www\./, '');

    // Normalize pathname: decode safe characters, collapse duplicate slashes, strip trailing slash except root
    let pathname = parsed.pathname.replace(/\/{2,}/g, '/');
    try {
      pathname = decodeURIComponent(pathname);
    } catch {
      // Keep original pathname if malformed percent-encoding
    }
    pathname = pathname.toLowerCase();
    if (pathname.length > 1 && pathname.endsWith('/')) {
      pathname = pathname.slice(0, -1);
    }
    if (!pathname) {
      pathname = '/';
    }

    // Normalize search parameters
    const keptParams: Array<[string, string]> = [];
    parsed.searchParams.forEach((value, key) => {
      const lowerKey = key.toLowerCase();
      if (stripTracking && (TRACKING_PARAMS.has(lowerKey) || lowerKey.startsWith('utm_'))) {
        return;
      }
      keptParams.push([lowerKey, value]);
    });
    keptParams.sort(([aKey, aVal], [bKey, bVal]) =>
      aKey === bKey ? aVal.localeCompare(bVal) : aKey.localeCompare(bKey),
    );

    const search =
      keptParams.length > 0
        ? `?${keptParams.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')}`
        : '';

    const pathSegments = pathname.split('/').filter(Boolean);
    const canonicalUrl = `${hostname}${pathname}${search}`;

    return {
      valid: true,
      raw: rawUrl,
      hostname,
      pathname,
      search,
      canonicalUrl,
      pathSegments,
    };
  } catch {
    return {
      valid: false,
      raw: rawUrl,
      hostname: '',
      pathname: '',
      search: '',
      canonicalUrl: '',
      pathSegments: [],
    };
  }
}

/**
 * Strips common static file extensions (.html, .htm, .php) for smarter cross-domain path comparison
 * e.g. reactjs.org/docs/hooks-effect.html <-> react.dev/docs/hooks-effect
 */
export function normalizePathForCrossDomain(pathname: string): string {
  const cleaned = pathname
    .toLowerCase()
    .replace(/\/{2,}/g, '/')
    .replace(/\.(html?|php|aspx?)$/, '')
    .replace(/\/index$/, '');
  if (cleaned.length > 1 && cleaned.endsWith('/')) {
    return cleaned.slice(0, -1);
  }
  return cleaned || '/';
}
