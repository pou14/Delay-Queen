import {auditText} from './ui-text';
import {uiText} from './ui-text';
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

export function PaginationControls({slice, onPageChange, label = auditText("航班紀錄分頁","Flight history pagination")}: {
  slice: PageSlice<unknown>;
  onPageChange: (page: number) => void;
  label?: string;
}) {
  if (slice.total <= FLIGHTS_PER_PAGE) return null;
  return (
    <div className="pagination" role="navigation" aria-label={uiText(label)}>
      <button type="button" aria-label={auditText("上一頁","Previous page")} disabled={slice.page <= 1} onClick={() => onPageChange(slice.page - 1)}>‹</button>
      <span aria-live="polite">
        <strong>{auditText("第 ","Page ")}{slice.page} / {slice.totalPages} {auditText("頁"," ")}</strong>
        <small>{auditText("顯示 ","Showing ")}{slice.start}–{slice.end} {auditText("筆，共 "," of ")}{slice.total} {auditText("筆"," records")}</small>
      </span>
      <button type="button" aria-label={auditText("下一頁","Next page")} disabled={slice.page >= slice.totalPages} onClick={() => onPageChange(slice.page + 1)}>›</button>
    </div>
  );
}
