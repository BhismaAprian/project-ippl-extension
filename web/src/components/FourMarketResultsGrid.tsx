'use client';

import { useMemo, useState } from 'react';
import { ExternalLink, Plus, Search, ShieldCheck } from 'lucide-react';
import { formatRp } from '@/lib/market-analytics';
import {
  MARKETPLACE_BRANDS,
  MARKETPLACE_BRAND_ORDER,
  normalizeMarketplaceKey,
  type MarketplaceBrandKey
} from '@/lib/marketplace-brand';
import { MarketplaceBadge } from '@/components/MarketplaceBadge';
import { ProductThumbnail } from '@/components/ProductThumbnail';
import { LedgerPagination, paginateItems } from '@/components/LedgerPagination';
import { useWorkspace } from '@/components/WorkspaceContext';

export interface FourMarketListingItem {
  title: string;
  url: string;
  marketplace: string;
  marketplaceKey?: MarketplaceBrandKey;
  price: number | null;
  shopName?: string | null;
  imageUrl?: string | null;
  snippet?: string;
  grounded?: boolean;
  relevanceScore?: number;
}

export interface FourMarketSummaryRow {
  key?: string;
  marketplace: string;
  count: number;
  minPrice: number | null;
  medianPrice?: number | null;
  maxPrice?: number | null;
  topUrl: string | null;
  topTitle?: string | null;
  topImageUrl?: string | null;
  shopName?: string | null;
  diffFromRefIdr?: number | null;
  diffFromRefPct?: number | null;
  items?: FourMarketListingItem[];
}

type FilterKey = 'all' | MarketplaceBrandKey;
type SortKey = 'relevance' | 'price_asc' | 'price_desc';
type NormalizedMarketListing = FourMarketListingItem & { brandKey: MarketplaceBrandKey };

/**
 * Menggabungkan dan mendeduplikasi seluruh listing produk dari ringkasan 4 marketplace
 * serta daftar kecocokan mentah Exa berdasarkan URL kanonikal tanpa query string.
 * @param summary - Ringkasan hasil per marketplace dari API Exa Deep Search.
 * @param matches - Daftar kecocokan tambahan (opsional) lintas marketplace.
 * @param searchQuery - Kata kunci pencarian acuan sebagai fallback judul.
 * @returns Daftar listing terdeduplikasi lengkap dengan kunci brand marketplace.
 */
function collectNormalizedListings(
  summary: FourMarketSummaryRow[],
  matches?: FourMarketListingItem[],
  searchQuery?: string
): NormalizedMarketListing[] {
  const seen = new Set<string>();
  const collected: NormalizedMarketListing[] = [];

  const pushItem = (raw: FourMarketListingItem) => {
    const cleanUrl = String(raw?.url || '').trim();
    if (!cleanUrl) return;
    const norm = cleanUrl.split('?')[0].replace(/\/+$/, '').toLowerCase();
    if (seen.has(norm)) return;
    seen.add(norm);
    const brandKey = normalizeMarketplaceKey(raw.marketplaceKey || raw.marketplace || cleanUrl);
    collected.push({
      ...raw,
      brandKey,
      marketplace: MARKETPLACE_BRANDS[brandKey].label
    });
  };

  for (const row of summary || []) {
    if (Array.isArray(row.items) && row.items.length > 0) {
      for (const it of row.items) pushItem(it);
    } else if (row.topUrl) {
      const bKey = normalizeMarketplaceKey(row.key || row.marketplace);
      pushItem({
        title: row.topTitle || `${searchQuery || 'Produk'} (${MARKETPLACE_BRANDS[bKey].label})`,
        url: row.topUrl,
        marketplace: MARKETPLACE_BRANDS[bKey].label,
        marketplaceKey: bKey,
        price: row.minPrice ?? null,
        shopName: row.shopName ?? null,
        imageUrl: row.topImageUrl ?? null,
        snippet: '',
        relevanceScore: 60
      });
    }
  }

  for (const m of matches || []) {
    pushItem(m);
  }

  return collected;
}

/**
 * Menghitung jumlah listing relevan per brand marketplace.
 * @param listings - Daftar listing terdeduplikasi.
 * @returns Peta jumlah listing untuk setiap kunci brand marketplace.
 */
function countListingsByMarketplace(
  listings: NormalizedMarketListing[]
): Record<MarketplaceBrandKey, number> {
  const counts: Record<MarketplaceBrandKey, number> = {
    shopee: 0,
    tokopedia: 0,
    lazada: 0,
    blibli: 0,
    tiktok_shop: 0
  };
  for (const it of listings) {
    counts[it.brandKey] = (counts[it.brandKey] || 0) + 1;
  }
  return counts;
}

/**
 * Menyaring dan mengurutkan daftar listing berdasarkan marketplace, kata kunci cepat, dan mode urut.
 * @param listings - Daftar seluruh listing terdeduplikasi.
 * @param selectedMarket - Filter tab marketplace aktif (`all` atau kode brand).
 * @param filterText - Kata kunci pencarian cepat pada judul/toko/cuplikan.
 * @param sortBy - Kriteria pengurutan (`relevance`, `price_asc`, atau `price_desc`).
 * @returns Daftar listing yang telah tersaring dan terurut.
 */
function filterAndSortListings(
  listings: NormalizedMarketListing[],
  selectedMarket: FilterKey,
  filterText: string,
  sortBy: SortKey
): NormalizedMarketListing[] {
  const q = filterText.trim().toLowerCase();
  const filtered = listings.filter((item) => {
    if (selectedMarket !== 'all' && item.brandKey !== selectedMarket) return false;
    if (!q) return true;
    return (
      item.title.toLowerCase().includes(q) ||
      String(item.shopName || '').toLowerCase().includes(q) ||
      String(item.snippet || '').toLowerCase().includes(q)
    );
  });

  return [...filtered].sort((a, b) => {
    if (sortBy === 'price_asc') {
      return (a.price ?? Number.MAX_SAFE_INTEGER) - (b.price ?? Number.MAX_SAFE_INTEGER);
    }
    if (sortBy === 'price_desc') {
      return (b.price ?? -1) - (a.price ?? -1);
    }
    const relDiff = (b.relevanceScore ?? 0) - (a.relevanceScore ?? 0);
    if (relDiff !== 0) return relDiff;
    return (a.price ?? Number.MAX_SAFE_INTEGER) - (b.price ?? Number.MAX_SAFE_INTEGER);
  });
}

/**
 * Grid perbandingan 4 marketplace (Shopee, Tokopedia, Lazada, Blibli) hasil Exa Deep Search.
 * Menampilkan 4 kartu ringkasan berwarna brand resmi, filter tab per marketplace,
 * pencarian cepat, pengurutan, serta daftar lengkap produk relevan berpaginasi.
 * @param props - Ringkasan 4 marketplace, daftar kecocokan, harga acuan, kueri, dan mode Exa.
 * @returns Elemen JSX grid perbandingan lintas marketplace atau `null` bila kosong.
 */
export function FourMarketResultsGrid({
  summary,
  matches,
  referencePrice,
  searchQuery,
  exaModeUsed
}: {
  summary: FourMarketSummaryRow[];
  matches?: FourMarketListingItem[];
  referencePrice?: number | null;
  searchQuery?: string;
  exaModeUsed?: string | null;
}) {
  const { openProjectPickerModal } = useWorkspace();
  const [selectedMarket, setSelectedMarket] = useState<FilterKey>('all');
  const [filterText, setFilterText] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('relevance');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);

  const allListings = useMemo(
    () => collectNormalizedListings(summary, matches, searchQuery),
    [summary, matches, searchQuery]
  );

  const countsByMarket = useMemo(
    () => countListingsByMarketplace(allListings),
    [allListings]
  );

  const filteredAndSorted = useMemo(
    () => filterAndSortListings(allListings, selectedMarket, filterText, sortBy),
    [allListings, selectedMarket, filterText, sortBy]
  );

  if (!summary || summary.length === 0) return null;

  const ref = referencePrice && referencePrice > 0 ? referencePrice : null;
  const { pageItems: pagedListings, safePage } = paginateItems(filteredAndSorted, page, pageSize);

  return (
    <div className="space-y-4">
      {/* Bagian Atas: 4 Kartu Ringkasan Berwarna Brand Resmi (Klik untuk memfilter) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {summary.map((row) => {
          const brandKey = normalizeMarketplaceKey(row.key || row.marketplace);
          const brand = MARKETPLACE_BRANDS[brandKey];
          const isSelected = selectedMarket === brandKey;
          const actualCount = Math.max(row.count || 0, countsByMarket[brandKey] || 0);
          const diffIdr =
            typeof row.diffFromRefIdr === 'number'
              ? row.diffFromRefIdr
              : ref && row.minPrice
                ? row.minPrice - ref
                : null;
          const diffPct =
            typeof row.diffFromRefPct === 'number'
              ? row.diffFromRefPct
              : ref && row.minPrice
                ? Math.round(((row.minPrice - ref) / ref) * 100)
                : null;

          const hasRange =
            typeof row.minPrice === 'number' &&
            typeof row.maxPrice === 'number' &&
            row.maxPrice > row.minPrice;

          return (
            <button
              key={brand.key}
              type="button"
              onClick={() => {
                setSelectedMarket((prev) => (prev === brandKey ? 'all' : brandKey));
                setPage(1);
              }}
              aria-pressed={isSelected}
              className={`text-left rounded-[14px] bg-white border p-4 flex flex-col justify-between gap-2.5 transition-all ${
                isSelected ? 'ring-2 ring-[#1A1918] shadow-sm' : 'hover:border-[#1A1918]'
              }`}
              style={{
                borderColor: isSelected ? '#1A1918' : brand.border,
                borderTopWidth: '3px',
                borderTopColor: brand.solidBg
              }}
            >
              <div className="w-full space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <MarketplaceBadge marketplace={brand.key} />
                  <span className="text-[11px] font-semibold text-[#52524C] tabular-nums">
                    {actualCount} listing
                  </span>
                </div>

                <div>
                  <div className="text-[11px] text-[#52524C]">
                    {hasRange ? 'Rentang Harga Ditemukan' : 'Harga Terendah Ditemukan'}
                  </div>
                  <div className="text-sm sm:text-base font-bold text-[#1A1918] tabular-nums mt-0.5 leading-snug">
                    {hasRange
                      ? `${formatRp(row.minPrice as number)} - ${formatRp(row.maxPrice as number)}`
                      : row.minPrice
                        ? formatRp(row.minPrice)
                        : 'Belum ada harga eksplisit'}
                  </div>
                  {typeof row.medianPrice === 'number' && row.medianPrice > 0 && (
                    <div className="text-[11px] text-[#52524C] tabular-nums mt-0.5">
                      Median: <strong className="text-[#1A1918]">{formatRp(row.medianPrice)}</strong>
                    </div>
                  )}
                  {typeof diffIdr === 'number' && typeof diffPct === 'number' && (
                    <p
                      className={`text-[11px] font-semibold tabular-nums mt-0.5 ${
                        diffIdr < 0
                          ? 'text-[#166534]'
                          : diffIdr > 0
                            ? 'text-[#B91C1C]'
                            : 'text-[#52524C]'
                      }`}
                    >
                      {diffIdr < 0
                        ? `Lebih hemat ${Math.abs(diffPct)}% (${formatRp(Math.abs(diffIdr))})`
                        : diffIdr > 0
                          ? `+${diffPct}% (${formatRp(diffIdr)}) di atas acuan`
                          : 'Sama dengan acuan'}
                    </p>
                  )}
                </div>
              </div>

              <div className="w-full flex items-center justify-between pt-2 border-t border-[#E6E6E0] text-[11px] font-semibold">
                <span style={{ color: brand.softText }}>
                  {isSelected ? 'Filter Aktif (Klik Reset)' : 'Lihat Listing'}
                </span>
                <span className="text-[#787871] tabular-nums">{actualCount} SKU</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Bar Kontrol Filter Marketplace, Pencarian Cepat & Urutkan */}
      {allListings.length > 0 && (
        <div className="rounded-[16px] bg-[#F9F9F7] border border-[#E6E6E0] p-3.5 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter marketplace">
              <button
                type="button"
                role="tab"
                aria-selected={selectedMarket === 'all'}
                onClick={() => {
                  setSelectedMarket('all');
                  setPage(1);
                }}
                className={`px-3 py-1.5 rounded-full text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  selectedMarket === 'all'
                    ? 'bg-[#1A1918] text-white'
                    : 'bg-white border border-[#E6E6E0] text-[#52524C] hover:text-[#1A1918]'
                }`}
              >
                Semua ({allListings.length})
              </button>
              {MARKETPLACE_BRAND_ORDER.map((mktKey) => {
                const brand = MARKETPLACE_BRANDS[mktKey];
                const cnt = countsByMarket[mktKey] || 0;
                const active = selectedMarket === mktKey;
                return (
                  <button
                    key={mktKey}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setSelectedMarket(mktKey);
                      setPage(1);
                    }}
                    className={`px-3 py-1.5 rounded-full text-[11px] font-semibold transition-colors whitespace-nowrap border ${
                      active ? 'text-white' : 'bg-white text-[#52524C] hover:text-[#1A1918]'
                    }`}
                    style={
                      active
                        ? { backgroundColor: brand.solidBg, borderColor: brand.solidBg }
                        : { borderColor: brand.border }
                    }
                  >
                    {brand.label} ({cnt})
                  </button>
                );
              })}
              {exaModeUsed && exaModeUsed !== 'none' && (
                <span className="px-2.5 py-1 rounded-full bg-white border border-[#E6E6E0] text-[10px] font-semibold text-[#52524C]">
                  Exa {exaModeUsed}
                </span>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#787871] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                <input
                  type="text"
                  value={filterText}
                  onChange={(e) => {
                    setFilterText(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Cari judul atau toko..."
                  aria-label="Cari dalam hasil 4 marketplace"
                  className="w-full sm:w-48 pl-8 pr-3 py-1.5 rounded-full bg-white border border-[#E6E6E0] text-xs text-[#1A1918] placeholder:text-[#787871] focus:border-[#1A1918] focus:outline-none"
                />
              </div>

              <select
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value as SortKey);
                  setPage(1);
                }}
                aria-label="Urutkan hasil pencarian"
                className="px-3 py-1.5 rounded-full bg-white border border-[#E6E6E0] text-xs font-semibold text-[#1A1918] focus:border-[#1A1918] focus:outline-none"
              >
                <option value="relevance">Paling Relevan</option>
                <option value="price_asc">Harga Terendah</option>
                <option value="price_desc">Harga Tertinggi</option>
              </select>
            </div>
          </div>

          {/* Daftar Lengkap Semua Produk Relevan */}
          {pagedListings.length === 0 ? (
            <div className="rounded-[12px] bg-white border border-[#E6E6E0] p-6 text-center text-xs text-[#52524C]">
              Tidak ada listing yang cocok dengan filter aktif. Ubah kata kunci pencarian atau pilih tab Semua.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {pagedListings.map((item, idx) => {
                const brand = MARKETPLACE_BRANDS[item.brandKey];
                const diffIdr = ref && item.price ? item.price - ref : null;
                const diffPct = ref && item.price ? Math.round(((item.price - ref) / ref) * 100) : null;

                return (
                  <article
                    key={`${item.url}-${idx}`}
                    className="rounded-[14px] bg-white border border-[#E6E6E0] hover:border-[#1A1918] p-3.5 flex flex-col justify-between gap-3 transition-colors"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <ProductThumbnail
                        imageUrl={item.imageUrl}
                        title={item.title}
                        marketplace={item.brandKey}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-center flex-wrap gap-1.5">
                          <MarketplaceBadge marketplace={item.brandKey} />
                          {item.grounded && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EBF7EE] text-[#166534] text-[10px] font-semibold">
                              <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                              <span>Terverifikasi Exa</span>
                            </span>
                          )}
                          {item.shopName && (
                            <span className="text-[11px] text-[#52524C] truncate max-w-[160px]">
                              Toko: <strong className="text-[#1A1918]">{item.shopName}</strong>
                            </span>
                          )}
                        </div>

                        <h4 className="text-xs sm:text-[13px] font-semibold text-[#1A1918] leading-snug line-clamp-2">
                          {item.title}
                        </h4>

                        <div className="flex flex-wrap items-baseline gap-2 tabular-nums">
                          <span className="text-sm font-bold text-[#1A1918]">
                            {item.price ? formatRp(item.price) : 'Cek harga di halaman produk'}
                          </span>
                          {typeof diffIdr === 'number' && typeof diffPct === 'number' && (
                            <span
                              className={`text-[11px] font-semibold ${
                                diffIdr < 0
                                  ? 'text-[#166534]'
                                  : diffIdr > 0
                                    ? 'text-[#B91C1C]'
                                    : 'text-[#52524C]'
                              }`}
                            >
                              {diffIdr < 0
                                ? `Hemat ${formatRp(Math.abs(diffIdr))} (${diffPct}%)`
                                : diffIdr > 0
                                  ? `+${formatRp(diffIdr)} (+${diffPct}%)`
                                  : 'Sama dengan acuan'}
                            </span>
                          )}
                        </div>

                        {item.snippet && (
                          <p className="text-[11px] text-[#52524C] leading-relaxed line-clamp-2 bg-[#F9F9F7] rounded-[8px] px-2.5 py-1.5 border border-[#E6E6E0]/70">
                            {item.snippet}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E6E6E0]">
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                        style={{ color: brand.softText }}
                      >
                        <span>Buka Produk</span>
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>

                      <button
                        type="button"
                        onClick={() =>
                          openProjectPickerModal({
                            product: {
                              url: item.url,
                              title: item.title,
                              price: item.price || 0,
                              marketplace: item.brandKey,
                              imageUrl: item.imageUrl || null,
                              shopName: item.shopName || null,
                              sourceKeyword: searchQuery || ''
                            }
                          })
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-[#E6E6E0] bg-[#F9F9F7] hover:border-[#1A1918] text-[11px] font-semibold text-[#1A1918]"
                      >
                        <Plus className="w-3 h-3" aria-hidden="true" />
                        <span>+ Riset Produk</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {filteredAndSorted.length > 12 && (
            <LedgerPagination
              totalItems={filteredAndSorted.length}
              currentPage={safePage}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={(sz) => {
                setPageSize(sz);
                setPage(1);
              }}
              pageSizeOptions={[12, 24, 48]}
              itemLabel="listing"
            />
          )}
        </div>
      )}
    </div>
  );
}
