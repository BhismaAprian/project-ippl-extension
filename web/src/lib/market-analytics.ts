import type {
  KeywordHistorySnapshot,
  ShopHistorySnapshot,
  WebKeywordSession,
  WebSellerProjectProduct,
  WebShopResearchSnapshot,
  WebSrpItem
} from '@/lib/extension-bridge';

export const CSV_COLUMNS_16 = [
  'keyword',
  'nama',
  'toko',
  'lokasi',
  'harga',
  'harga_coret',
  'terjual_30_hari',
  'total_terjual',
  'total_dibulatkan',
  'omzet_30_hari',
  'rata_rata_omzet_per_bulan',
  'rating',
  'jumlah_ulasan',
  'umur_listing_bulan',
  'tanggal_tayang',
  'link'
] as const;

export interface DashboardKpis {
  marketSizeEst30d: number;
  avgRevenueEst30d: number;
  totalAnalyzed: number;
  excludedCount: number;
  minPrice: number;
  maxPrice: number;
  medianPrice: number;
  activeSales30dPct: number;
  avgRating: number | null;
  ageRangeLabel: string;
  uniqueShopCount: number;
  monthlySoldTotal: number;
  opportunityScore: number;
  opportunityLabel: string;
}

export interface AnalyticsBucket {
  label: string;
  min: number;
  max: number | null;
  count: number;
  revenue30d: number;
  monthlySold: number;
  totalSold: number;
  sharePct: number;
}

export interface MarginSimulationInput {
  marketplace: 'shopee' | 'tokopedia' | 'lazada' | 'blibli' | 'custom';
  sellingPrice: number;
  cogs: number;
  adminFeePct: number;
  promoFeePct: number;
  packagingCost: number;
  otherCost: number;
  targetProfitMarginPct: number;
}

export interface MarginSimulationResult {
  sellingPrice: number;
  totalFeePct: number;
  totalPlatformFee: number;
  totalDirectCost: number;
  netContribution: number;
  netMarginPct: number;
  breakEvenRoas: number | null;
  targetRoas: number | null;
  maxCpaIdr: number;
  healthStatus: 'SEHAT' | 'TIPIS' | 'RUGI' | 'INVALID';
  healthNote: string;
  vsMedianPct: number | null;
  vsMedianLabel: string;
}

export interface VariantComplaintReport {
  totalReviews: number;
  lowStarTotal: number;
  variants: Array<{
    variantName: string;
    totalCount: number;
    lowStarCount: number;
    avgRating: number;
    topPainPoints: Array<{ category: string; label: string; count: number }>;
    sampleQuotes: string[];
  }>;
  topWeaknesses: Array<{ category: string; label: string; count: number }>;
}

export const MARKETPLACE_FEE_PRESETS: Record<
  MarginSimulationInput['marketplace'],
  { label: string; adminFeePct: number; promoFeePct: number }
> = {
  shopee: { label: 'Shopee (Estimasi)', adminFeePct: 8.0, promoFeePct: 4.0 },
  tokopedia: { label: 'Tokopedia (Estimasi)', adminFeePct: 6.5, promoFeePct: 3.5 },
  lazada: { label: 'Lazada (Estimasi)', adminFeePct: 7.0, promoFeePct: 3.0 },
  blibli: { label: 'Blibli (Estimasi)', adminFeePct: 6.0, promoFeePct: 2.0 },
  custom: { label: 'Kustom', adminFeePct: 5.0, promoFeePct: 0.0 }
};

export function formatRp(value: number | null | undefined): string {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return '-';
  return `Rp ${Math.round(n).toLocaleString('id-ID')}`;
}

export function formatShortRp(value: number | null | undefined): string {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return '-';
  if (n >= 1_000_000_000) {
    return `Rp ${(n / 1_000_000_000).toFixed(2).replace(/\.?0+$/, '').replace('.', ',')} M`;
  }
  if (n >= 1_000_000) {
    return `Rp ${(n / 1_000_000).toFixed(n >= 10_000_000 ? 1 : 2).replace(/\.?0+$/, '').replace('.', ',')} jt`;
  }
  if (n >= 1_000) {
    return `Rp ${Math.round(n / 1_000).toLocaleString('id-ID')} rb`;
  }
  return `Rp ${Math.round(n).toLocaleString('id-ID')}`;
}

export function getActiveItems(items: WebSrpItem[], excludedIds: string[] = []): WebSrpItem[] {
  const ex = new Set(excludedIds);
  return (Array.isArray(items) ? items : []).filter((it) => it && it.url && !ex.has(it.url));
}

/**
 * Memperkirakan umur listing dalam bulan.
 * Prioritas 1: `listingAgeMonths` aktual dari `ctime` Shopee (`ageDataSource: 'exact_ctime'`).
 * Prioritas 2: Tabel heuristik terpadu yang identik dengan `extension/shared/keyword-research-store.js`.
 */
export function estimateAgeMonths(item: WebSrpItem): number {
  const explicit = Number(item.listingAgeMonths);
  if (Number.isFinite(explicit) && explicit > 0) return Number(explicit.toFixed(1));
  const sold = Number(item.soldCount) || 0;
  if (sold >= 10000) return 24;
  if (sold >= 3500) return 18;
  if (sold >= 1500) return 14;
  if (sold >= 700) return 10;
  if (sold >= 300) return 7;
  if (sold >= 120) return 4.5;
  if (sold >= 50) return 3;
  if (sold >= 20) return 2;
  return 1;
}

/**
 * Mendeteksi apakah angka terjual item berasal dari teks DOM yang dibulatkan marketplace
 * (mis. `"10RB+ terjual"` atau data panen lama kelipatan ribuan bulat seperti `10000 -> 455/bln`),
 * sehingga angka bulanan yang ditampilkan merupakan batas bawah estimasi (`>=`).
 */
export function isLowerBoundDomSold(item: WebSrpItem): boolean {
  if (!item || item.soldDataSource === 'exact_json') return false;
  if (item.soldRounded) return true;
  if (item.soldText && /\+|rb|k|jt/i.test(item.soldText)) return true;
  const sold = Number(item.soldCount) || 0;
  // Data lama di database sebelum flag soldRounded diperbaiki (mis. 10RB+ -> 10000, 1RB+ -> 1000)
  return sold >= 1000 && sold % 1000 === 0;
}

/**
 * Memformat total terjual ringkas untuk sub-label tabel (contoh: `10RB+` atau `38.420`).
 */
export function formatCompactSoldCount(soldCount: number | null | undefined, isLowerBound: boolean): string {
  const n = Math.max(0, Math.round(Number(soldCount) || 0));
  if (n <= 0) return '0';
  if (isLowerBound && n >= 1000 && n % 1000 === 0) {
    return `${Math.round(n / 1000)}RB+`;
  }
  return n.toLocaleString('id-ID') + (isLowerBound ? '+' : '');
}

export function computeMonthlySold(item: WebSrpItem): number {
  const explicit = Number(item.monthlySoldEst);
  if (Number.isFinite(explicit) && explicit > 0) return Math.round(explicit);
  if (item.soldDataSource === 'exact_json' && Number.isFinite(explicit) && explicit === 0) return 0;
  const sold = Math.max(0, Number(item.soldCount) || 0);
  if (sold === 0) return 0;
  const age = Math.max(1, estimateAgeMonths(item));
  return Math.max(1, Math.round(sold / age));
}

export function computeRevenue30d(item: WebSrpItem): number {
  const explicit = Number(item.monthlyRevenueEst);
  if (Number.isFinite(explicit) && explicit > 0) return Math.round(explicit);
  return Math.round((Number(item.price) || 0) * computeMonthlySold(item));
}

/**
 * Menghitung seluruh metrik KPI ringkasan pasar (omzet 30 hari, median harga,
 * rentang umur listing, dan Skor Peluang 0-100) secara deterministik dari daftar SRP.
 * @param items - Daftar produk hasil panen halaman pencarian (SRP).
 * @param excludedIds - Daftar URL/ID produk yang dikecualikan pengguna (outlier/iklan).
 * @returns Objek KPI pasar siap tampil beserta skor peluang dan label statusnya.
 */
export function computeDashboardKpis(items: WebSrpItem[], excludedIds: string[] = []): DashboardKpis {
  const active = getActiveItems(items, excludedIds);
  const excludedCount = Math.max(0, (Array.isArray(items) ? items.length : 0) - active.length);

  if (active.length === 0) {
    return {
      marketSizeEst30d: 0,
      avgRevenueEst30d: 0,
      totalAnalyzed: 0,
      excludedCount,
      minPrice: 0,
      maxPrice: 0,
      medianPrice: 0,
      activeSales30dPct: 0,
      avgRating: null,
      ageRangeLabel: '-',
      uniqueShopCount: 0,
      monthlySoldTotal: 0,
      opportunityScore: 0,
      opportunityLabel: 'Data Belum Cukup'
    };
  }

  const prices = active
    .map((it) => Number(it.price))
    .filter((p) => Number.isFinite(p) && p >= 1000)
    .sort((a, b) => a - b);

  const minPrice = prices[0] || 0;
  const maxPrice = prices[prices.length - 1] || 0;
  const mid = Math.floor(prices.length / 2);
  const medianPrice = prices.length === 0
    ? 0
    : prices.length % 2 === 1
      ? prices[mid]
      : Math.round((prices[mid - 1] + prices[mid]) / 2);

  let marketSizeEst30d = 0;
  let monthlySoldTotal = 0;
  let hasSalesCount = 0;
  const ratings: number[] = [];
  const ages: number[] = [];
  const shops = new Set<string>();
  const revenues: number[] = [];
  let newListingCount = 0;

  for (const it of active) {
    const mSold = computeMonthlySold(it);
    const rev = computeRevenue30d(it);
    marketSizeEst30d += rev;
    revenues.push(rev);
    monthlySoldTotal += mSold;
    if (mSold > 0) hasSalesCount += 1;

    const r = Number(it.rating);
    if (Number.isFinite(r) && r > 0 && r <= 5) ratings.push(r);

    const age = estimateAgeMonths(it);
    ages.push(age);
    if (age < 6) newListingCount += 1;

    const shopKey = (it.shopName || '').trim().toLowerCase() || it.url.split('/')[3] || it.url;
    shops.add(shopKey);
  }

  const avgRevenueEst30d = Math.round(marketSizeEst30d / active.length);
  const activeSales30dPct = Math.round((hasSalesCount / active.length) * 100);
  const avgRating = ratings.length > 0
    ? Number((ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(2))
    : null;

  const minAge = Math.min(...ages);
  const maxAge = Math.max(...ages);
  const fmtAge = (m: number) => (m >= 12 ? `${(m / 12).toFixed(1).replace(/\.0$/, '')} thn` : `${Math.round(m)} bln`);
  const ageRangeLabel = `${fmtAge(minAge)} – ${fmtAge(maxAge)}`;

  // Skor Peluang 0–100 deterministik (konsisten dengan KeywordResearchStore)
  const sortedRev = [...revenues].sort((a, b) => b - a);
  const top3Sum = sortedRev.slice(0, 3).reduce((a, b) => a + b, 0);
  const top3Pct = marketSizeEst30d > 0 ? Math.round((top3Sum / marketSizeEst30d) * 100) : 0;
  const newPct = Math.round((newListingCount / active.length) * 100);

  const sMarket = marketSizeEst30d >= 500_000_000 ? 92 : marketSizeEst30d >= 100_000_000 ? 78 : marketSizeEst30d >= 20_000_000 ? 60 : 38;
  const sComp = top3Pct <= 35 ? 90 : top3Pct <= 55 ? 70 : top3Pct <= 75 ? 48 : 28;
  const sNew = newPct >= 35 ? 88 : newPct >= 20 ? 70 : newPct >= 10 ? 50 : 32;
  const spreadRatio = minPrice > 0 ? maxPrice / minPrice : 1;
  const sSpread = spreadRatio >= 3 ? 85 : spreadRatio >= 1.8 ? 70 : 52;
  const opportunityScore = Math.min(100, Math.max(0, Math.round((sMarket + sComp + sNew + sSpread) / 4)));
  const opportunityLabel = opportunityScore >= 75
    ? 'Peluang Besar'
    : opportunityScore >= 55
      ? 'Layak Dijajaki'
      : opportunityScore >= 35
        ? 'Perlu Strategi Khusus'
        : 'Persaingan Ketat';

  return {
    marketSizeEst30d,
    avgRevenueEst30d,
    totalAnalyzed: active.length,
    excludedCount,
    minPrice,
    maxPrice,
    medianPrice,
    activeSales30dPct,
    avgRating,
    ageRangeLabel,
    uniqueShopCount: shops.size,
    monthlySoldTotal,
    opportunityScore,
    opportunityLabel
  };
}

/**
 * Kartu 1: Omzet berdasarkan Umur Listing — tepat 8 rentang sesuai spesifikasi v1.3.0
 * (<1 bln, 1–3 bln, 3–6 bln, 6–12 bln, 1–2 thn, 2–3 thn, 3–5 thn, 5 thn+)
 */
export function buildAgeRevenueBuckets(items: WebSrpItem[], excludedIds: string[] = []): AnalyticsBucket[] {
  const active = getActiveItems(items, excludedIds);
  const defs: Array<{ label: string; min: number; max: number | null }> = [
    { label: '<1 bln', min: 0, max: 1 },
    { label: '1–3 bln', min: 1, max: 3 },
    { label: '3–6 bln', min: 3, max: 6 },
    { label: '6–12 bln', min: 6, max: 12 },
    { label: '1–2 thn', min: 12, max: 24 },
    { label: '2–3 thn', min: 24, max: 36 },
    { label: '3–5 thn', min: 36, max: 60 },
    { label: '5 thn+', min: 60, max: null }
  ];

  const buckets: AnalyticsBucket[] = defs.map((d) => ({
    ...d,
    count: 0,
    revenue30d: 0,
    monthlySold: 0,
    totalSold: 0,
    sharePct: 0
  }));

  let totalRev = 0;
  for (const it of active) {
    const age = estimateAgeMonths(it);
    const idx = buckets.findIndex((b) => age >= b.min && (b.max === null || age < b.max));
    const target = buckets[idx >= 0 ? idx : buckets.length - 1];
    const mSold = computeMonthlySold(it);
    const rev = computeRevenue30d(it);
    target.count += 1;
    target.revenue30d += rev;
    target.monthlySold += mSold;
    target.totalSold += Math.max(0, Number(it.soldCount) || 0);
    totalRev += rev;
  }

  for (const b of buckets) {
    b.sharePct = totalRev > 0 ? Math.round((b.revenue30d / totalRev) * 100) : 0;
  }
  return buckets;
}

/**
 * Kesimpulan otomatis ("Artinya buat kamu") untuk Kartu 1 (Umur Listing).
 */
export function generateAgeTakeaway(buckets: AnalyticsBucket[]): string {
  const totalRev = buckets.reduce((a, b) => a + b.revenue30d, 0);
  if (totalRev <= 0) {
    return 'Belum cukup data estimasi omzet untuk membaca pola umur listing. Sinkronkan sesi riset dari Chrome Extension terlebih dahulu.';
  }
  const youngShare = buckets.slice(0, 3).reduce((a, b) => a + b.sharePct, 0); // < 6 bln
  const matureShare = buckets.slice(4).reduce((a, b) => a + b.sharePct, 0); // >= 1 thn
  const peak = buckets.reduce((best, cur) => (cur.revenue30d > best.revenue30d ? cur : best), buckets[0]);

  if (youngShare >= 35) {
    return `Artinya buat kamu: Listing baru (<6 bln) sudah menyerap ~${youngShare}% omzet pasar (puncak di ${peak.label}). Pasar terbuka bagi penjual baru tanpa harus melawan ulasan bertahun-tahun.`;
  }
  if (youngShare >= 15) {
    return `Artinya buat kamu: Listing baru (<6 bln) mengambil ~${youngShare}% omzet sementara pemain >1 thn memegang ~${matureShare}% (puncak di ${peak.label}). Masuk dengan diferensiasi varian & promo awal untuk merebut traksi.`;
  }
  return `Artinya buat kamu: ~${matureShare}% omzet masih terkonsentrasi pada pemain lama (>1 thn, puncak di ${peak.label}). Disarankan masuk lewat ceruk varian spesifik atau memperbaiki kelemahan ulasan bintang 1–2 kompetitor.`;
}

/**
 * Kartu 2: Omzet berdasarkan Rentang Harga — tepat 8 rentang.
 * Mode 'standard' mengikuti spesifikasi eksak (<10rb, 10–20rb, 20–35rb, 35–50rb, 50–75rb, 75–100rb, 100–200rb, 200rb+).
 * Mode 'adaptive' membagi rentang dinamis 8 kelas untuk produk high-ticket (> Rp 200rb).
 */
export function buildPriceRevenueBuckets(
  items: WebSrpItem[],
  excludedIds: string[] = [],
  scaleMode: 'standard' | 'adaptive' = 'standard'
): AnalyticsBucket[] {
  const active = getActiveItems(items, excludedIds);
  const standardDefs: Array<{ label: string; min: number; max: number | null }> = [
    { label: '<10rb', min: 0, max: 10_000 },
    { label: '10–20rb', min: 10_000, max: 20_000 },
    { label: '20–35rb', min: 20_000, max: 35_000 },
    { label: '35–50rb', min: 35_000, max: 50_000 },
    { label: '50–75rb', min: 50_000, max: 75_000 },
    { label: '75–100rb', min: 75_000, max: 100_000 },
    { label: '100–200rb', min: 100_000, max: 200_000 },
    { label: '200rb+', min: 200_000, max: null }
  ];

  let defs = standardDefs;
  if (scaleMode === 'adaptive') {
    const prices = active
      .map((i) => Number(i.price))
      .filter((p) => Number.isFinite(p) && p >= 1000)
      .sort((a, b) => a - b);
    if (prices.length >= 2) {
      const minP = prices[0];
      const maxP = prices[prices.length - 1];
      const step = Math.max(10_000, Math.ceil((maxP - minP) / 8 / 10_000) * 10_000);
      const compact = (v: number) =>
        v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1).replace(/\.0$/, '')}jt` : `${Math.round(v / 1_000)}rb`;
      defs = Array.from({ length: 8 }, (_, idx) => {
        const lo = minP + idx * step;
        const hi = idx === 7 ? null : lo + step;
        return {
          label: hi === null ? `${compact(lo)}+` : `${compact(lo)}–${compact(hi)}`,
          min: idx === 0 ? 0 : lo,
          max: hi
        };
      });
    }
  }

  const buckets: AnalyticsBucket[] = defs.map((d) => ({
    ...d,
    count: 0,
    revenue30d: 0,
    monthlySold: 0,
    totalSold: 0,
    sharePct: 0
  }));

  let totalRev = 0;
  for (const it of active) {
    const p = Number(it.price) || 0;
    if (p <= 0) continue;
    const idx = buckets.findIndex((b) => p >= b.min && (b.max === null || p < b.max));
    const target = buckets[idx >= 0 ? idx : buckets.length - 1];
    const mSold = computeMonthlySold(it);
    const rev = computeRevenue30d(it);
    target.count += 1;
    target.revenue30d += rev;
    target.monthlySold += mSold;
    target.totalSold += Math.max(0, Number(it.soldCount) || 0);
    totalRev += rev;
  }

  for (const b of buckets) {
    b.sharePct = totalRev > 0 ? Math.round((b.revenue30d / totalRev) * 100) : 0;
  }
  return buckets;
}

/**
 * Kesimpulan otomatis ("Artinya buat kamu") untuk Kartu 2 (Rentang Harga & Sweet Spot).
 */
export function generatePriceTakeaway(buckets: AnalyticsBucket[]): { text: string; sweetSpotLabel: string } {
  const totalRev = buckets.reduce((a, b) => a + b.revenue30d, 0);
  if (totalRev <= 0) {
    return {
      sweetSpotLabel: '-',
      text: 'Belum ada data harga valid untuk menghitung Sweet Spot Harga.'
    };
  }
  const peak = buckets.reduce((best, cur) => (cur.revenue30d > best.revenue30d ? cur : best), buckets[0]);
  return {
    sweetSpotLabel: peak.label,
    text: `Artinya buat kamu: Sweet Spot Harga ada di rentang ${peak.label} (${peak.sharePct}% omzet pasar dari ${peak.count} produk, ~${formatShortRp(peak.revenue30d)}/bln). Bidik rentang ini dan cek kecukupan margin di Competitor Lab.`
  };
}

function escapeCsvCell(val: unknown): string {
  const str = String(val == null ? '' : val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Ekspor CSV tepat 16 kolom (UTF-8 BOM + RFC 4180) identik dengan KeywordResearchStore.
 */
export function exportMarketCsv16(session: WebKeywordSession): string {
  const active = getActiveItems(session.items, session.excludedIds);
  const lines: string[] = [CSV_COLUMNS_16.join(',')];
  for (const it of active) {
    const monthlySold = computeMonthlySold(it);
    const totalSold = Math.max(0, Number(it.soldCount) || 0);
    const ageM = estimateAgeMonths(it);
    const rev30d = computeRevenue30d(it);
    const avgRev = Math.round(((Number(it.price) || 0) * totalSold) / Math.max(1, ageM));

    const row = [
      session.keyword || '',
      it.title || '',
      it.shopName || '',
      it.location || '',
      it.price || 0,
      it.originalPrice || '',
      monthlySold,
      totalSold,
      it.soldRounded ? 'true' : 'false',
      rev30d,
      avgRev,
      it.rating ?? '',
      it.reviewCount ?? 0,
      ageM,
      it.listedDate || '',
      it.url || ''
    ];
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return '\uFEFF' + lines.join('\n');
}

export function buildMarketAiPrompt(session: WebKeywordSession): string {
  const active = getActiveItems(session.items, session.excludedIds);
  const kpis = computeDashboardKpis(session.items, session.excludedIds);
  const ageBuckets = buildAgeRevenueBuckets(session.items, session.excludedIds);
  const priceScale = kpis.medianPrice > 250_000 ? 'adaptive' : 'standard';
  const priceBuckets = buildPriceRevenueBuckets(session.items, session.excludedIds, priceScale);

  const top15 = [...active]
    .sort((a, b) => computeRevenue30d(b) - computeRevenue30d(a))
    .slice(0, 15)
    .map((it, idx) => {
      return `${idx + 1}. ${it.title} | Toko: ${it.shopName || '-'} | Harga: ${formatRp(it.price)} | Omzet/bln: ~${formatRp(computeRevenue30d(it))} | Terjual/bln: ~${computeMonthlySold(it)} | Rating: ${it.rating ?? '-'} | Umur: ${estimateAgeMonths(it)} bln`;
    })
    .join('\n');

  const ageLine = ageBuckets.filter((b) => b.count > 0).map((b) => `${b.label}: ${b.sharePct}% (${b.count} produk)`).join('; ');
  const priceLine = priceBuckets.filter((b) => b.count > 0).map((b) => `${b.label}: ${b.sharePct}% (${b.count} produk)`).join('; ');

  return [
    `Analisis riset pasar (${(session.marketplace || 'SHOPEE').toUpperCase()}) untuk kata kunci "${session.keyword}":`,
    '',
    `1. RINGKASAN 8 KPI PASAR (Skor Peluang ${kpis.opportunityScore}/100 - ${kpis.opportunityLabel}):`,
    `   - Estimasi Market Size (30 hari): ~${formatRp(kpis.marketSizeEst30d)}`,
    `   - Total Produk Dianalisa: ${kpis.totalAnalyzed} (dikecualikan: ${kpis.excludedCount})`,
    `   - Rentang Harga: ${formatRp(kpis.minPrice)} - ${formatRp(kpis.maxPrice)} | Median: ${formatRp(kpis.medianPrice)}`,
    `   - Punya Penjualan 30 Hari: ${kpis.activeSales30dPct}% | Rating Rata-rata: ${kpis.avgRating ?? '-'}`,
    `   - Rentang Umur Listing: ${kpis.ageRangeLabel} | Toko Berbeda: ${kpis.uniqueShopCount}`,
    '',
    `2. DISTRIBUSI UMUR LISTING: ${ageLine || '-'}`,
    `3. DISTRIBUSI RENTANG HARGA: ${priceLine || '-'}`,
    '',
    `4. TOP ${Math.min(15, active.length)} PRODUK TERATAS:`,
    top15 || '(Belum ada produk)',
    '',
    'Berikan rekomendasi taktis: (a) titik harga masuk paling realistis, (b) celah varian atau diferensiasi untuk mengalahkan kompetitor, dan (c) risiko persaingan yang harus diantisipasi.'
  ].join('\n');
}

/**
 * Simulator Margin Bersih, Laba per Unit, dan Break-Even ROAS deterministik
 * (0 panggilan API, selaras dengan `extension/shared/seller-calculator.js`).
 * @param input - Parameter harga jual, HPP, biaya admin/promo, kemasan, dan target margin.
 * @param marketMedianPrice - Harga median pasar pembanding (opsional) untuk hitung deviasi.
 * @returns Rincian total biaya langsung, laba kontribusi, margin %, BE-ROAS, dan status kesehatan.
 */
export function calculateMarginAndRoas(
  input: MarginSimulationInput,
  marketMedianPrice?: number | null
): MarginSimulationResult {
  const sellingPrice = Math.max(0, Number(input.sellingPrice) || 0);
  const cogs = Math.max(0, Number(input.cogs) || 0);
  const adminFeePct = Math.max(0, Math.min(50, Number(input.adminFeePct) || 0));
  const promoFeePct = Math.max(0, Math.min(50, Number(input.promoFeePct) || 0));
  const packagingCost = Math.max(0, Number(input.packagingCost) || 0);
  const otherCost = Math.max(0, Number(input.otherCost) || 0);
  const targetProfitMarginPct = Math.max(0, Math.min(80, Number(input.targetProfitMarginPct) || 0));

  const totalFeePct = Math.round((adminFeePct + promoFeePct) * 100) / 100;
  const totalPlatformFee = Math.round(sellingPrice * (totalFeePct / 100));
  const totalDirectCost = Math.round(cogs + totalPlatformFee + packagingCost + otherCost);
  const netContribution = Math.round(sellingPrice - totalDirectCost);
  const netMarginPct = sellingPrice > 0 ? Math.round((netContribution / sellingPrice) * 1000) / 10 : 0;

  const breakEvenRoas = sellingPrice > 0 && netContribution > 0
    ? Math.round((sellingPrice / netContribution) * 100) / 100
    : null;

  const maxCpaIdr = Math.max(0, netContribution);
  const targetProfitIdr = Math.round(sellingPrice * (targetProfitMarginPct / 100));
  const adBudgetAfterTargetIdr = Math.max(0, netContribution - targetProfitIdr);
  const targetRoas = sellingPrice > 0 && adBudgetAfterTargetIdr > 0
    ? Math.round((sellingPrice / adBudgetAfterTargetIdr) * 100) / 100
    : null;

  let healthStatus: MarginSimulationResult['healthStatus'] = 'INVALID';
  let healthNote = 'Masukkan harga jual dan HPP yang valid untuk menghitung margin.';
  if (sellingPrice > 0) {
    if (netContribution <= 0) {
      healthStatus = 'RUGI';
      healthNote = 'Harga jual tidak menutup HPP dan biaya marketplace. Naikkan harga atau turunkan HPP.';
    } else if (netMarginPct < 15) {
      healthStatus = 'TIPIS';
      healthNote = 'Margin di bawah 15% rentan tergerus biaya iklan. Perlu efisiensi biaya atau bundling.';
    } else {
      healthStatus = 'SEHAT';
      healthNote = 'Margin bersih sehat dan memiliki ruang anggaran iklan yang terukur.';
    }
  }

  let vsMedianPct: number | null = null;
  let vsMedianLabel = 'Belum ada referensi median pasar';
  if (marketMedianPrice && marketMedianPrice > 0 && sellingPrice > 0) {
    vsMedianPct = Math.round(((sellingPrice - marketMedianPrice) / marketMedianPrice) * 100);
    if (vsMedianPct < -10) {
      vsMedianLabel = `${Math.abs(vsMedianPct)}% lebih murah dari Median Pasar (${formatRp(marketMedianPrice)})`;
    } else if (vsMedianPct > 15) {
      vsMedianLabel = `${vsMedianPct}% di atas Median Pasar (${formatRp(marketMedianPrice)}) - butuh diferensiasi kuat`;
    } else {
      vsMedianLabel = `Selaras dengan Median Pasar (${formatRp(marketMedianPrice)}, selisih ${vsMedianPct >= 0 ? '+' : ''}${vsMedianPct}%)`;
    }
  }

  return {
    sellingPrice,
    totalFeePct,
    totalPlatformFee,
    totalDirectCost,
    netContribution,
    netMarginPct,
    breakEvenRoas,
    targetRoas,
    maxCpaIdr,
    healthStatus,
    healthNote,
    vsMedianPct,
    vsMedianLabel
  };
}

const PAIN_RULES = [
  {
    category: 'tidak_sesuai_spek',
    label: 'Varian / Spesifikasi Tidak Sesuai',
    keywords: ['tidak sesuai', 'gak sesuai', 'nggak sesuai', 'beda', 'salah kirim', 'salah varian', 'salah warna', 'salah ukuran', 'kurang lengkap']
  },
  {
    category: 'cacat_fisik',
    label: 'Cacat Fisik / Barang Rusak',
    keywords: ['rusak', 'pecah', 'penyok', 'retak', 'patah', 'lecet', 'robek', 'cacat', 'bocor', 'mati total', 'error']
  },
  {
    category: 'kemasan_pengiriman',
    label: 'Kemasan Tipis / Kendala Pengiriman',
    keywords: ['packing', 'kemasan', 'bubble wrap', 'kardus rusak', 'lama kirim', 'telat', 'dus penyok', 'hanya plastik']
  },
  {
    category: 'kualitas_bahan',
    label: 'Kualitas Material Di Bawah Ekspektasi',
    keywords: ['tipis', 'ringkih', 'panas', 'lemot', 'berisik', 'bau', 'ambles', 'cepat rusak', 'kurang bagus', 'jelek', 'tidak awet']
  },
  {
    category: 'layanan_garansi',
    label: 'Respon Penjual / Klaim Garansi Sulit',
    keywords: ['slow respon', 'tidak dibalas', 'susah klaim', 'garansi tidak', 'retur ditolak', 'komplain']
  }
];

export function analyzeVariantComplaintsDeterministic(
  reviews: Array<{ text: string; rating?: number; starRating?: number; variant?: string | null }>
): VariantComplaintReport {
  const list = Array.isArray(reviews) ? reviews : [];
  const variantMap = new Map<
    string,
    {
      variantName: string;
      totalCount: number;
      lowStarCount: number;
      ratingSum: number;
      painMap: Map<string, { category: string; label: string; count: number }>;
      sampleQuotes: string[];
    }
  >();
  const globalPain = new Map<string, { category: string; label: string; count: number }>();
  let lowStarTotal = 0;

  for (const rev of list) {
    const text = String(rev?.text || '').trim();
    if (!text) continue;
    const rating = Math.min(5, Math.max(1, Math.round(Number(rev.starRating ?? rev.rating ?? 5) || 5)));
    const isLow = rating <= 2;
    if (isLow) lowStarTotal += 1;

    const varMatch = text.match(/(?:variasi|varian|variant)\s*:\s*([^\n|•]+)/i);
    const vName = String(rev.variant || varMatch?.[1] || 'Varian Umum')
      .replace(/^(?:variasi|varian|variant)\s*:\s*/i, '')
      .trim()
      .slice(0, 48) || 'Varian Umum';
    const vKey = vName.toLowerCase();

    if (!variantMap.has(vKey)) {
      variantMap.set(vKey, {
        variantName: vName,
        totalCount: 0,
        lowStarCount: 0,
        ratingSum: 0,
        painMap: new Map(),
        sampleQuotes: []
      });
    }
    const bucket = variantMap.get(vKey)!;
    bucket.totalCount += 1;
    bucket.ratingSum += rating;
    if (isLow) {
      bucket.lowStarCount += 1;
      if (bucket.sampleQuotes.length < 3) bucket.sampleQuotes.push(text.slice(0, 140));
    }

    if (rating <= 3) {
      const lower = text.toLowerCase();
      const matched = PAIN_RULES.filter((r) => r.keywords.some((kw) => lower.includes(kw)));
      const effective = matched.length > 0
        ? matched
        : isLow
          ? [{ category: 'keluhan_umum', label: 'Keluhan Umum Pembeli' }]
          : [];
      for (const rule of effective) {
        const prev = bucket.painMap.get(rule.category) || { category: rule.category, label: rule.label, count: 0 };
        prev.count += 1;
        bucket.painMap.set(rule.category, prev);

        const gPrev = globalPain.get(rule.category) || { category: rule.category, label: rule.label, count: 0 };
        gPrev.count += 1;
        globalPain.set(rule.category, gPrev);
      }
    }
  }

  const variants = Array.from(variantMap.values())
    .map((v) => ({
      variantName: v.variantName,
      totalCount: v.totalCount,
      lowStarCount: v.lowStarCount,
      avgRating: Number((v.ratingSum / Math.max(1, v.totalCount)).toFixed(2)),
      topPainPoints: Array.from(v.painMap.values()).sort((a, b) => b.count - a.count).slice(0, 4),
      sampleQuotes: v.sampleQuotes
    }))
    .sort((a, b) => b.lowStarCount - a.lowStarCount || b.totalCount - a.totalCount);

  const topWeaknesses = Array.from(globalPain.values()).sort((a, b) => b.count - a.count).slice(0, 5);

  return {
    totalReviews: list.length,
    lowStarTotal,
    variants,
    topWeaknesses
  };
}

export interface ShopPerformanceSummary {
  avgPrice: number;
  avgMonthlyRevenuePerProduct: number;
  dominantPriceBand: string;
  dominantCategory: string;
  complaintCount: number;
}

export function computeShopPerformanceSummary(shop: {
  estMonthlyRevenueIdr?: number;
  topProducts?: Array<{ price?: number; monthlyRevenueEst?: number }>;
  priceDistribution?: Array<{ label: string; count: number; revenue30d: number }>;
  categoryDistribution?: Array<{ category: string; count: number; sharePct: number }>;
  lowStarComplaints?: Array<unknown>;
}): ShopPerformanceSummary {
  const prods = Array.isArray(shop.topProducts) ? shop.topProducts : [];
  const prices = prods.map((p) => Number(p.price) || 0).filter((p) => p > 0);
  const avgPrice = prices.length > 0 ? Math.round(prices.reduce((a, b) => a + b, 0) / prices.length) : 0;
  const avgMonthlyRevenuePerProduct = prods.length > 0
    ? Math.round((Number(shop.estMonthlyRevenueIdr) || prods.reduce((a, p) => a + (Number(p.monthlyRevenueEst) || 0), 0)) / prods.length)
    : 0;
  const topBand = [...(shop.priceDistribution || [])].sort((a, b) => (b.revenue30d || 0) - (a.revenue30d || 0))[0];
  const topCat = [...(shop.categoryDistribution || [])].sort((a, b) => (b.count || 0) - (a.count || 0))[0];

  return {
    avgPrice,
    avgMonthlyRevenuePerProduct,
    dominantPriceBand: topBand?.count ? topBand.label : '-',
    dominantCategory: topCat?.category || 'Campuran',
    complaintCount: Array.isArray(shop.lowStarComplaints) ? shop.lowStarComplaints.length : 0
  };
}

export interface CrossMarketArbitrageSummary {
  lowestPrice: number;
  medianPrice: number;
  highestPrice: number;
  spreadPct: number;
}

export function computeCrossMarketArbitrageSummary(
  items: Array<{ price?: number | null }>
): CrossMarketArbitrageSummary {
  const prices = items
    .map((i) => Number(i.price))
    .filter((p) => Number.isFinite(p) && p > 0)
    .sort((a, b) => a - b);

  if (prices.length === 0) {
    return { lowestPrice: 0, medianPrice: 0, highestPrice: 0, spreadPct: 0 };
  }
  const mid = Math.floor(prices.length / 2);
  const medianPrice = prices.length % 2 === 1
    ? prices[mid]
    : Math.round((prices[mid - 1] + prices[mid]) / 2);
  const lowestPrice = prices[0];
  const highestPrice = prices[prices.length - 1];
  const spreadPct = lowestPrice > 0 ? Math.round(((highestPrice - lowestPrice) / lowestPrice) * 100) : 0;

  return { lowestPrice, medianPrice, highestPrice, spreadPct };
}

export type SellerRiskFlag = 'MONOPOLI_MALL' | 'PERANG_HARGA' | 'MARGIN_TIPIS' | 'DATA_HPP_ESTIMASI';

export interface SellerVerdictResult {
  verdict: 'GO' | 'CAUTION' | 'SKIP';
  score: number;
  reasons: string[];
  riskFlags: SellerRiskFlag[];
  unitEconomics: {
    sellingPrice: number;
    hpp: number;
    feePct: number;
    netProfitIdr: number;
    netMarginPct: number;
    breakEvenRoas: number;
    estMonthlyProfitIdr: number;
  };
}

export function evaluateSellerProductVerdict(
  product: Partial<WebSellerProjectProduct> & { price: number; marketplace?: string },
  context?: { marketOfficialSharePct?: number | null; marketMinPrice?: number | null }
): SellerVerdictResult {
  const sellingPrice = Math.max(0, Math.round(Number(product.price) || 0));
  const mktKey = (['shopee', 'tokopedia', 'lazada', 'blibli'].includes(String(product.marketplace || '').toLowerCase())
    ? String(product.marketplace).toLowerCase()
    : 'shopee') as 'shopee' | 'tokopedia' | 'lazada' | 'blibli';
  const preset = MARKETPLACE_FEE_PRESETS[mktKey];
  const adminFeePct = preset?.adminFeePct ?? 6.5;
  const promoFeePct = preset?.promoFeePct ?? 0;
  const feePct = Math.round((adminFeePct + promoFeePct) * 100) / 100;

  const hasExplicitHpp = typeof product.cogsEstimate === 'number' && Number.isFinite(product.cogsEstimate) && product.cogsEstimate > 0;
  const hpp = hasExplicitHpp ? Math.round(Number(product.cogsEstimate)) : Math.round(sellingPrice * 0.55);
  const econ = calculateMarginAndRoas({
    marketplace: mktKey,
    sellingPrice,
    cogs: hpp,
    adminFeePct,
    promoFeePct,
    packagingCost: 1500,
    otherCost: 0,
    targetProfitMarginPct: 20
  });

  const estMonthlySold = Math.max(1, Number(product.monthlySoldEst) || Number(product.soldCount) || 1);
  const estMonthlyProfitIdr = Math.round(econ.netContribution * estMonthlySold);
  const breakEvenRoasVal = econ.breakEvenRoas ?? 0;
  const riskFlags: SellerRiskFlag[] = [];
  const reasons: string[] = [];

  if (!hasExplicitHpp) {
    riskFlags.push('DATA_HPP_ESTIMASI');
    reasons.push('HPP belum diisi, memakai estimasi 55% harga jual');
  }
  if (econ.netMarginPct < 15 || econ.netContribution <= 0) {
    riskFlags.push('MARGIN_TIPIS');
    reasons.push(`Margin bersih tipis (${econ.netMarginPct}%)`);
  }
  const offShare = Number(context?.marketOfficialSharePct ?? 0);
  if (offShare >= 45 || (product.isOfficial && offShare >= 35)) {
    riskFlags.push('MONOPOLI_MALL');
    reasons.push('Dominasi toko Official / Mall tergolong tinggi di ceruk ini');
  }
  const marketMin = Number(context?.marketMinPrice ?? 0);
  if (marketMin > 0 && sellingPrice > 0 && marketMin < sellingPrice * 0.65) {
    riskFlags.push('PERANG_HARGA');
    reasons.push('Harga terendah pasar jauh di bawah harga produk ini (>35% lebih murah)');
  }

  let score = 50;
  if (econ.netMarginPct >= 28) score += 26;
  else if (econ.netMarginPct >= 18) score += 14;
  else if (econ.netMarginPct < 10) score -= 22;

  const rev = Number(product.monthlyRevenueEst) || sellingPrice * estMonthlySold;
  if (rev >= 15_000_000) score += 16;
  else if (rev >= 5_000_000) score += 8;
  else if (rev < 1_000_000) score -= 12;

  if (Number(product.rating || 0) >= 4.7) score += 6;
  else if (Number(product.rating || 0) > 0 && Number(product.rating || 0) < 4.3) score -= 10;

  if (riskFlags.includes('MONOPOLI_MALL')) score -= 12;
  if (riskFlags.includes('PERANG_HARGA')) score -= 10;
  if (riskFlags.includes('DATA_HPP_ESTIMASI')) score -= 4;

  score = Math.max(0, Math.min(100, Math.round(score)));
  const verdict: 'GO' | 'CAUTION' | 'SKIP' =
    econ.netContribution <= 0 || score < 42
      ? 'SKIP'
      : score >= 68 && !riskFlags.includes('MARGIN_TIPIS')
        ? 'GO'
        : 'CAUTION';

  if (reasons.length === 0) {
    reasons.push(`Margin bersih ${econ.netMarginPct}% dengan Break-Even ROAS ${breakEvenRoasVal}x`);
  }

  return {
    verdict,
    score,
    reasons,
    riskFlags,
    unitEconomics: {
      sellingPrice,
      hpp,
      feePct,
      netProfitIdr: econ.netContribution,
      netMarginPct: econ.netMarginPct,
      breakEvenRoas: breakEvenRoasVal,
      estMonthlyProfitIdr
    }
  };
}

export interface VariantDemandComplaintItem {
  variant: string;
  demandSignals: number;
  complaintSignals: number;
  sentimentRatioPct: number;
  topPraises: string[];
  topComplaints: string[];
}

export interface VariantDemandComplaintSummary {
  variants: VariantDemandComplaintItem[];
  totalPositive: number;
  totalComplaints: number;
  summary: string;
}

export function analyzeVariantDemandAndComplaints(
  positiveReviews: Array<{ text?: string; starRating?: number; rating?: number; variant?: string | null }> = [],
  lowStarReviews: Array<{ text?: string; starRating?: number; rating?: number; variant?: string | null }> = []
): VariantDemandComplaintSummary {
  const buckets = new Map<string, { demand: number; complaint: number; praises: string[]; complaints: string[] }>();
  const ensureBucket = (rawVar?: string | null) => {
    const key = String(rawVar || 'Umum').trim() || 'Umum';
    if (!buckets.has(key)) {
      buckets.set(key, { demand: 0, complaint: 0, praises: [], complaints: [] });
    }
    return buckets.get(key)!;
  };

  for (const r of positiveReviews || []) {
    if (!r) continue;
    const b = ensureBucket(r.variant);
    b.demand += 1;
    const txt = String(r.text || '').trim();
    if (txt && b.praises.length < 3) b.praises.push(txt.slice(0, 120));
  }
  for (const r of lowStarReviews || []) {
    if (!r) continue;
    const b = ensureBucket(r.variant);
    b.complaint += 1;
    const txt = String(r.text || '').trim();
    if (txt && b.complaints.length < 3) b.complaints.push(txt.slice(0, 120));
  }

  const variants: VariantDemandComplaintItem[] = Array.from(buckets.entries())
    .map(([variant, b]) => {
      const total = b.demand + b.complaint;
      const sentimentRatioPct = total > 0 ? Math.round((b.demand / total) * 100) : 50;
      return {
        variant,
        demandSignals: b.demand,
        complaintSignals: b.complaint,
        sentimentRatioPct,
        topPraises: b.praises,
        topComplaints: b.complaints
      };
    })
    .sort((a, b) => (b.demandSignals + b.complaintSignals) - (a.demandSignals + a.complaintSignals));

  const totalPositive = (positiveReviews || []).length;
  const totalComplaints = (lowStarReviews || []).length;
  const topReq = variants[0];
  const summary = variants.length > 0
    ? `Varian paling disorot: ${topReq.variant} (${topReq.demandSignals} sinyal minat vs ${topReq.complaintSignals} keluhan).`
    : 'Belum ada ulasan bervarian untuk dibandingkan.';

  return { variants, totalPositive, totalComplaints, summary };
}

export interface ProductCrossMarketSpreadResult {
  minPrice: number;
  maxPrice: number;
  medianPrice: number;
  spreadPct: number;
  position: 'TERMURAH' | 'KOMPETITIF' | 'PREMIUM';
  offersCount: number;
  marketplaces: string[];
}

export function computeProductCrossMarketSpread(
  productPrice: number,
  offers: Array<{ price?: number | null; marketplace?: string }>
): ProductCrossMarketSpreadResult {
  const valid = (offers || []).filter((o) => Number(o.price) >= 1000);
  const arb = computeCrossMarketArbitrageSummary(valid);
  const marketplaces = Array.from(new Set(valid.map((o) => String(o.marketplace || '').toLowerCase()).filter(Boolean)));

  let position: 'TERMURAH' | 'KOMPETITIF' | 'PREMIUM' = 'KOMPETITIF';
  if (arb.lowestPrice > 0 && productPrice <= arb.lowestPrice * 1.03) {
    position = 'TERMURAH';
  } else if (arb.medianPrice > 0 && productPrice >= arb.medianPrice * 1.15) {
    position = 'PREMIUM';
  }

  return {
    minPrice: arb.lowestPrice,
    maxPrice: arb.highestPrice,
    medianPrice: arb.medianPrice,
    spreadPct: arb.spreadPct,
    position,
    offersCount: valid.length,
    marketplaces
  };
}

export interface SnapshotDiffRow {
  itemKey: string;
  title: string;
  marketplace: string;
  currentRank: number;
  previousRank: number | null;
  rankChange: number | null;
  status: 'NAIK' | 'TURUN' | 'BARU' | 'TETAP';
  currentPrice: number;
  priceDeltaIdr: number;
  priceDeltaPct: number;
  currentSold: number;
  soldDelta: number;
  isRisingStar: boolean;
  productUrl?: string;
}

export interface KeywordSnapshotDiffResult {
  revenueDeltaIdr: number;
  revenueDeltaPct: number;
  medianPriceDeltaIdr: number;
  medianPriceDeltaPct: number;
  soldDelta: number;
  soldDeltaPct: number;
  totalProductsDelta: number;
  officialShareDeltaPp: number;
  rows: SnapshotDiffRow[];
  risingStarsCount: number;
}

export function computeKeywordSnapshotDiff(
  current: KeywordHistorySnapshot,
  previous: KeywordHistorySnapshot
): KeywordSnapshotDiffResult {
  const prevRevBase = Math.max(1, Number(previous.estMonthlyRevenueIdr) || 0);
  const prevPriceBase = Math.max(1, Number(previous.medianPrice) || 0);
  const prevSoldBase = Math.max(1, Number(previous.estMonthlySold) || 0);

  const revenueDeltaIdr = (Number(current.estMonthlyRevenueIdr) || 0) - (Number(previous.estMonthlyRevenueIdr) || 0);
  const medianPriceDeltaIdr = (Number(current.medianPrice) || 0) - (Number(previous.medianPrice) || 0);
  const soldDelta = (Number(current.estMonthlySold) || 0) - (Number(previous.estMonthlySold) || 0);

  const prevMap = new Map<string, { rank: number; price: number; sold: number }>();
  for (const item of previous.topItems || []) {
    prevMap.set(item.itemKey, { rank: item.rank, price: item.price, sold: item.sold });
  }

  const rows: SnapshotDiffRow[] = (current.topItems || []).slice(0, 20).map((item) => {
    const prev = prevMap.get(item.itemKey);
    if (!prev) {
      return {
        itemKey: item.itemKey,
        title: item.title,
        marketplace: item.marketplace,
        currentRank: item.rank,
        previousRank: null,
        rankChange: null,
        status: 'BARU',
        currentPrice: item.price,
        priceDeltaIdr: 0,
        priceDeltaPct: 0,
        currentSold: item.sold,
        soldDelta: item.sold,
        isRisingStar: item.rank <= 10 || item.sold >= 100,
        productUrl: item.productUrl
      };
    }
    const rankChange = prev.rank - item.rank;
    const priceDeltaIdr = item.price - prev.price;
    const priceDeltaPct = prev.price > 0 ? Math.round((priceDeltaIdr / prev.price) * 1000) / 10 : 0;
    const itemSoldDelta = item.sold - prev.sold;
    const status: SnapshotDiffRow['status'] = rankChange > 0 ? 'NAIK' : rankChange < 0 ? 'TURUN' : 'TETAP';
    const isRisingStar = rankChange >= 2 || (prev.sold > 0 && itemSoldDelta / prev.sold >= 0.15);

    return {
      itemKey: item.itemKey,
      title: item.title,
      marketplace: item.marketplace,
      currentRank: item.rank,
      previousRank: prev.rank,
      rankChange,
      status,
      currentPrice: item.price,
      priceDeltaIdr,
      priceDeltaPct,
      currentSold: item.sold,
      soldDelta: itemSoldDelta,
      isRisingStar,
      productUrl: item.productUrl
    };
  });

  return {
    revenueDeltaIdr,
    revenueDeltaPct: Math.round((revenueDeltaIdr / prevRevBase) * 1000) / 10,
    medianPriceDeltaIdr,
    medianPriceDeltaPct: Math.round((medianPriceDeltaIdr / prevPriceBase) * 1000) / 10,
    soldDelta,
    soldDeltaPct: Math.round((soldDelta / prevSoldBase) * 1000) / 10,
    totalProductsDelta: (Number(current.totalProducts) || 0) - (Number(previous.totalProducts) || 0),
    officialShareDeltaPp: Math.round(((Number(current.officialSharePct) || 0) - (Number(previous.officialSharePct) || 0)) * 10) / 10,
    rows,
    risingStarsCount: rows.filter((r) => r.isRisingStar).length
  };
}

export interface ShopSnapshotDiffResult {
  revenueDeltaIdr: number;
  revenueDeltaPct: number;
  avgPriceDeltaIdr: number;
  avgPriceDeltaPct: number;
  soldDelta: number;
  soldDeltaPct: number;
  activeProductsDelta: number;
  rows: SnapshotDiffRow[];
  risingStarsCount: number;
}

export function computeShopSnapshotDiff(
  current: ShopHistorySnapshot,
  previous: ShopHistorySnapshot
): ShopSnapshotDiffResult {
  const prevRevBase = Math.max(1, Number(previous.estMonthlyRevenueIdr) || 0);
  const prevPriceBase = Math.max(1, Number(previous.avgPrice) || 0);
  const prevSoldBase = Math.max(1, Number(previous.estMonthlySold) || 0);

  const revenueDeltaIdr = (Number(current.estMonthlyRevenueIdr) || 0) - (Number(previous.estMonthlyRevenueIdr) || 0);
  const avgPriceDeltaIdr = (Number(current.avgPrice) || 0) - (Number(previous.avgPrice) || 0);
  const soldDelta = (Number(current.estMonthlySold) || 0) - (Number(previous.estMonthlySold) || 0);

  const prevMap = new Map<string, { rank: number; price: number; sold: number }>();
  for (const item of previous.topItems || []) {
    prevMap.set(item.itemKey, { rank: item.rank, price: item.price, sold: item.sold });
  }

  const rows: SnapshotDiffRow[] = (current.topItems || []).slice(0, 20).map((item) => {
    const prev = prevMap.get(item.itemKey);
    if (!prev) {
      return {
        itemKey: item.itemKey,
        title: item.title,
        marketplace: current.marketplace,
        currentRank: item.rank,
        previousRank: null,
        rankChange: null,
        status: 'BARU',
        currentPrice: item.price,
        priceDeltaIdr: 0,
        priceDeltaPct: 0,
        currentSold: item.sold,
        soldDelta: item.sold,
        isRisingStar: item.rank <= 5 || item.sold >= 100,
        productUrl: item.productUrl
      };
    }
    const rankChange = prev.rank - item.rank;
    const priceDeltaIdr = item.price - prev.price;
    const priceDeltaPct = prev.price > 0 ? Math.round((priceDeltaIdr / prev.price) * 1000) / 10 : 0;
    const itemSoldDelta = item.sold - prev.sold;
    const status: SnapshotDiffRow['status'] = rankChange > 0 ? 'NAIK' : rankChange < 0 ? 'TURUN' : 'TETAP';
    const isRisingStar = rankChange >= 2 || (prev.sold > 0 && itemSoldDelta / prev.sold >= 0.15);

    return {
      itemKey: item.itemKey,
      title: item.title,
      marketplace: current.marketplace,
      currentRank: item.rank,
      previousRank: prev.rank,
      rankChange,
      status,
      currentPrice: item.price,
      priceDeltaIdr,
      priceDeltaPct,
      currentSold: item.sold,
      soldDelta: itemSoldDelta,
      isRisingStar,
      productUrl: item.productUrl
    };
  });

  return {
    revenueDeltaIdr,
    revenueDeltaPct: Math.round((revenueDeltaIdr / prevRevBase) * 1000) / 10,
    avgPriceDeltaIdr,
    avgPriceDeltaPct: Math.round((avgPriceDeltaIdr / prevPriceBase) * 1000) / 10,
    soldDelta,
    soldDeltaPct: Math.round((soldDelta / prevSoldBase) * 1000) / 10,
    activeProductsDelta: (Number(current.totalActiveProducts) || 0) - (Number(previous.totalActiveProducts) || 0),
    rows,
    risingStarsCount: rows.filter((r) => r.isRisingStar).length
  };
}

export interface HistoricalTrendPoint {
  dateLabel: string;
  capturedAt: string;
  estMonthlyRevenueIdr: number;
  priceIndicatorIdr: number;
  estMonthlySold: number;
}

export function buildHistoricalTrendSeries(
  snapshots: Array<KeywordHistorySnapshot | ShopHistorySnapshot>
): HistoricalTrendPoint[] {
  return [...(snapshots || [])]
    .sort((a, b) => String(a.capturedAt || '').localeCompare(String(b.capturedAt || '')))
    .map((snap) => {
      const dt = new Date(snap.capturedAt);
      const dateLabel = Number.isFinite(dt.getTime())
        ? dt.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' })
        : String(snap.capturedAt).slice(0, 10);
      const priceIndicatorIdr = 'medianPrice' in snap ? snap.medianPrice : snap.avgPrice;
      return {
        dateLabel,
        capturedAt: snap.capturedAt,
        estMonthlyRevenueIdr: Number(snap.estMonthlyRevenueIdr) || 0,
        priceIndicatorIdr: Number(priceIndicatorIdr) || 0,
        estMonthlySold: Number(snap.estMonthlySold) || 0
      };
    });
}

export interface ShopOutOfStockOpportunity {
  id: string;
  url: string;
  title: string;
  marketplace: string;
  price: number;
  soldCount: number;
  monthlySoldEst: number;
  estLostMonthlyRevenueIdr: number;
  opportunityScore: number;
  imageUrl?: string | null;
}

/**
 * Mengekstrak SKU kompetitor yang stoknya habis (isOutOfStock) tetapi tetap memiliki
 * permintaan historis tinggi agar seller dapat langsung menargetkan demand yang kosong.
 */
export function extractOutOfStockOpportunities(
  shop: {
    marketplace?: string;
    topProducts?: Array<{
      id?: string;
      url?: string;
      marketplace?: string;
      title?: string;
      price?: number;
      soldCount?: number;
      monthlySoldEst?: number;
      monthlyRevenueEst?: number;
      rating?: number | null;
      isOutOfStock?: boolean;
      imageUrl?: string | null;
    }>;
  },
  thresholdSold = 30
): ShopOutOfStockOpportunity[] {
  const prods = Array.isArray(shop?.topProducts) ? shop.topProducts : [];
  return prods
    .filter((p) => Boolean(p?.isOutOfStock) && (Number(p?.soldCount) || 0) >= thresholdSold)
    .map((p) => {
      const soldCount = Math.max(0, Number(p.soldCount) || 0);
      const monthlySoldEst = Math.max(1, Number(p.monthlySoldEst) || Math.round(soldCount / 8));
      const price = Math.max(0, Number(p.price) || 0);
      const estLostMonthlyRevenueIdr = Math.round(
        Number(p.monthlyRevenueEst) || price * monthlySoldEst
      );
      const demandPts = Math.min(60, Math.round(Math.log10(soldCount + 1) * 16));
      const revPts = Math.min(25, Math.round(estLostMonthlyRevenueIdr / 1_000_000) * 3);
      const ratingPts = (Number(p.rating) || 0) >= 4.7 ? 15 : 8;
      return {
        id: String(p.id || p.url || p.title || Math.random()),
        url: String(p.url || ''),
        title: String(p.title || 'Produk Stok Habis'),
        marketplace: String(p.marketplace || shop.marketplace || 'shopee'),
        price,
        soldCount,
        monthlySoldEst,
        estLostMonthlyRevenueIdr,
        opportunityScore: Math.min(99, demandPts + revPts + ratingPts),
        imageUrl: p.imageUrl || null
      };
    })
    .sort((a, b) => b.monthlySoldEst - a.monthlySoldEst || b.soldCount - a.soldCount);
}

export interface LocalStoreMirrorMatch {
  marketplace: string;
  matched: boolean;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  shopName: string | null;
  shopUrl: string | null;
  avgPrice: number | null;
  priceDiffPct: number | null;
  catalogGaps: Array<{
    title: string;
    availableOn: string;
    missingOn: string;
    estPrice: number;
    reason: string;
  }>;
}

function normalizeStoreBrandTokens(nameOrSlug: string): string[] {
  const stopWords = new Set(['official', 'store', 'shop', 'id', 'indonesia', 'mall', 'mart', 'jakarta', 'bandung', 'surabaya']);
  return String(nameOrSlug || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !stopWords.has(w));
}

function normalizeTitleFingerprint(title: string): string {
  return String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3)
    .slice(0, 4)
    .join(' ');
}

/**
 * Layer 1 Cross-Platform Store Mirroring (0 API call):
 * Mencocokkan nama toko & slug antar snapshot yang sudah tersimpan di 4 marketplace.
 */
export function matchLocalCrossPlatformStores(
  targetShop: {
    id?: string;
    marketplace: string;
    shopSlug?: string;
    shopName: string;
    shopUrl?: string;
    topProducts?: Array<{ title?: string; price?: number; soldCount?: number; url?: string }>;
  },
  allShops: Array<{
    id?: string;
    marketplace: string;
    shopSlug?: string;
    shopName: string;
    shopUrl?: string;
    topProducts?: Array<{ title?: string; price?: number; soldCount?: number; url?: string }>;
  }>
): LocalStoreMirrorMatch[] {
  const markets = ['shopee', 'tokopedia', 'lazada', 'blibli'];
  const targetTokens = normalizeStoreBrandTokens(`${targetShop.shopName} ${targetShop.shopSlug || ''}`);
  const targetPrices = (targetShop.topProducts || []).map((p) => Number(p.price) || 0).filter((n) => n > 0);
  const targetAvgPrice = targetPrices.length > 0
    ? Math.round(targetPrices.reduce((a, b) => a + b, 0) / targetPrices.length)
    : 0;
  const targetTitleKeys = new Set(
    (targetShop.topProducts || []).map((p) => normalizeTitleFingerprint(p.title || '')).filter(Boolean)
  );

  return markets.map((mkt) => {
    if (mkt === targetShop.marketplace) {
      return {
        marketplace: mkt,
        matched: true,
        confidence: 'HIGH',
        shopName: targetShop.shopName,
        shopUrl: targetShop.shopUrl || null,
        avgPrice: targetAvgPrice || null,
        priceDiffPct: 0,
        catalogGaps: []
      };
    }

    let bestCandidate: typeof allShops[number] | null = null;
    let bestOverlap = 0;

    for (const candidate of allShops || []) {
      if (!candidate || candidate.marketplace !== mkt) continue;
      const candTokens = normalizeStoreBrandTokens(`${candidate.shopName} ${candidate.shopSlug || ''}`);
      if (candTokens.length === 0 || targetTokens.length === 0) continue;
      const candSet = new Set(candTokens);
      let overlap = 0;
      for (const tok of targetTokens) {
        if (candSet.has(tok)) overlap += 1;
      }
      const ratio = overlap / Math.max(1, Math.min(targetTokens.length, candTokens.length));
      if (ratio > bestOverlap && ratio >= 0.5) {
        bestOverlap = ratio;
        bestCandidate = candidate;
      }
    }

    if (!bestCandidate) {
      return {
        marketplace: mkt,
        matched: false,
        confidence: 'LOW',
        shopName: null,
        shopUrl: null,
        avgPrice: null,
        priceDiffPct: null,
        catalogGaps: []
      };
    }

    const candPrices = (bestCandidate.topProducts || []).map((p) => Number(p.price) || 0).filter((n) => n > 0);
    const candAvgPrice = candPrices.length > 0
      ? Math.round(candPrices.reduce((a, b) => a + b, 0) / candPrices.length)
      : null;
    const priceDiffPct = candAvgPrice && targetAvgPrice > 0
      ? Math.round(((candAvgPrice - targetAvgPrice) / targetAvgPrice) * 1000) / 10
      : null;

    const candTitleKeys = new Set(
      (bestCandidate.topProducts || []).map((p) => normalizeTitleFingerprint(p.title || '')).filter(Boolean)
    );
    const gaps: LocalStoreMirrorMatch['catalogGaps'] = [];
    for (const srcProd of (targetShop.topProducts || []).slice(0, 6)) {
      const fp = normalizeTitleFingerprint(srcProd.title || '');
      if (fp && !candTitleKeys.has(fp) && gaps.length < 3) {
        gaps.push({
          title: String(srcProd.title || ''),
          availableOn: targetShop.marketplace,
          missingOn: mkt,
          estPrice: Number(srcProd.price) || 0,
          reason: `Laku di ${targetShop.marketplace} namun belum ditemukan di toko cermin ${mkt}`
        });
      }
    }
    for (const candProd of (bestCandidate.topProducts || []).slice(0, 4)) {
      const fp = normalizeTitleFingerprint(candProd.title || '');
      if (fp && !targetTitleKeys.has(fp) && gaps.length < 4) {
        gaps.push({
          title: String(candProd.title || ''),
          availableOn: mkt,
          missingOn: targetShop.marketplace,
          estPrice: Number(candProd.price) || 0,
          reason: `Tersedia di ${mkt} namun belum dijual di toko ${targetShop.marketplace}`
        });
      }
    }

    return {
      marketplace: mkt,
      matched: true,
      confidence: bestOverlap >= 0.85 ? 'HIGH' : 'MEDIUM',
      shopName: bestCandidate.shopName,
      shopUrl: bestCandidate.shopUrl || null,
      avgPrice: candAvgPrice,
      priceDiffPct,
      catalogGaps: gaps
    };
  });
}

export interface StoreParetoHealthReport {
  paretoTop3Pct: number;
  paretoFlag: 'HIGH_DEPENDENCY' | 'BALANCED';
  healthScore: number;
  activeCount: number;
  outOfStockCount: number;
  outOfStockRatePct: number;
  top3Titles: string[];
  recommendedActions: string[];
}

/**
 * Menghitung ketergantungan Pareto Top-3 SKU, rasio stok habis (Out-of-Stock),
 * dan Skor Kesehatan Katalog Toko (15-99) beserta rekomendasi aksi taktis.
 * @param shop - Data ringkasan toko beserta daftar produk teratas dan keluhan bintang rendah.
 * @returns Laporan Pareto 80/20, skor kesehatan toko, dan rekomendasi strategis.
 */
export function analyzeStoreParetoAndHealth(shop: {
  rating?: number | null;
  totalActiveProducts?: number;
  outOfStockCount?: number;
  lowStarComplaints?: Array<unknown>;
  topProducts?: Array<{
    title?: string;
    price?: number;
    monthlySoldEst?: number;
    monthlyRevenueEst?: number;
    soldCount?: number;
    isOutOfStock?: boolean;
  }>;
}): StoreParetoHealthReport {
  const prods = Array.isArray(shop?.topProducts) ? shop.topProducts : [];
  const revenues = prods
    .map((p) => {
      const rev = Number(p.monthlyRevenueEst) || (Number(p.price) || 0) * Math.max(0, Number(p.monthlySoldEst) || Math.round((Number(p.soldCount) || 0) / 10));
      return {
        title: String(p.title || 'SKU'),
        rev: Math.max(0, rev),
        isOutOfStock: Boolean(p.isOutOfStock)
      };
    })
    .sort((a, b) => b.rev - a.rev);

  const totalRev = revenues.reduce((acc, item) => acc + item.rev, 0);
  const top3Rev = revenues.slice(0, 3).reduce((acc, item) => acc + item.rev, 0);
  const paretoTop3Pct = totalRev > 0 ? Math.min(100, Math.round((top3Rev / totalRev) * 1000) / 10) : 0;
  const paretoFlag: 'HIGH_DEPENDENCY' | 'BALANCED' = paretoTop3Pct > 75 ? 'HIGH_DEPENDENCY' : 'BALANCED';

  const activeCount = revenues.filter((r) => !r.isOutOfStock).length || Number(shop.totalActiveProducts) || prods.length;
  const detectedOos = prods.filter((p) => Boolean(p.isOutOfStock)).length;
  const outOfStockCount = Math.max(Number(shop.outOfStockCount) || 0, detectedOos);
  const totalWithOos = Math.max(1, activeCount + outOfStockCount);
  const outOfStockRatePct = Math.round((outOfStockCount / totalWithOos) * 1000) / 10;

  let score = 74;
  if (activeCount >= 50) score += 10;
  else if (activeCount >= 20) score += 5;
  else if (activeCount > 0 && activeCount < 10) score -= 8;

  if (paretoTop3Pct > 75) score -= 20;
  else if (paretoTop3Pct >= 60) score -= 8;
  else if (paretoTop3Pct > 0) score += 8;

  if (outOfStockRatePct >= 15) score -= 12;
  else if (outOfStockCount > 0) score -= 4;

  const rating = Number(shop?.rating) || 0;
  if (rating >= 4.8) score += 8;
  else if (rating > 0 && rating < 4.4) score -= 10;

  const complaintCount = Array.isArray(shop?.lowStarComplaints) ? shop.lowStarComplaints.length : 0;
  if (complaintCount >= 3) score -= 6;

  const healthScore = Math.max(15, Math.min(99, Math.round(score)));
  const recommendedActions: string[] = [];
  if (paretoFlag === 'HIGH_DEPENDENCY') {
    recommendedActions.push(
      `Ketergantungan tinggi (${paretoTop3Pct}% omzet bertumpu pada 3 SKU); kompetitor rentan jika Anda menyerang SKU jagoan ini atau meluncurkan bundling substitusi.`
    );
  } else {
    recommendedActions.push(
      `Distribusi katalog tergolong seimbang (Top-3 SKU menyumbang ${paretoTop3Pct}% omzet).`
    );
  }
  if (outOfStockCount > 0) {
    recommendedActions.push(
      `Ditemukan ${outOfStockCount} produk stok habis (${outOfStockRatePct}% katalog); segera bidik kata kunci produk habis bervolume tinggi.`
    );
  }

  return {
    paretoTop3Pct,
    paretoFlag,
    healthScore,
    activeCount,
    outOfStockCount,
    outOfStockRatePct,
    top3Titles: revenues.slice(0, 3).map((r) => r.title),
    recommendedActions
  };
}

export type PriceWarningStatus = 'OVERPRICED' | 'UNDERPRICED' | 'COMPETITIVE' | 'NO_MARKET_DATA';

export interface PricePositionEvaluation {
  priceStatus: PriceWarningStatus;
  diffPct: number;
  warningLabel: string;
  tone: 'danger' | 'warning' | 'healthy' | 'neutral';
  optimalPriceRange: { min: number; max: number };
}

/**
 * Mengevaluasi posisi harga jual terhadap median harga pasar untuk menghasilkan
 * lencana peringatan tegas (`OVERPRICED`, `UNDERPRICED`, `COMPETITIVE`, atau `NO_MARKET_DATA`).
 * @param sellingPrice - Rencana harga jual produk dalam Rupiah.
 * @param marketMedianPrice - Median harga pasar pembanding (null bila belum tersedia).
 * @param marketMinPrice - Harga terendah pasar (opsional) untuk rentang rekomendasi bawah.
 * @param marketMaxPrice - Harga tertinggi pasar (opsional) untuk rentang rekomendasi atas.
 * @returns Evaluasi status harga, selisih persen, label peringatan, dan rentang harga optimal.
 */
export function evaluatePricePosition(
  sellingPrice: number,
  marketMedianPrice: number | null,
  marketMinPrice?: number | null,
  marketMaxPrice?: number | null
): PricePositionEvaluation {
  const sell = Math.max(100, Math.round(Number(sellingPrice) || 0));
  const median = marketMedianPrice && Number(marketMedianPrice) > 0 ? Math.round(Number(marketMedianPrice)) : 0;

  if (!median) {
    return {
      priceStatus: 'NO_MARKET_DATA',
      diffPct: 0,
      warningLabel: 'BELUM ADA DATA HARGA PASAR PEMBANDING',
      tone: 'neutral',
      optimalPriceRange: {
        min: Math.round(sell * 0.9),
        max: Math.round(sell * 1.05)
      }
    };
  }

  const diffPct = Math.round(((sell - median) / median) * 100);
  const optimalMin =
    marketMinPrice && marketMinPrice > 0
      ? Math.max(Math.round(marketMinPrice), Math.round(median * 0.88))
      : Math.round(median * 0.9);
  const optimalMax =
    marketMaxPrice && marketMaxPrice > median
      ? Math.min(Math.round(marketMaxPrice), Math.round(median * 1.1))
      : Math.round(median * 1.1);

  if (diffPct > 15) {
    return {
      priceStatus: 'OVERPRICED',
      diffPct,
      warningLabel: `PERINGATAN: HARGA OVERPRICED (+${diffPct}% di atas pasar)`,
      tone: 'danger',
      optimalPriceRange: { min: optimalMin, max: Math.max(optimalMin, optimalMax) }
    };
  }

  if (diffPct < -15) {
    return {
      priceStatus: 'UNDERPRICED',
      diffPct,
      warningLabel: `PERINGATAN: HARGA TERLALU RENDAH (${diffPct}% di bawah pasar)`,
      tone: 'warning',
      optimalPriceRange: { min: optimalMin, max: Math.max(optimalMin, optimalMax) }
    };
  }

  return {
    priceStatus: 'COMPETITIVE',
    diffPct,
    warningLabel: 'HARGA KOMPETITIF & MARGIN SEHAT',
    tone: 'healthy',
    optimalPriceRange: { min: optimalMin, max: Math.max(optimalMin, optimalMax) }
  };
}

const RELEVANT_STOPWORDS = new Set([
  'dan', 'atau', 'yang', 'untuk', 'dengan', 'dari', 'di', 'ke', 'murah', 'promo',
  'terlaris', 'original', 'ori', 'new', 'baru', 'premium', 'official', 'store',
  'shop', 'sale', 'gratis', 'ongkir', 'cod', 'bisa', 'bayar', 'tempat', 'pcs', 'set'
]);

function extractProductTokens(text: string): string[] {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !RELEVANT_STOPWORDS.has(w));
}

/**
 * Mencari median harga pasar yang benar-benar relevan dengan produk user,
 * mencegah median kategori lain (mis. kursi Rp 1,7 jt) masuk ke produk hijab Rp 24 rb.
 */
export function findRelevantMarketMedian(
  productTitle: string,
  sellingPrice: number | null,
  sessions: Array<{
    keyword?: string;
    items?: Array<{ title?: string; price?: number }>;
  }>,
  shops: Array<{
    shopName?: string;
    topProducts?: Array<{ title?: string; price?: number }>;
  }> = []
): { medianPrice: number | null; matchedSource: string | null; sampleCount: number } {
  const tokens = extractProductTokens(productTitle);
  if (tokens.length === 0) {
    return { medianPrice: null, matchedSource: null, sampleCount: 0 };
  }

  const candidates: Array<{ score: number; label: string; prices: number[] }> = [];

  for (const s of sessions || []) {
    const kwTokens = new Set(extractProductTokens(s.keyword || ''));
    let kwOverlap = 0;
    for (const t of tokens) {
      if (kwTokens.has(t)) kwOverlap += 1;
    }

    const matchingItems = (s.items || []).filter((it) => {
      const p = Number(it.price) || 0;
      if (p < 1000) return false;
      const itemTokens = extractProductTokens(it.title || '');
      const overlap = tokens.filter((t) => itemTokens.includes(t)).length;
      return kwOverlap > 0 || overlap >= Math.min(2, tokens.length);
    });

    if (matchingItems.length === 0) continue;
    const prices = matchingItems
      .map((it) => Math.round(Number(it.price) || 0))
      .filter((p) => {
        if (p < 1000) return false;
        if (sellingPrice && sellingPrice >= 1000) {
          return p >= sellingPrice * 0.25 && p <= sellingPrice * 4;
        }
        return true;
      });
    if (prices.length === 0) continue;
    candidates.push({
      score: kwOverlap * 10 + prices.length,
      label: `Riset Pasar "${s.keyword || 'keyword'}"`,
      prices
    });
  }

  for (const sh of shops || []) {
    const matchingShopProds = (sh.topProducts || []).filter((p) => {
      const itemTokens = extractProductTokens(p.title || '');
      return tokens.filter((t) => itemTokens.includes(t)).length >= Math.min(2, tokens.length);
    });
    const prices = matchingShopProds
      .map((p) => Math.round(Number(p.price) || 0))
      .filter((p) => {
        if (p < 1000) return false;
        if (sellingPrice && sellingPrice >= 1000) {
          return p >= sellingPrice * 0.25 && p <= sellingPrice * 4;
        }
        return true;
      });
    if (prices.length > 0) {
      candidates.push({
        score: prices.length + 2,
        label: `Katalog Toko "${sh.shopName || 'kompetitor'}"`,
        prices
      });
    }
  }

  if (candidates.length === 0) {
    return { medianPrice: null, matchedSource: null, sampleCount: 0 };
  }

  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];
  const sortedPrices = [...best.prices].sort((a, b) => a - b);
  const mid = Math.floor(sortedPrices.length / 2);
  const medianPrice =
    sortedPrices.length % 2 === 1
      ? sortedPrices[mid]
      : Math.round((sortedPrices[mid - 1] + sortedPrices[mid]) / 2);

  return {
    medianPrice,
    matchedSource: best.label,
    sampleCount: sortedPrices.length
  };
}

export interface LaypersonMarketSubCard {
  id: 'market_size' | 'concentration' | 'new_listing' | 'price_spread';
  label: string;
  sublabel: string;
  benchmarkHint: string;
  valueText: string;
  score: number;
  barPct: number;
  status: 'green' | 'yellow' | 'red';
}

export interface LaypersonMarketReport {
  score: number;
  zoneKey: 'berat' | 'strategi' | 'layak' | 'besar';
  statusText: string;
  verdictSummary: string;
  subCards: LaypersonMarketSubCard[];
}

/**
 * Menghitung Skor Peluang Pasar (0-100) versi ramah awam beserta 4 sub-kartu
 * diagnosis (Besar Pasar, Dominasi Top-3, Ruang Produk Baru, dan Rentang Harga).
 * @param items - Daftar produk SRP pada sesi riset pasar aktif.
 * @param excludedIds - Daftar URL/ID produk yang dikecualikan dari kalkulasi.
 * @returns Laporan skor peluang, zona status, ringkasan 1 kalimat, dan 4 sub-kartu indikator.
 */
export function computeLaypersonMarketOpportunity(
  items: WebSrpItem[],
  excludedIds: string[] = []
): LaypersonMarketReport {
  const active = getActiveItems(items, excludedIds);
  if (active.length === 0) {
    return {
      score: 0,
      zoneKey: 'berat',
      statusText: 'Menunggu Data',
      verdictSummary: 'Belum ada produk aktif pada sesi ini.',
      subCards: []
    };
  }

  let marketSizeEst30d = 0;
  let newListingRev = 0;
  let newListingCount = 0;
  const shopRev = new Map<string, number>();

  for (const it of active) {
    const rev = computeRevenue30d(it);
    const age = estimateAgeMonths(it);
    marketSizeEst30d += rev;
    const shopKey = (it.shopName || '').trim().toLowerCase() || it.url;
    shopRev.set(shopKey, (shopRev.get(shopKey) || 0) + rev);
    if (age < 6 || (Number(it.soldCount) || 0) <= 50) {
      newListingCount += 1;
      newListingRev += rev;
    }
  }

  const top3Rev = Array.from(shopRev.values())
    .sort((a, b) => b - a)
    .slice(0, 3)
    .reduce((a, b) => a + b, 0);
  const top3SharePct = marketSizeEst30d > 0 ? Math.min(100, Math.round((top3Rev / marketSizeEst30d) * 100)) : 50;
  const newListingPct =
    marketSizeEst30d > 0
      ? Math.round((newListingRev / marketSizeEst30d) * 100)
      : Math.round((newListingCount / active.length) * 100);

  const prices = active
    .map((it) => Number(it.price) || 0)
    .filter((p) => p >= 1000)
    .sort((a, b) => a - b);
  const p25 = prices.length > 0 ? prices[Math.floor(prices.length * 0.25)] : 0;
  const p50 = prices.length > 0 ? prices[Math.floor(prices.length * 0.5)] : 0;
  const p75 = prices.length > 0 ? prices[Math.min(prices.length - 1, Math.floor(prices.length * 0.75))] : 0;
  const spreadRatio = p50 > 0 ? (p75 - p25) / p50 : 0;
  const spreadPctOfMedian = p50 > 0 ? Math.round(spreadRatio * 100) : 0;

  const marketSizeScore = Math.min(100, Math.round((marketSizeEst30d / 250_000_000) * 100));
  const concentrationScore = Math.max(0, 100 - top3SharePct);
  const newListingScore = Math.min(100, Math.round(newListingPct * 1.4));
  const priceSpreadScore = Math.min(100, Math.round(spreadRatio * 85));

  const score = Math.round((marketSizeScore + concentrationScore + newListingScore + priceSpreadScore) / 4);
  const zoneKey: LaypersonMarketReport['zoneKey'] =
    score >= 75 ? 'besar' : score >= 55 ? 'layak' : score >= 35 ? 'strategi' : 'berat';
  const statusText =
    zoneKey === 'besar'
      ? 'Peluang besar'
      : zoneKey === 'layak'
        ? 'Layak dicoba'
        : zoneKey === 'strategi'
          ? 'Perlu strategi'
          : 'Persaingan berat';

  const verdictSummary = `${marketSizeEst30d >= 160_000_000 ? 'Pasarnya besar' : 'Ukuran pasar masih terbatas'}, ${
    top3SharePct <= 50 ? 'tidak dimonopoli' : 'dikuasai toko besar'
  }, ${
    newListingPct >= 18 ? 'dan toko baru masih bisa tembus.' : 'sehingga toko baru butuh diferensiasi.'
  }`;

  const bandShort =
    p25 > 0 && p75 > 0
      ? p75 >= 1_000_000
        ? `${formatShortRp(p25)} - ${formatShortRp(p75)}`
        : `Rp ${Math.round(p25 / 1000)}-${Math.round(p75 / 1000)} rb`
      : '-';

  return {
    score,
    zoneKey,
    statusText,
    verdictSummary,
    subCards: [
      {
        id: 'market_size',
        label: 'Besar Pasar',
        sublabel: 'omzet pasar 30 hari terakhir',
        benchmarkHint: 'Makin besar makin baik · Bagus jika >= Rp 160 juta',
        valueText: formatShortRp(marketSizeEst30d),
        score: marketSizeScore,
        barPct: Math.max(8, marketSizeScore),
        status: marketSizeEst30d >= 160_000_000 ? 'green' : marketSizeScore >= 40 ? 'yellow' : 'red'
      },
      {
        id: 'concentration',
        label: 'Tingkat Monopoli',
        sublabel: 'omzet dipegang 3 toko teratas',
        benchmarkHint: 'Makin kecil makin baik · Bagus jika <= 50%',
        valueText: `${top3SharePct}%`,
        score: concentrationScore,
        barPct: Math.max(8, top3SharePct),
        status: top3SharePct <= 50 ? 'green' : top3SharePct <= 70 ? 'yellow' : 'red'
      },
      {
        id: 'new_listing',
        label: 'Peluang Toko Baru',
        sublabel: 'omzet dipegang listing di bawah 6 bulan',
        benchmarkHint: 'Makin besar makin baik · Bagus jika >= 18%',
        valueText: `${newListingPct}%`,
        score: newListingScore,
        barPct: Math.max(8, Math.min(100, Math.round((newListingPct / 40) * 100))),
        status: newListingPct >= 18 ? 'green' : newListingPct >= 10 ? 'yellow' : 'red'
      },
      {
        id: 'price_spread',
        label: 'Sebaran Harga Laku',
        sublabel: `rentang harga paling banyak laku (${spreadPctOfMedian}% tengah)`,
        benchmarkHint: 'Makin lebar makin baik · Bagus jika >= 68% harga tengah',
        valueText: bandShort,
        score: priceSpreadScore,
        barPct: Math.max(8, priceSpreadScore),
        status: spreadPctOfMedian >= 68 ? 'green' : spreadPctOfMedian >= 40 ? 'yellow' : 'red'
      }
    ]
  };
}

export interface HeadToHeadEntitySummary {
  id: string;
  name: string;
  marketplace: string;
  imageUrl?: string | null;
  storedImageUrl?: string | null;
  revenue30d: number;
  revenueLabel: string;
  subtitle?: string;
}

export interface HeadToHeadRow {
  id: string;
  label: string;
  description: string;
  valueA: string;
  valueB: string;
  winner: 'A' | 'B' | 'tie';
}

export interface EntityComparisonVsData {
  mode: 'store' | 'keyword';
  entityA: HeadToHeadEntitySummary;
  entityB: HeadToHeadEntitySummary;
  revenueWinner: 'A' | 'B' | 'tie';
  rows: HeadToHeadRow[];
}

function compareHigher(a: number, b: number): 'A' | 'B' | 'tie' {
  if (Math.abs(a - b) < 0.001) return 'tie';
  return a > b ? 'A' : 'B';
}

function compareLower(a: number, b: number): 'A' | 'B' | 'tie' {
  if (Math.abs(a - b) < 0.001) return 'tie';
  return a < b ? 'A' : 'B';
}

/**
 * Membangun matriks perbandingan Head-to-Head ("VS") antara dua toko kompetitor
 * meliputi omzet bulanan, jumlah produk, rating, Pareto Top-3, dan jumlah ulasan.
 * @param shopA - Snapshot toko pertama yang dibandingkan.
 * @param shopB - Snapshot toko kedua yang dibandingkan.
 * @param reviewCountMap - Peta jumlah ulasan tersimpan per kunci toko (opsional).
 * @returns Struktur data perbandingan dua entitas lengkap dengan pemenang tiap metrik.
 */
export function buildStoreHeadToHeadComparison(
  shopA: WebShopResearchSnapshot,
  shopB: WebShopResearchSnapshot,
  reviewCountMap: Record<string, number> = {}
): EntityComparisonVsData {
  const sumA = computeShopPerformanceSummary(shopA);
  const sumB = computeShopPerformanceSummary(shopB);
  const parA = analyzeStoreParetoAndHealth(shopA);
  const parB = analyzeStoreParetoAndHealth(shopB);

  const revA = Number(shopA.estMonthlyRevenueIdr) || 0;
  const revB = Number(shopB.estMonthlyRevenueIdr) || 0;
  const prodCountA = Number(shopA.reportedTotalProducts || shopA.totalActiveProducts || shopA.topProducts?.length || 0);
  const prodCountB = Number(shopB.reportedTotalProducts || shopB.totalActiveProducts || shopB.topProducts?.length || 0);
  const soldA = Number(shopA.estMonthlySold) || 0;
  const soldB = Number(shopB.estMonthlySold) || 0;

  const pricesA = (shopA.topProducts || []).map((p) => Number(p.price) || 0).filter((p) => p > 0);
  const pricesB = (shopB.topProducts || []).map((p) => Number(p.price) || 0).filter((p) => p > 0);
  const minA = pricesA.length ? Math.min(...pricesA) : 0;
  const maxA = pricesA.length ? Math.max(...pricesA) : 0;
  const minB = pricesB.length ? Math.min(...pricesB) : 0;
  const maxB = pricesB.length ? Math.max(...pricesB) : 0;

  const ratingA = Number(shopA.rating) || 0;
  const ratingB = Number(shopB.rating) || 0;
  const revSamplesA = reviewCountMap[shopA.id] ?? (shopA.lowStarComplaints?.length || 0);
  const revSamplesB = reviewCountMap[shopB.id] ?? (shopB.lowStarComplaints?.length || 0);

  const healthLabel = (score: number) => (score >= 75 ? 'Sehat' : score >= 55 ? 'Cukup' : 'Rentan');

  return {
    mode: 'store',
    entityA: {
      id: shopA.id,
      name: shopA.shopName,
      marketplace: shopA.marketplace,
      storedImageUrl: shopA.storedImageUrl || shopA.topProducts?.[0]?.storedImageUrl || null,
      imageUrl: shopA.topProducts?.[0]?.imageUrl || null,
      revenue30d: revA,
      revenueLabel: formatShortRp(revA),
      subtitle: shopA.location || shopA.badge || 'Etalase Toko'
    },
    entityB: {
      id: shopB.id,
      name: shopB.shopName,
      marketplace: shopB.marketplace,
      storedImageUrl: shopB.storedImageUrl || shopB.topProducts?.[0]?.storedImageUrl || null,
      imageUrl: shopB.topProducts?.[0]?.imageUrl || null,
      revenue30d: revB,
      revenueLabel: formatShortRp(revB),
      subtitle: shopB.location || shopB.badge || 'Etalase Toko'
    },
    revenueWinner: compareHigher(revA, revB),
    rows: [
      {
        id: 'health',
        label: 'Skor Kesehatan Katalog',
        description: 'Besar omzet, sebaran SKU, rating, dan ketersediaan stok',
        valueA: `${parA.healthScore}/100 · ${healthLabel(parA.healthScore)}`,
        valueB: `${parB.healthScore}/100 · ${healthLabel(parB.healthScore)}`,
        winner: compareHigher(parA.healthScore, parB.healthScore)
      },
      {
        id: 'avg_rev_per_prod',
        label: 'Rata-rata Omzet / Produk',
        description: 'Perbandingan paling adil, tak terpengaruh jumlah produk',
        valueA: formatShortRp(sumA.avgMonthlyRevenuePerProduct),
        valueB: formatShortRp(sumB.avgMonthlyRevenuePerProduct),
        winner: compareHigher(sumA.avgMonthlyRevenuePerProduct, sumB.avgMonthlyRevenuePerProduct)
      },
      {
        id: 'total_products',
        label: 'Total Produk Aktif',
        description: 'Jumlah variasi/SKU yang dijual di etalase',
        valueA: `${prodCountA.toLocaleString('id-ID')} SKU`,
        valueB: `${prodCountB.toLocaleString('id-ID')} SKU`,
        winner: compareHigher(prodCountA, prodCountB)
      },
      {
        id: 'monthly_sold',
        label: 'Estimasi Terjual / Bulan',
        description: 'Volume unit terjual dalam 30 hari terakhir',
        valueA: `${soldA.toLocaleString('id-ID')} pcs`,
        valueB: `${soldB.toLocaleString('id-ID')} pcs`,
        winner: compareHigher(soldA, soldB)
      },
      {
        id: 'price_position',
        label: 'Harga Rata-rata & Rentang Harga',
        description: 'Posisi segmen harga murah hingga premium',
        valueA: `${formatShortRp(sumA.avgPrice)} (${minA > 0 ? `${formatShortRp(minA)} - ${formatShortRp(maxA)}` : '-'})`,
        valueB: `${formatShortRp(sumB.avgPrice)} (${minB > 0 ? `${formatShortRp(minB)} - ${formatShortRp(maxB)}` : '-'})`,
        winner: 'tie'
      },
      {
        id: 'pareto_top3',
        label: 'Ketergantungan Top-3 Produk',
        description: 'Makin kecil makin aman dari risiko ketergantungan 1 produk',
        valueA: `${parA.paretoTop3Pct}%`,
        valueB: `${parB.paretoTop3Pct}%`,
        winner: compareLower(parA.paretoTop3Pct, parB.paretoTop3Pct)
      },
      {
        id: 'rating_reviews',
        label: 'Rating Toko & Ulasan Tersimpan',
        description: 'Skor kepuasan pembeli & jumlah sampel ulasan',
        valueA: `${ratingA > 0 ? ratingA.toFixed(1) : '-'} (${revSamplesA} ulasan)`,
        valueB: `${ratingB > 0 ? ratingB.toFixed(1) : '-'} (${revSamplesB} ulasan)`,
        winner: compareHigher(ratingA || revSamplesA * 0.01, ratingB || revSamplesB * 0.01)
      }
    ]
  };
}

export function buildKeywordHeadToHeadComparison(
  sessionA: WebKeywordSession,
  sessionB: WebKeywordSession
): EntityComparisonVsData {
  const kpiA = computeDashboardKpis(sessionA.items || [], sessionA.excludedIds || []);
  const kpiB = computeDashboardKpis(sessionB.items || [], sessionB.excludedIds || []);
  const layA = computeLaypersonMarketOpportunity(sessionA.items || [], sessionA.excludedIds || []);
  const layB = computeLaypersonMarketOpportunity(sessionB.items || [], sessionB.excludedIds || []);

  const top3CardA = layA.subCards.find((c) => c.id === 'concentration');
  const top3CardB = layB.subCards.find((c) => c.id === 'concentration');
  const monoA = parseInt(top3CardA?.valueText || '50', 10) || 50;
  const monoB = parseInt(top3CardB?.valueText || '50', 10) || 50;

  return {
    mode: 'keyword',
    entityA: {
      id: sessionA.id,
      name: sessionA.keyword,
      marketplace: sessionA.marketplace,
      storedImageUrl: sessionA.items?.[0]?.storedImageUrl || null,
      imageUrl: sessionA.items?.[0]?.imageUrl || null,
      revenue30d: kpiA.marketSizeEst30d,
      revenueLabel: formatShortRp(kpiA.marketSizeEst30d),
      subtitle: `${kpiA.totalAnalyzed} produk dianalisis`
    },
    entityB: {
      id: sessionB.id,
      name: sessionB.keyword,
      marketplace: sessionB.marketplace,
      storedImageUrl: sessionB.items?.[0]?.storedImageUrl || null,
      imageUrl: sessionB.items?.[0]?.imageUrl || null,
      revenue30d: kpiB.marketSizeEst30d,
      revenueLabel: formatShortRp(kpiB.marketSizeEst30d),
      subtitle: `${kpiB.totalAnalyzed} produk dianalisis`
    },
    revenueWinner: compareHigher(kpiA.marketSizeEst30d, kpiB.marketSizeEst30d),
    rows: [
      {
        id: 'opp_score',
        label: 'Skor Peluang Pasar',
        description: 'Gabungan besar pasar, monopoli, peluang toko baru, dan rentang harga',
        valueA: `${layA.score}/100 · ${layA.statusText}`,
        valueB: `${layB.score}/100 · ${layB.statusText}`,
        winner: compareHigher(layA.score, layB.score)
      },
      {
        id: 'avg_rev',
        label: 'Rata-rata Omzet / Produk',
        description: 'Perbandingan paling adil, tak terpengaruh jumlah produk',
        valueA: formatShortRp(kpiA.avgRevenueEst30d),
        valueB: formatShortRp(kpiB.avgRevenueEst30d),
        winner: compareHigher(kpiA.avgRevenueEst30d, kpiB.avgRevenueEst30d)
      },
      {
        id: 'total_analyzed',
        label: 'Total Produk Dianalisis',
        description: 'Jumlah listing organik aktif dalam sampel pasar',
        valueA: `${kpiA.totalAnalyzed} SKU`,
        valueB: `${kpiB.totalAnalyzed} SKU`,
        winner: compareHigher(kpiA.totalAnalyzed, kpiB.totalAnalyzed)
      },
      {
        id: 'monthly_sold',
        label: 'Estimasi Terjual / Bulan',
        description: 'Volume unit terjual seluruh pasar dalam 30 hari',
        valueA: `${kpiA.monthlySoldTotal.toLocaleString('id-ID')} pcs`,
        valueB: `${kpiB.monthlySoldTotal.toLocaleString('id-ID')} pcs`,
        winner: compareHigher(kpiA.monthlySoldTotal, kpiB.monthlySoldTotal)
      },
      {
        id: 'median_price',
        label: 'Median & Rentang Harga',
        description: 'Titik tengah harga dan rentang termurah hingga termahal',
        valueA: `${formatShortRp(kpiA.medianPrice)} (${formatShortRp(kpiA.minPrice)} - ${formatShortRp(kpiA.maxPrice)})`,
        valueB: `${formatShortRp(kpiB.medianPrice)} (${formatShortRp(kpiB.minPrice)} - ${formatShortRp(kpiB.maxPrice)})`,
        winner: 'tie'
      },
      {
        id: 'monopoly_top3',
        label: 'Tingkat Monopoli Top-3 Toko',
        description: 'Makin kecil makin terbuka untuk penjual baru masuk',
        valueA: `${monoA}%`,
        valueB: `${monoB}%`,
        winner: compareLower(monoA, monoB)
      },
      {
        id: 'avg_rating',
        label: 'Rating Rata-rata Pasar',
        description: 'Kepuasan pembeli rata-rata pada kategori kata kunci ini',
        valueA: kpiA.avgRating ? `${kpiA.avgRating} / 5` : '-',
        valueB: kpiB.avgRating ? `${kpiB.avgRating} / 5` : '-',
        winner: compareHigher(kpiA.avgRating || 0, kpiB.avgRating || 0)
      }
    ]
  };
}
