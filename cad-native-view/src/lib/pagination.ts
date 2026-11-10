export const PAGE_SIZES = [10, 20, 50, 100] as const;
export const DEFAULT_PAGE_SIZE = 10;

export type PaginationItem = number | 'jump-previous' | 'jump-next';

// Page numbers around the current page, first and last always shown, gaps as five-page jumps.
export function paginationItems(page: number, pages: number): PaginationItem[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const start = page <= 4 ? 2 : page >= pages - 3 ? pages - 4 : page - 2;
  const end = page <= 4 ? 5 : page >= pages - 3 ? pages - 1 : page + 2;
  const middle = Array.from({ length: end - start + 1 }, (_, i) => start + i);
  return [
    1,
    ...(start > 2 ? (['jump-previous'] as PaginationItem[]) : []),
    ...middle,
    ...(end < pages - 1 ? (['jump-next'] as PaginationItem[]) : []),
    pages,
  ];
}
