export interface PaginationResult<T> {
  items: T[];
  currentPage: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  startIndex: number; // 1-based inclusive display index (0 when empty)
  endIndex: number; // 1-based inclusive display index (0 when empty)
  hasPrev: boolean;
  hasNext: boolean;
}

export type PageToken = number | 'ellipsis';

/**
 * Slices a list for a given 1-based page and page size, safely clamping out-of-range
 * page numbers (for example after deleting the final item on the last page).
 */
export function paginateItems<T>(
  allItems: readonly T[],
  requestedPage: number,
  requestedPageSize: number,
): PaginationResult<T> {
  const pageSize = Math.max(1, Math.floor(Number.isFinite(requestedPageSize) ? requestedPageSize : 10));
  const totalItems = allItems.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safeRequested = Number.isFinite(requestedPage) ? Math.floor(requestedPage) : 1;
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

  const sliceStart = (currentPage - 1) * pageSize;
  const sliceEnd = Math.min(sliceStart + pageSize, totalItems);

  return {
    items: allItems.slice(sliceStart, sliceEnd),
    currentPage,
    pageSize,
    totalItems,
    totalPages,
    startIndex: sliceStart + 1,
    endIndex: sliceEnd,
    hasPrev: currentPage > 1,
    hasNext: currentPage < totalPages,
  };
}

/**
 * Generates compact page number tokens with 'ellipsis' markers for large page counts.
 */
export function buildPageNumbers(currentPage: number, totalPages: number): PageToken[] {
  const safeTotal = Math.max(1, Math.floor(totalPages));
  const safeCurrent = Math.min(Math.max(1, Math.floor(currentPage)), safeTotal);

  if (safeTotal <= 7) {
    return Array.from({ length: safeTotal }, (_, i) => i + 1);
  }

  const pages: PageToken[] = [1];
  const windowStart = Math.max(2, safeCurrent - 1);
  const windowEnd = Math.min(safeTotal - 1, safeCurrent + 1);

  if (windowStart > 2) {
    pages.push('ellipsis');
  }
  for (let p = windowStart; p <= windowEnd; p++) {
    pages.push(p);
  }
  if (windowEnd < safeTotal - 1) {
    pages.push('ellipsis');
  }
  pages.push(safeTotal);

  return pages;
}
