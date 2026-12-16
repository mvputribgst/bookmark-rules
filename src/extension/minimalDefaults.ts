import type { DomainAlias, ExtensionSettings, SortRule } from '../types/bookmark';

export interface ExtensionPackageConfig {
  rules: SortRule[];
  categories: string[];
  tags: string[];
  domainAliases: DomainAlias[];
  settings: ExtensionSettings;
}

/**
 * Konfigurasi bawaan seminimal mungkin untuk instalasi ekstensi produksi baru.
 * - Hanya 1 contoh aturan dalam kondisi NONAKTIF (enabled: false) agar ekstensi
 *   tidak pernah membuat folder atau memindahkan bookmark tanpa persetujuan pengguna.
 * - Mode sortir otomatis mati (autoSortOnCreate: false) dan konfirmasi manual aktif.
 */
export const MINIMAL_EXTENSION_DEFAULTS: ExtensionPackageConfig = {
  rules: [
    {
      id: 'rule-example-starter',
      name: 'Contoh Aturan (Nonaktif — Ubah atau Aktifkan Sesuai Kebutuhan)',
      enabled: false,
      priority: 1,
      domainPattern: 'github.com',
      pathPattern: '/docs',
      pathMatchType: 'contains',
      titleKeyword: '',
      matchTags: [],
      matchCategory: '',
      targetFolderPath: 'Referensi / Dokumentasi',
      assignCategory: '',
      assignTags: [],
    },
  ],
  categories: ['Kerja', 'Riset', 'Baca Nanti'],
  tags: ['penting', 'baca-nanti', 'referensi'],
  domainAliases: [
    {
      id: 'alias-twitter-x',
      fromDomain: 'twitter.com',
      toDomain: 'x.com',
      note: 'Deteksi duplikat otomatis saat tautan lama twitter.com beralih ke x.com',
    },
  ],
  settings: {
    autoSortOnCreate: false,
    confirmBeforeManualSort: true,
    stripTrackingParams: true,
    minPathSegmentsForCrossDomain: 2,
    defaultInboxFolderId: '1',
  },
};
