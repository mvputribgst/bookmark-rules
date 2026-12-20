import assert from 'node:assert/strict';
import test from 'node:test';
import { SEED_BOOKMARKS, SEED_FOLDERS, SEED_RULES, SEED_SETTINGS } from '../data/seedData';
import type { BookmarkFolder, BookmarkItem, SortRule } from '../types/bookmark';
import { analyzeNaturalFolders } from './folderAnalyzer';

test('[Analisis Folder Alami] Menemukan usulan aturan resmi dari folder alami Belajar & Video serta Cloud & Infrastruktur', () => {
  const result = analyzeNaturalFolders({
    folders: SEED_FOLDERS,
    bookmarks: SEED_BOOKMARKS,
    existingRules: SEED_RULES,
    inboxFolderId: SEED_SETTINGS.defaultInboxFolderId,
  });

  assert.ok(result.analyzedFolders >= 2, 'Minimal 2 folder alami dianalisis');
  assert.ok(result.proposals.length >= 2, 'Harus mengusulkan minimal 2 aturan baru');

  const learningProposal = result.proposals.find((p) => p.folderId === 'folder-learning');
  assert.ok(learningProposal, 'Harus mendeteksi folder Belajar & Video');
  assert.equal(learningProposal.domainPattern, 'youtube.com');
  assert.equal(learningProposal.pathPattern, '/watch');
  assert.equal(learningProposal.pathMatchType, 'prefix');
  assert.equal(learningProposal.matchedCount, 3);
  assert.equal(learningProposal.conflictCount, 0);

  const cloudProposal = result.proposals.find((p) => p.folderId === 'folder-cloud');
  assert.ok(cloudProposal, 'Harus mendeteksi folder Cloud & Infrastruktur');
  assert.equal(cloudProposal.domainPattern, '*.cloudflare.com');
  assert.equal(cloudProposal.matchedCount, 3);
  assert.equal(cloudProposal.precision, 100);
  assert.equal(cloudProposal.crossFolderMatchCount, 0);
  assert.equal(cloudProposal.conflictCount, 0);
});

test('[Analisis Folder Alami] Menggabungkan banyak subdomain ke wildcard (*.domain) dan melewati folder yang sudah tercakup aturan resmi', () => {
  const folders: BookmarkFolder[] = [
    { id: 'inbox', name: 'Inbox', parentId: null, path: 'Inbox' },
    { id: 'f-sub', name: 'Internal Koding', parentId: null, path: 'Kerja / Internal Koding' },
  ];
  const bookmarks: BookmarkItem[] = [
    {
      id: 'b1',
      title: 'API Koding',
      url: 'https://api.koding.id/v2/users',
      folderId: 'f-sub',
      tags: [],
      category: '',
      dateAdded: 1,
    },
    {
      id: 'b2',
      title: 'Status Koding',
      url: 'https://status.koding.id/incidents/12',
      folderId: 'f-sub',
      tags: [],
      category: '',
      dateAdded: 2,
    },
    {
      id: 'b3',
      title: 'Dashboard Koding',
      url: 'https://app.koding.id/projects/alpha',
      folderId: 'f-sub',
      tags: [],
      category: '',
      dateAdded: 3,
    },
  ];

  const firstRun = analyzeNaturalFolders({
    folders,
    bookmarks,
    existingRules: [],
    inboxFolderId: 'inbox',
  });
  assert.equal(firstRun.proposals.length, 1);
  assert.equal(firstRun.proposals[0].domainPattern, '*.koding.id');
  assert.equal(firstRun.proposals[0].precision, 100);

  // Setelah diusulkan menjadi aturan resmi, folder tersebut dianggap sudah tercakup
  const promotedRule: SortRule = {
    id: 'rule-promoted',
    name: firstRun.proposals[0].proposedName,
    enabled: true,
    priority: 1,
    domainPattern: firstRun.proposals[0].domainPattern,
    pathPattern: firstRun.proposals[0].pathPattern,
    pathMatchType: firstRun.proposals[0].pathMatchType,
    titleKeyword: firstRun.proposals[0].titleKeyword,
    matchTags: firstRun.proposals[0].matchTags,
    matchCategory: firstRun.proposals[0].matchCategory,
    targetFolderPath: firstRun.proposals[0].targetFolderPath,
    assignTags: firstRun.proposals[0].assignTags,
    assignCategory: firstRun.proposals[0].assignCategory,
  };

  const secondRun = analyzeNaturalFolders({
    folders,
    bookmarks,
    existingRules: [promotedRule],
    inboxFolderId: 'inbox',
  });
  assert.equal(secondRun.proposals.length, 0);
  assert.equal(secondRun.alreadyCoveredFolders, 1);
});

test('[Analisis Folder Alami] Menolak folder campur aduk dengan domain sekali muncul dan mencatatnya sebagai dilewati', () => {
  const folders: BookmarkFolder[] = [
    { id: 'inbox', name: 'Inbox', parentId: null, path: 'Inbox' },
    { id: 'f-mix', name: 'Inspirasi Acak', parentId: null, path: 'Inspirasi Acak' },
  ];
  const bookmarks: BookmarkItem[] = [
    {
      id: 'm1',
      title: 'Deploy Frontend Modern',
      url: 'https://vercel.com/templates/next',
      folderId: 'f-mix',
      tags: [],
      category: '',
      dateAdded: 1,
    },
    {
      id: 'm2',
      title: 'Berita Teknologi Hari Ini',
      url: 'https://tekno.kompas.com/read/2026/05/01',
      folderId: 'f-mix',
      tags: [],
      category: '',
      dateAdded: 2,
    },
    {
      id: 'm3',
      title: 'Database Postgres Terkelola',
      url: 'https://supabase.com/features/auth',
      folderId: 'f-mix',
      tags: [],
      category: '',
      dateAdded: 3,
    },
  ];

  const result = analyzeNaturalFolders({
    folders,
    bookmarks,
    existingRules: [],
    inboxFolderId: 'inbox',
  });
  assert.equal(result.proposals.length, 0, 'Tidak boleh mengusulkan aturan dari 3 domain sekali muncul');
  assert.equal(result.skippedLowSignalFolders, 1, 'Folder acak harus masuk hitungan dilewati');
});

test('[Analisis Folder Alami] Menolak folder ber-recall rendah (mayoritas bookmark tidak cocok pola)', () => {
  const folders: BookmarkFolder[] = [
    { id: 'inbox', name: 'Inbox', parentId: null, path: 'Inbox' },
    { id: 'f-noisy', name: 'Campuran Bacaan', parentId: null, path: 'Campuran Bacaan' },
  ];
  const bookmarks: BookmarkItem[] = [
    { id: 'n1', title: 'Repo A', url: 'https://github.com/acme/alpha', folderId: 'f-noisy', tags: [], category: '', dateAdded: 1 },
    { id: 'n2', title: 'Repo B', url: 'https://github.com/acme/beta', folderId: 'f-noisy', tags: [], category: '', dateAdded: 2 },
    { id: 'n3', title: 'Resep Soto', url: 'https://cookpad.com/id/resep/soto', folderId: 'f-noisy', tags: [], category: '', dateAdded: 3 },
    { id: 'n4', title: 'Jadwal Kereta', url: 'https://kai.id/jadwal', folderId: 'f-noisy', tags: [], category: '', dateAdded: 4 },
    { id: 'n5', title: 'Cuaca Jakarta', url: 'https://bmkg.go.id/cuaca', folderId: 'f-noisy', tags: [], category: '', dateAdded: 5 },
    { id: 'n6', title: 'Harga Emas', url: 'https://logammulia.com/id/harga', folderId: 'f-noisy', tags: [], category: '', dateAdded: 6 },
    { id: 'n7', title: 'Tiket Bioskop', url: 'https://tix.id/now-playing', folderId: 'f-noisy', tags: [], category: '', dateAdded: 7 },
    { id: 'n8', title: 'Peta Kampus', url: 'https://openstreetmap.org/way/123', folderId: 'f-noisy', tags: [], category: '', dateAdded: 8 },
  ];

  const result = analyzeNaturalFolders({
    folders,
    bookmarks,
    existingRules: [],
    inboxFolderId: 'inbox',
  });
  assert.equal(result.proposals.length, 0, 'Recall 2/8 (25%) tidak boleh menghasilkan usulan');
  assert.equal(result.skippedLowSignalFolders, 1);
});

test('[Analisis Folder Alami] Tidak pernah membuat wildcard untuk hosting multi-penyewa atau mega-portal (*.github.io, *.google.com)', () => {
  const folders: BookmarkFolder[] = [
    { id: 'inbox', name: 'Inbox', parentId: null, path: 'Inbox' },
    { id: 'f-pages', name: 'Blog Developer', parentId: null, path: 'Blog Developer' },
    { id: 'f-google', name: 'Alat Harian', parentId: null, path: 'Alat Harian' },
  ];
  const bookmarks: BookmarkItem[] = [
    { id: 'g1', title: 'Catatan Alice', url: 'https://alice.github.io/posts/rust', folderId: 'f-pages', tags: [], category: '', dateAdded: 1 },
    { id: 'g2', title: 'Catatan Bob', url: 'https://bob.github.io/posts/go', folderId: 'f-pages', tags: [], category: '', dateAdded: 2 },
    { id: 'g3', title: 'Catatan Citra', url: 'https://citra.github.io/notes/zig', folderId: 'f-pages', tags: [], category: '', dateAdded: 3 },
    { id: 'o1', title: 'Spreadsheet Anggaran', url: 'https://docs.google.com/spreadsheets/d/1', folderId: 'f-google', tags: [], category: '', dateAdded: 4 },
    { id: 'o2', title: 'Drive Foto', url: 'https://drive.google.com/drive/folders/2', folderId: 'f-google', tags: [], category: '', dateAdded: 5 },
    { id: 'o3', title: 'Kalender Rapat', url: 'https://calendar.google.com/calendar/u/0', folderId: 'f-google', tags: [], category: '', dateAdded: 6 },
  ];

  const result = analyzeNaturalFolders({
    folders,
    bookmarks,
    existingRules: [],
    inboxFolderId: 'inbox',
  });
  assert.equal(result.proposals.length, 0, 'Subdomain multi-penyewa/mega-portal tidak boleh digeneralisasi menjadi *.root');
  assert.equal(result.skippedLowSignalFolders, 2);
});

test('[Analisis Folder Alami] Mencegah pembajakan lintas folder dan otomatis mempersempit ke prefix path spesifik', () => {
  const folders: BookmarkFolder[] = [
    { id: 'inbox', name: 'Inbox', parentId: null, path: 'Inbox' },
    { id: 'f-org', name: 'Repo Kantor', parentId: null, path: 'Kerja / Repo Kantor' },
    { id: 'f-oss', name: 'Open Source', parentId: null, path: 'Open Source' },
    { id: 'f-ts', name: 'Komunitas TS', parentId: null, path: 'Komunitas TS' },
    { id: 'f-game', name: 'Komunitas Game', parentId: null, path: 'Komunitas Game' },
  ];
  const bookmarks: BookmarkItem[] = [
    // Folder Repo Kantor: semua github.com/my-org/...
    { id: 'c1', title: 'Core API', url: 'https://github.com/my-org/core-api', folderId: 'f-org', tags: [], category: '', dateAdded: 1 },
    { id: 'c2', title: 'Web App', url: 'https://github.com/my-org/web-app', folderId: 'f-org', tags: [], category: '', dateAdded: 2 },
    { id: 'c3', title: 'Mobile SDK', url: 'https://github.com/my-org/mobile-sdk', folderId: 'f-org', tags: [], category: '', dateAdded: 3 },
    // Folder Open Source: github.com dengan berbagai org lain (tidak boleh dibajak)
    { id: 'o1', title: 'Vite', url: 'https://github.com/vitejs/vite', folderId: 'f-oss', tags: [], category: '', dateAdded: 4 },
    { id: 'o2', title: 'React', url: 'https://github.com/facebook/react', folderId: 'f-oss', tags: [], category: '', dateAdded: 5 },
    { id: 'o3', title: 'Tailwind', url: 'https://github.com/tailwindlabs/tailwindcss', folderId: 'f-oss', tags: [], category: '', dateAdded: 6 },
    // Folder Komunitas TS: reddit.com/r/typescript/... (depth 2 path prefix)
    { id: 'r1', title: 'TS 5.8 Release', url: 'https://reddit.com/r/typescript/comments/aaa/release', folderId: 'f-ts', tags: [], category: '', dateAdded: 7 },
    { id: 'r2', title: 'Type Inference Tip', url: 'https://reddit.com/r/typescript/comments/bbb/tips', folderId: 'f-ts', tags: [], category: '', dateAdded: 8 },
    { id: 'r3', title: 'Strict Config', url: 'https://reddit.com/r/typescript/comments/ccc/config', folderId: 'f-ts', tags: [], category: '', dateAdded: 9 },
    // Folder Komunitas Game: reddit.com/r/indiegaming/...
    { id: 'rg1', title: 'Pixel Art', url: 'https://reddit.com/r/indiegaming/comments/111/pixel', folderId: 'f-game', tags: [], category: '', dateAdded: 10 },
    { id: 'rg2', title: 'Devlog', url: 'https://reddit.com/r/indiegaming/comments/222/devlog', folderId: 'f-game', tags: [], category: '', dateAdded: 11 },
  ];

  const result = analyzeNaturalFolders({
    folders,
    bookmarks,
    existingRules: [],
    inboxFolderId: 'inbox',
  });

  const orgProp = result.proposals.find((p) => p.folderId === 'f-org');
  assert.ok(orgProp, 'Repo Kantor harus tetap terdeteksi dengan path spesifik');
  assert.equal(orgProp.domainPattern, 'github.com');
  assert.equal(orgProp.pathPattern, '/my-org');
  assert.equal(orgProp.precision, 100);
  assert.equal(orgProp.crossFolderMatchCount, 0);

  const ossProp = result.proposals.find((p) => p.folderId === 'f-oss');
  assert.equal(ossProp, undefined, 'Open Source tidak boleh mengusulkan domain github.com mentah karena membajak Repo Kantor');

  const tsProp = result.proposals.find((p) => p.folderId === 'f-ts');
  assert.ok(tsProp, 'Komunitas TS harus menyempitkan reddit.com ke /r/typescript');
  assert.equal(tsProp.domainPattern, 'reddit.com');
  assert.equal(tsProp.pathPattern, '/r/typescript');
  assert.equal(tsProp.precision, 100);
});

test('[Analisis Folder Alami] Menolak path generik lintas domain (/blog, /guides) dan judul stopword umum, namun menerima kata kunci spesifik & grup domain berulang', () => {
  const folders: BookmarkFolder[] = [
    { id: 'inbox', name: 'Inbox', parentId: null, path: 'Inbox' },
    { id: 'f-generic', name: 'Artikel Umum', parentId: null, path: 'Artikel Umum' },
    { id: 'f-k8s', name: 'Catatan Kubernetes', parentId: null, path: 'Catatan Kubernetes' },
    { id: 'f-design', name: 'Inspirasi Desain', parentId: null, path: 'Inspirasi Desain' },
  ];
  const bookmarks: BookmarkItem[] = [
    // Folder generik: path /blog di domain berbeda + judul cuma "Panduan Lengkap ..."
    { id: 'u1', title: 'Panduan Lengkap Memasak', url: 'https://dapur-a.id/blog/memasak', folderId: 'f-generic', tags: [], category: '', dateAdded: 1 },
    { id: 'u2', title: 'Panduan Lengkap Berkebun', url: 'https://kebun-b.id/blog/berkebun', folderId: 'f-generic', tags: [], category: '', dateAdded: 2 },
    { id: 'u3', title: 'Panduan Lengkap Menjahit', url: 'https://jahit-c.id/blog/menjahit', folderId: 'f-generic', tags: [], category: '', dateAdded: 3 },
    // Folder spesifik: domain berbeda tetapi kata kunci judul sangat spesifik & eksklusif ("kubernetes")
    { id: 'k1', title: 'Arsitektur Kubernetes Produksi', url: 'https://infra-a.example/post/1', folderId: 'f-k8s', tags: [], category: '', dateAdded: 4 },
    { id: 'k2', title: 'Keamanan Cluster Kubernetes', url: 'https://ops-b.example/doc/2', folderId: 'f-k8s', tags: [], category: '', dateAdded: 5 },
    { id: 'k3', title: 'Monitoring Pod Kubernetes', url: 'https://sre-c.example/note/3', folderId: 'f-k8s', tags: [], category: '', dateAdded: 6 },
    // Folder multi-domain berulang: masing-masing domain muncul >= 2 kali
    { id: 'd1', title: 'Design System Kit', url: 'https://figma.com/file/111/kit', folderId: 'f-design', tags: [], category: '', dateAdded: 7 },
    { id: 'd2', title: 'Wireframe Dashboard', url: 'https://figma.com/file/222/dash', folderId: 'f-design', tags: [], category: '', dateAdded: 8 },
    { id: 'd3', title: 'Mobile Banking Shot', url: 'https://dribbble.com/shots/333', folderId: 'f-design', tags: [], category: '', dateAdded: 9 },
    { id: 'd4', title: 'Icon Pack Preview', url: 'https://dribbble.com/shots/444', folderId: 'f-design', tags: [], category: '', dateAdded: 10 },
  ];

  const result = analyzeNaturalFolders({
    folders,
    bookmarks,
    existingRules: [],
    inboxFolderId: 'inbox',
  });

  assert.equal(
    result.proposals.find((p) => p.folderId === 'f-generic'),
    undefined,
    'Path generik /blog & stopword judul ("Panduan", "Lengkap") harus ditolak',
  );
  assert.equal(result.skippedLowSignalFolders, 1);

  const k8sProp = result.proposals.find((p) => p.folderId === 'f-k8s');
  assert.ok(k8sProp, 'Kata kunci spesifik "kubernetes" dengan 3/3 kecocokan & presisi 100% harus diterima');
  assert.equal(k8sProp.titleKeyword, 'kubernetes');
  assert.equal(k8sProp.precision, 100);

  const designProp = result.proposals.find((p) => p.folderId === 'f-design');
  assert.ok(designProp, 'Grup multi-domain yang masing-masing berulang >= 2 kali harus diterima');
  assert.ok(designProp.domainPattern.includes('figma.com') && designProp.domainPattern.includes('dribbble.com'));
  assert.equal(designProp.precision, 100);
});
