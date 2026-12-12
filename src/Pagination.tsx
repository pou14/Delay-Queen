export const FLIGHTS_PER_PAGE = 5;

export type PageSlice<T> = {
  items: T[];
  page: number;
  totalPages: number;
  start: number;
  end: number;
  total: number;
};

export function paginateItems<T>(items: T[], requestedPage: number, pageSize = FLIGHTS_PER_PAGE): PageSlice<T> {
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(totalPages, Math.max(1, Number.isFinite(requestedPage) ? Math.floor(requestedPage) : 1));
  const startIndex = (page - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, total);
  return {
    items: items.slice(startIndex, endIndex),
    page,
    totalPages,
    start: total ? startIndex + 1 : 0,
    end: endIndex,
    total,
  };
}

export function PaginationControls({slice, onPageChange, label = '航班紀錄分頁'}: {
  slice: PageSlice<unknown>;
  onPageChange: (page: number) => void;
  label?: string;
}) {
  if (slice.total <= FLIGHTS_PER_PAGE) return null;
  return (
    <div className="pagination" role="navigation" aria-label={label}>
      <button type="button" aria-label="上一頁" disabled={slice.page <= 1} onClick={() => onPageChange(slice.page - 1)}>‹</button>
      <span aria-live="polite">
        <strong>第 {slice.page} / {slice.totalPages} 頁</strong>
        <small>顯示 {slice.start}–{slice.end} 筆，共 {slice.total} 筆</small>
      </span>
      <button type="button" aria-label="下一頁" disabled={slice.page >= slice.totalPages} onClick={() => onPageChange(slice.page + 1)}>›</button>
    </div>
  );
}
