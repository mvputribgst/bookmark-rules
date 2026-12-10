import type {
  BookmarkFolder,
  BookmarkItem,
  ExtensionSettings,
  SortHistoryEntry,
  SortPlan,
  SortRule,
} from '../types/bookmark';
import { extractHashtagsFromTitle, findMatchingRule, normalizeFolderPath } from './ruleEngine';

export interface BookmarkStoreState {
  folders: BookmarkFolder[];
  bookmarks: BookmarkItem[];
}

export function ensureFolderPath(
  folders: BookmarkFolder[],
  rawPath: string,
): { folders: BookmarkFolder[]; folderId: string } {
  const normalized = normalizeFolderPath(rawPath);
  const existing = folders.find(
    (f) => normalizeFolderPath(f.path).toLowerCase() === normalized.toLowerCase(),
  );
  if (existing) {
    return { folders, folderId: existing.id };
  }

  const parts = normalized.split(' / ');
  let nextFolders = [...folders];
  let parentId: string | null = null;
  let runningPath = '';
  let lastFolderId = 'folder-inbox';

  for (const part of parts) {
    runningPath = runningPath ? `${runningPath} / ${part}` : part;
    const match = nextFolders.find(
      (f) => normalizeFolderPath(f.path).toLowerCase() === runningPath.toLowerCase(),
    );
    if (match) {
      parentId = match.id;
      lastFolderId = match.id;
    } else {
      const slug = runningPath
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
      const newFolder: BookmarkFolder = {
        id: `folder-${slug}-${nextFolders.length + 1}`,
        name: part,
        parentId,
        path: runningPath,
      };
      nextFolders = [...nextFolders, newFolder];
      parentId = newFolder.id;
      lastFolderId = newFolder.id;
    }
  }

  return { folders: nextFolders, folderId: lastFolderId };
}

export function applySortPlanMoves(
  state: BookmarkStoreState,
  plan: SortPlan,
  selectedBookmarkIds: Set<string>,
  mode: 'manual' | 'auto' = 'manual',
): {
  nextState: BookmarkStoreState;
  historyEntry: SortHistoryEntry | null;
  appliedCount: number;
} {
  const movesToApply = plan.moves.filter((m) => selectedBookmarkIds.has(m.bookmarkId));
  if (movesToApply.length === 0) {
    return { nextState: state, historyEntry: null, appliedCount: 0 };
  }

  let nextFolders = [...state.folders];
  const moveMap = new Map(movesToApply.map((m) => [m.bookmarkId, m]));
  const previousState: SortHistoryEntry['previousState'] = [];

  const nextBookmarks = state.bookmarks.map((bm) => {
    const move = moveMap.get(bm.id);
    if (!move) return bm;

    previousState.push({
      bookmarkId: bm.id,
      previousFolderId: bm.folderId,
      previousTags: [...bm.tags],
      previousCategory: bm.category,
    });

    const ensured = ensureFolderPath(nextFolders, move.toFolderPath);
    nextFolders = ensured.folders;

    const mergedTags = Array.from(new Set([...bm.tags, ...move.tagsToAdd]));
    return {
      ...bm,
      folderId: ensured.folderId,
      tags: mergedTags,
      category: move.categoryToSet ?? bm.category,
    };
  });

  const historyEntry: SortHistoryEntry = {
    id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: Date.now(),
    mode,
    movedCount: movesToApply.length,
    summary:
      mode === 'auto'
        ? `Sortir otomatis memindahkan ${movesToApply.length} bookmark baru`
        : `Sortir manual memindahkan ${movesToApply.length} bookmark`,
    previousState,
  };

  return {
    nextState: { folders: nextFolders, bookmarks: nextBookmarks },
    historyEntry,
    appliedCount: movesToApply.length,
  };
}

export function undoSortHistory(
  state: BookmarkStoreState,
  entry: SortHistoryEntry,
): BookmarkStoreState {
  const prevMap = new Map(entry.previousState.map((p) => [p.bookmarkId, p]));
  const restoredBookmarks = state.bookmarks.map((bm) => {
    const prev = prevMap.get(bm.id);
    if (!prev) return bm;
    return {
      ...bm,
      folderId: prev.previousFolderId,
      tags: [...prev.previousTags],
      category: prev.previousCategory,
    };
  });
  return {
    folders: state.folders,
    bookmarks: restoredBookmarks,
  };
}

export interface CreateBookmarkInput {
  title: string;
  url: string;
  folderId: string;
  tags: string[];
  category: string;
}

export interface CreateBookmarkOutcome {
  nextState: BookmarkStoreState;
  created: BookmarkItem;
  autoSortedByRule: SortRule | null;
  destinationFolderPath: string;
  historyEntry: SortHistoryEntry | null;
}

/**
 * Simulates chrome.bookmarks.create + chrome.bookmarks.onCreated listener.
 * When settings.autoSortOnCreate is true, immediately routes the newly created bookmark
 * into the matching rule's target folder and records a reversible history entry.
 */
export function createBookmarkWithAutoSort(
  state: BookmarkStoreState,
  input: CreateBookmarkInput,
  rules: SortRule[],
  settings: ExtensionSettings,
): CreateBookmarkOutcome {
  const { cleanTitle, extractedTags } = extractHashtagsFromTitle(input.title);
  const combinedTags = Array.from(
    new Set(
      [...input.tags, ...extractedTags]
        .map((t) => t.trim().replace(/^#/, '').toLowerCase())
        .filter(Boolean),
    ),
  );

  const initialBookmark: BookmarkItem = {
    id: `bm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: cleanTitle,
    url: input.url.trim(),
    folderId: input.folderId || settings.defaultInboxFolderId,
    tags: combinedTags,
    category: input.category.trim(),
    dateAdded: Date.now(),
  };

  let nextFolders = [...state.folders];
  let finalBookmark = initialBookmark;
  let matchedRule: SortRule | null = null;
  let historyEntry: SortHistoryEntry | null = null;

  if (settings.autoSortOnCreate) {
    matchedRule = findMatchingRule(initialBookmark, rules);
    if (matchedRule) {
      const ensured = ensureFolderPath(nextFolders, matchedRule.targetFolderPath);
      nextFolders = ensured.folders;

      const mergedTags = Array.from(
        new Set([...initialBookmark.tags, ...matchedRule.assignTags]),
      );
      const nextCategory = matchedRule.assignCategory.trim() || initialBookmark.category;

      finalBookmark = {
        ...initialBookmark,
        folderId: ensured.folderId,
        tags: mergedTags,
        category: nextCategory,
      };

      historyEntry = {
        id: `hist-auto-${Date.now()}`,
        timestamp: Date.now(),
        mode: 'auto',
        movedCount: 1,
        summary: `Otomatis mengarahkan "${finalBookmark.title}" ke ${matchedRule.targetFolderPath}`,
        previousState: [
          {
            bookmarkId: finalBookmark.id,
            previousFolderId: initialBookmark.folderId,
            previousTags: initialBookmark.tags,
            previousCategory: initialBookmark.category,
          },
        ],
      };
    }
  }

  const destFolder = nextFolders.find((f) => f.id === finalBookmark.folderId);
  const destinationFolderPath = destFolder?.path ?? 'Inbox Bookmark';

  return {
    nextState: {
      folders: nextFolders,
      bookmarks: [finalBookmark, ...state.bookmarks],
    },
    created: finalBookmark,
    autoSortedByRule: matchedRule,
    destinationFolderPath,
    historyEntry,
  };
}

/**
 * Lightweight mock implementation of Chrome/Brave MV3 APIs (chrome.bookmarks & chrome.storage.local)
 * specifically used by automated extension tests to verify event listeners and storage isolation.
 */
export class MockChromeExtensionRuntime {
  private storage: Record<string, unknown> = {};
  private onCreatedListeners: Array<(id: string, bookmark: BookmarkItem) => void> = [];
  public state: BookmarkStoreState;

  constructor(initialState: BookmarkStoreState) {
    this.state = {
      folders: initialState.folders.map((f) => ({ ...f })),
      bookmarks: initialState.bookmarks.map((b) => ({ ...b, tags: [...b.tags] })),
    };
  }

  storageLocal = {
    get: async (keys: string[]): Promise<Record<string, unknown>> => {
      const result: Record<string, unknown> = {};
      for (const key of keys) {
        if (key in this.storage) {
          result[key] = structuredClone(this.storage[key]);
        }
      }
      return result;
    },
    set: async (items: Record<string, unknown>): Promise<void> => {
      for (const [k, v] of Object.entries(items)) {
        this.storage[k] = structuredClone(v);
      }
    },
  };

  bookmarks = {
    onCreated: {
      addListener: (fn: (id: string, bookmark: BookmarkItem) => void) => {
        this.onCreatedListeners.push(fn);
      },
    },
    create: async (input: CreateBookmarkInput): Promise<BookmarkItem> => {
      const item: BookmarkItem = {
        id: `chrome-bm-${this.state.bookmarks.length + 1}`,
        title: input.title,
        url: input.url,
        folderId: input.folderId,
        tags: [...input.tags],
        category: input.category,
        dateAdded: Date.now(),
      };
      this.state.bookmarks.push(item);
      for (const listener of this.onCreatedListeners) {
        listener(item.id, item);
      }
      return item;
    },
    move: async (id: string, destinationPath: string): Promise<BookmarkItem | null> => {
      const ensured = ensureFolderPath(this.state.folders, destinationPath);
      this.state.folders = ensured.folders;
      const target = this.state.bookmarks.find((b) => b.id === id);
      if (!target) return null;
      target.folderId = ensured.folderId;
      return target;
    },
    remove: async (id: string): Promise<boolean> => {
      const before = this.state.bookmarks.length;
      this.state.bookmarks = this.state.bookmarks.filter((b) => b.id !== id);
      return this.state.bookmarks.length < before;
    },
  };
}
