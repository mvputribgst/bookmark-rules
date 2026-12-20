export type RuleMatchType = 'contains' | 'prefix' | 'glob' | 'exact';

export interface BookmarkFolder {
  id: string;
  name: string;
  parentId: string | null;
  path: string; // e.g. "Pengembangan / Dokumentasi"
}

export interface BookmarkItem {
  id: string;
  title: string;
  url: string;
  folderId: string;
  tags: string[];
  category: string;
  dateAdded: number;
}

export interface SortRule {
  id: string;
  name: string;
  enabled: boolean;
  priority: number; // Lower number = evaluated first
  domainPattern: string; // Comma-separated domains or wildcards e.g. "github.com, *.gitlab.com"
  pathPattern: string; // e.g. "/docs/", "/pull/*", "issues"
  pathMatchType: RuleMatchType;
  titleKeyword: string; // Optional keyword in title
  matchTags: string[]; // Match if bookmark has any of these tags
  matchCategory: string; // Match if bookmark belongs to this category
  targetFolderPath: string; // e.g. "Pengembangan / Repositori"
  assignTags: string[]; // Optional tags to auto-apply when matched
  assignCategory: string; // Optional category to auto-apply when matched
}

export interface DomainAlias {
  id: string;
  fromDomain: string;
  toDomain: string;
  note: string;
}

export interface ExtensionSettings {
  autoSortOnCreate: boolean;
  confirmBeforeManualSort: boolean;
  stripTrackingParams: boolean;
  minPathSegmentsForCrossDomain: number;
  defaultInboxFolderId: string;
}

export interface SortPlanMove {
  bookmarkId: string;
  title: string;
  url: string;
  fromFolderId: string;
  fromFolderPath: string;
  toFolderPath: string;
  matchedRuleId: string;
  matchedRuleName: string;
  tagsToAdd: string[];
  categoryToSet: string | null;
}

export interface SortPlan {
  moves: SortPlanMove[];
  foldersToCreate: string[];
  unchangedCount: number;
  totalEvaluated: number;
}

export type DuplicateReason = 'exact_canonical' | 'domain_alias_path' | 'cross_domain_same_path';

export interface DuplicateGroup {
  id: string;
  reason: DuplicateReason;
  reasonLabel: string;
  sharedKey: string;
  items: BookmarkItem[];
  recommendedKeepId: string;
}

export interface SortHistoryEntry {
  id: string;
  timestamp: number;
  mode: 'manual' | 'auto';
  movedCount: number;
  summary: string;
  previousState: Array<{
    bookmarkId: string;
    previousFolderId: string;
    previousTags: string[];
    previousCategory: string;
  }>;
}

export interface RuleExportPayload {
  schemaVersion: 1;
  exportedAt: string;
  app: 'bookmark-rules-extension';
  rules: SortRule[];
  categories: string[];
  tags: string[];
  domainAliases: DomainAlias[];
  settings: ExtensionSettings;
}

export interface DailySortStat {
  date: string; // YYYY-MM-DD (local date)
  autoSorted: number;
  manualSorted: number;
}

export interface FolderRuleProposal {
  id: string;
  folderId: string;
  folderName: string;
  targetFolderPath: string;
  proposedName: string;
  domainPattern: string;
  pathPattern: string;
  pathMatchType: RuleMatchType;
  titleKeyword: string;
  matchTags: string[];
  matchCategory: string;
  assignTags: string[];
  assignCategory: string;
  confidence: number; // 0 - 100
  precision: number; // 0 - 100 cross-folder exclusivity precision
  crossFolderMatchCount: number; // bookmarks in other organized folders matched by this rule
  matchedCount: number;
  totalInFolder: number;
  signals: string[];
  sampleBookmarks: Array<{ id: string; title: string; url: string }>;
  conflictCount: number;
  warningCount: number;
}

export interface TestCaseResult {
  id: string;
  suite: string;
  name: string;
  passed: boolean;
  durationMs: number;
  detail: string;
}

export type ActiveTab =
  | 'bookmarks'
  | 'rules'
  | 'analyzer'
  | 'duplicates'
  | 'import-export'
  | 'testing';
