'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';

export function buildPageRange(currentPage: number, totalPages: number): Array<number | 'ellipsis'> {
  const safeTotal = Math.max(1, Math.floor(totalPages || 1));
  const safeCurrent = Math.min(Math.max(1, Math.floor(currentPage || 1)), safeTotal);

  if (safeTotal <= 7) {
    return Array.from({ length: safeTotal }, (_, i) => i + 1);
  }

  if (safeCurrent <= 4) {
    return [1, 2, 3, 4, 5, 'ellipsis', safeTotal];
  }

  if (safeCurrent >= safeTotal - 3) {
    return [1, 'ellipsis', safeTotal - 4, safeTotal - 3, safeTotal - 2, safeTotal - 1, safeTotal];
  }

  return [1, 'ellipsis', safeCurrent - 1, safeCurrent, safeCurrent + 1, 'ellipsis', safeTotal];
}

export function paginateItems<T>(
  items: T[],
  currentPage: number,
  pageSize: number
): {
  pageItems: T[];
  safePage: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
} {
  const safeSize = Math.max(1, Math.floor(pageSize || 10));
  const totalItems = Array.isArray(items) ? items.length : 0;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const safePage = Math.min(Math.max(1, Math.floor(currentPage || 1)), totalPages);
  const startIndex = (safePage - 1) * safeSize;
  const endIndex = Math.min(totalItems, startIndex + safeSize);
  const pageItems = totalItems > 0 ? items.slice(startIndex, endIndex) : [];

  return { pageItems, safePage, totalPages, startIndex, endIndex };
}

export interface LedgerPaginationProps {
  totalItems: number;
  currentPage: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  itemLabel?: string;
  pageSizeOptions?: number[];
}

export function LedgerPagination({
  totalItems,
  currentPage,
  pageSize,
  onPageChange,
  onPageSizeChange,
  itemLabel = 'item',
  pageSizeOptions = [10, 25, 50]
}: LedgerPaginationProps) {
  const totalPages = Math.max(1, Math.ceil(totalItems / Math.max(1, pageSize)));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const start = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const end = Math.min(totalItems, safePage * pageSize);
  const tokens = buildPageRange(safePage, totalPages);

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-[#E6E6E0]">
      <div className="flex flex-wrap items-center gap-3 text-xs text-[#52524C]">
        <span className="tabular-nums font-medium">
          {totalItems === 0
            ? `Menampilkan 0 ${itemLabel}`
            : `Menampilkan ${start}-${end} dari ${totalItems.toLocaleString('id-ID')} ${itemLabel}`}
        </span>
        {onPageSizeChange && (
          <label className="inline-flex items-center gap-1.5 text-xs text-[#52524C]">
            <span>Baris:</span>
            <select
              aria-label={`Jumlah ${itemLabel} per halaman`}
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="min-h-[34px] rounded-full border border-[#E6E6E0] bg-[#F9F9F7] px-2.5 py-1 text-xs font-semibold text-[#1A1918] focus:border-[#1A1918] focus:outline-none tabular-nums"
            >
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {totalItems > 0 && (
        <nav aria-label="Navigasi halaman" className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onPageChange(Math.max(1, safePage - 1))}
            disabled={safePage <= 1}
            className="min-h-[36px] inline-flex items-center gap-1 rounded-full border border-[#E6E6E0] bg-white px-3 py-1.5 text-xs font-semibold text-[#1A1918] transition-colors hover:bg-[#F9F9F7] disabled:opacity-40"
          >
            <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sebelumnya</span>
          </button>

          <div className="flex flex-wrap items-center gap-1">
            {tokens.map((tok, idx) =>
              tok === 'ellipsis' ? (
                <span
                  key={`ellipsis-${idx}`}
                  aria-hidden="true"
                  className="px-1.5 text-xs font-semibold text-[#787871] select-none"
                >
                  ...
                </span>
              ) : (
                <button
                  key={tok}
                  type="button"
                  onClick={() => onPageChange(tok)}
                  aria-label={`Halaman ${tok}`}
                  aria-current={tok === safePage ? 'page' : undefined}
                  className={`min-h-[36px] min-w-[36px] px-2.5 rounded-full border text-xs font-semibold tabular-nums transition-colors ${
                    tok === safePage
                      ? 'bg-[#1A1918] text-white border-[#1A1918]'
                      : 'bg-white text-[#1A1918] border-[#E6E6E0] hover:bg-[#F9F9F7]'
                  }`}
                >
                  {tok}
                </button>
              )
            )}
          </div>

          <button
            type="button"
            onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
            disabled={safePage >= totalPages}
            className="min-h-[36px] inline-flex items-center gap-1 rounded-full border border-[#E6E6E0] bg-white px-3 py-1.5 text-xs font-semibold text-[#1A1918] transition-colors hover:bg-[#F9F9F7] disabled:opacity-40"
          >
            <span>Berikutnya</span>
            <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </nav>
      )}
    </div>
  );
}
