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
  assert.ok(cloudProposal.domainPattern.includes('vercel.com'));
  assert.ok(cloudProposal.domainPattern.includes('supabase.com'));
  assert.equal(cloudProposal.matchedCount, 3);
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
