export interface ReviewItem {
  author?: string | null;
  rating: number;
  variant?: string | null;
  productTitle?: string | null;
  comment: string;
  createdAt?: string | null;
  source?: string;
  sourceUrl?: string | null;
}

export type ShopAspectId = 'kualitas' | 'pengiriman' | 'kemasan' | 'varian' | 'layanan';

export interface ShopAspectMetric {
  id: ShopAspectId;
  label: string;
  totalMentions: number;
  positiveCount: number;
  complaintCount: number;
  positiveRatePct: number;
}

export interface ShopProductReviewMetric {
  productTitle: string;
  total: number;
  avgRating: number;
  complaintCount: number;
  praiseCount: number;
}

export interface ShopReviewBreakdown {
  aspects: ShopAspectMetric[];
  products: ShopProductReviewMetric[];
  topComplaintAspect: ShopAspectMetric | null;
  topPraiseAspect: ShopAspectMetric | null;
}

export type RatingDistribution = Record<'1' | '2' | '3' | '4' | '5', number>;

export interface ReviewAiSummary {
  executiveSummary?: string;
  sentimentScore?: number;
  topComplaints?: string[];
  topPraises?: string[];
  fiveUsp?: string[];
  seoTitle?: string;
  packagingAdvice?: string[];
}

export interface ReviewIntelligenceEvidenceSource {
  title: string;
  url: string;
  marketplace: string;
}

export interface ReviewIntelligenceRecord {
  id?: string;
  entityType: 'product' | 'shop';
  entityKey: string;
  entityTitle: string;
  marketplace: string;
  sourceUrl?: string | null;
  storedImageUrl?: string | null;
  reviews: ReviewItem[];
  ratingDistribution: RatingDistribution;
  totalReviewsCaptured: number;
  aiSummary?: ReviewAiSummary;
  evidenceSources?: ReviewIntelligenceEvidenceSource[];
  updatedAt: string;
  source?: 'local' | 'cloud' | 'extension' | 'exa';
}

const REVIEW_INTEL_STORAGE_KEY = 'si_review_intelligence_v1';

export function makeReviewEntityKey(
  entityType: 'product' | 'shop',
  rawKeyOrUrl: string,
  marketplace = 'shopee'
): string {
  const clean = String(rawKeyOrUrl || '')
    .trim()
    .split('?')[0]
    .replace(/\/+$/, '')
    .toLowerCase();
  if (!clean) {
    return `${entityType}:${marketplace.toLowerCase()}:unknown`;
  }
  if (clean.startsWith(`${entityType}:`)) {
    return clean.slice(0, 180);
  }
  return `${entityType}:${marketplace.toLowerCase()}:${clean}`.slice(0, 180);
}

export function emptyRatingDistribution(): RatingDistribution {
  return { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
}

export function computeRatingDistribution(reviews: ReviewItem[]): RatingDistribution {
  const dist = emptyRatingDistribution();
  if (!Array.isArray(reviews)) return dist;
  for (const r of reviews) {
    const raw = Math.round(Number(r?.rating) || 0);
    const clamped = raw >= 1 && raw <= 5 ? String(raw) : '5';
    dist[clamped as keyof RatingDistribution] = (dist[clamped as keyof RatingDistribution] || 0) + 1;
  }
  return dist;
}

export function computeSentimentScore(
  reviews: ReviewItem[],
  distOverride?: RatingDistribution
): number {
  const dist = distOverride || computeRatingDistribution(reviews);
  const total =
    (dist['1'] || 0) +
    (dist['2'] || 0) +
    (dist['3'] || 0) +
    (dist['4'] || 0) +
    (dist['5'] || 0);
  if (total === 0) return 0;
  const weightedSum =
    (dist['1'] || 0) * 10 +
    (dist['2'] || 0) * 30 +
    (dist['3'] || 0) * 55 +
    (dist['4'] || 0) * 82 +
    (dist['5'] || 0) * 100;
  return Math.max(0, Math.min(100, Math.round(weightedSum / total)));
}

export function normalizeReviewItems(rawReviews: Array<Record<string, unknown>>): ReviewItem[] {
  if (!Array.isArray(rawReviews)) return [];
  const seen = new Set<string>();
  const out: ReviewItem[] = [];
  for (const raw of rawReviews) {
    if (!raw) continue;
    const comment = String(raw.comment ?? raw.text ?? raw.issue ?? '').replace(/\s+/g, ' ').trim();
    if (!comment || comment.length < 3) continue;
    const key = comment.toLowerCase().slice(0, 120);
    if (seen.has(key)) continue;
    seen.add(key);
    const numRating = Number(raw.rating ?? raw.starRating ?? 5);
    const rating = Number.isFinite(numRating) ? Math.max(1, Math.min(5, Math.round(numRating))) : 5;
    out.push({
      author: raw.author ? String(raw.author).slice(0, 60) : null,
      rating,
      variant: raw.variant ? String(raw.variant).slice(0, 80) : null,
      productTitle: raw.productTitle ? String(raw.productTitle).slice(0, 140) : null,
      comment: comment.slice(0, 600),
      createdAt: raw.createdAt ? String(raw.createdAt) : null,
      source: raw.source ? String(raw.source) : undefined,
      sourceUrl: raw.sourceUrl ? String(raw.sourceUrl) : null
    });
    if (out.length >= 80) break;
  }
  return out;
}

export const SHOP_REVIEW_ASPECT_RULES: Array<{ id: ShopAspectId; label: string; regex: RegExp }> = [
  {
    id: 'kualitas',
    label: 'Kualitas Bahan & Produk',
    regex: /\b(bahan|kualitas|bagus|tipis|tebal|rusak|cacat|robek|jahitan|ori|original|palsu|kw|awet|adem|nyaman|halus|kasar|patah|mati|berfungsi|lancar|normal)\b/i
  },
  {
    id: 'pengiriman',
    label: 'Pengiriman & Kecepatan',
    regex: /\b(kirim|pengiriman|cepat|lama|lambat|ekspedisi|kurir|telat|sampai|tiba|pesanan|order|proses)\b/i
  },
  {
    id: 'kemasan',
    label: 'Kemasan & Keamanan',
    regex: /\b(packing|packingan|kemasan|bungkus|dus|kotak|box|bubble|penyok|pecah|bocor|rapi|aman|sobek)\b/i
  },
  {
    id: 'varian',
    label: 'Kesesuaian Varian & Ukuran',
    regex: /\b(warna|ukuran|size|varian|variasi|motif|salah kirim|salah warna|salah ukuran|kurang|sesuai|beda|kecil|kebesaran|kekecilan|panjang|pendek)\b/i
  },
  {
    id: 'layanan',
    label: 'Layanan & Respon Toko',
    regex: /\b(seller|admin|penjual|toko|ramah|respon|balas|chat|komplain|retur|garansi|amanah|fast respon|pelayanan)\b/i
  }
];

export function classifyReviewAspects(comment: string): ShopAspectId[] {
  const txt = String(comment || '');
  if (!txt) return [];
  const matched: ShopAspectId[] = [];
  for (const rule of SHOP_REVIEW_ASPECT_RULES) {
    if (rule.regex.test(txt)) matched.push(rule.id);
  }
  return matched;
}

export function computeShopReviewBreakdown(reviews: ReviewItem[]): ShopReviewBreakdown {
  const aspectMap = new Map<ShopAspectId, ShopAspectMetric>();
  for (const rule of SHOP_REVIEW_ASPECT_RULES) {
    aspectMap.set(rule.id, {
      id: rule.id,
      label: rule.label,
      totalMentions: 0,
      positiveCount: 0,
      complaintCount: 0,
      positiveRatePct: 0
    });
  }

  const productMap = new Map<
    string,
    { productTitle: string; total: number; ratingSum: number; complaintCount: number; praiseCount: number }
  >();

  for (const rev of Array.isArray(reviews) ? reviews : []) {
    if (!rev || !rev.comment) continue;
    const rating = Number(rev.rating) || 5;
    const isComplaint = rating <= 2;
    const isPraise = rating >= 4;

    const aspects = classifyReviewAspects(rev.comment);
    for (const aspId of aspects) {
      const entry = aspectMap.get(aspId);
      if (!entry) continue;
      entry.totalMentions += 1;
      if (isComplaint) entry.complaintCount += 1;
      else if (isPraise) entry.positiveCount += 1;
    }

    const pTitle = String(rev.productTitle || '').trim();
    if (pTitle) {
      const key = pTitle.toLowerCase();
      const existing = productMap.get(key) || {
        productTitle: pTitle,
        total: 0,
        ratingSum: 0,
        complaintCount: 0,
        praiseCount: 0
      };
      existing.total += 1;
      existing.ratingSum += rating;
      if (isComplaint) existing.complaintCount += 1;
      if (isPraise) existing.praiseCount += 1;
      productMap.set(key, existing);
    }
  }

  const aspects = Array.from(aspectMap.values()).map((a) => ({
    ...a,
    positiveRatePct:
      a.totalMentions > 0 ? Math.round((a.positiveCount / a.totalMentions) * 100) : 0
  }));

  const products: ShopProductReviewMetric[] = Array.from(productMap.values())
    .map((p) => ({
      productTitle: p.productTitle,
      total: p.total,
      avgRating: p.total > 0 ? Math.round((p.ratingSum / p.total) * 10) / 10 : 0,
      complaintCount: p.complaintCount,
      praiseCount: p.praiseCount
    }))
    .sort((a, b) => b.complaintCount - a.complaintCount || b.total - a.total)
    .slice(0, 12);

  const mentionedComplaints = aspects
    .filter((a) => a.complaintCount > 0)
    .sort((a, b) => b.complaintCount - a.complaintCount);
  const mentionedPraises = aspects
    .filter((a) => a.positiveCount > 0)
    .sort((a, b) => b.positiveCount - a.positiveCount);

  return {
    aspects,
    products,
    topComplaintAspect: mentionedComplaints[0] || null,
    topPraiseAspect: mentionedPraises[0] || null
  };
}

export function loadLocalReviewIntelligence(): Record<string, ReviewIntelligenceRecord> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(REVIEW_INTEL_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, ReviewIntelligenceRecord>) : {};
  } catch {
    return {};
  }
}

export function saveLocalReviewIntelligence(map: Record<string, ReviewIntelligenceRecord>): void {
  if (typeof window === 'undefined') return;
  try {
    const entries = Object.entries(map)
      .sort((a, b) => String(b[1]?.updatedAt || '').localeCompare(String(a[1]?.updatedAt || '')))
      .slice(0, 50);
    window.localStorage.setItem(REVIEW_INTEL_STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Abaikan kuota penuh
  }
}

export function mergeReviewIntelligenceRecords(
  existing: ReviewIntelligenceRecord | undefined,
  incoming: ReviewIntelligenceRecord
): ReviewIntelligenceRecord {
  if (!existing) return incoming;
  const existingMs = Date.parse(existing.updatedAt || '') || 0;
  const incomingMs = Date.parse(incoming.updatedAt || '') || 0;
  const newer = incomingMs >= existingMs ? incoming : existing;
  const older = incomingMs >= existingMs ? existing : incoming;

  const combinedReviews = normalizeReviewItems([
    ...(newer.reviews || []) as unknown as Array<Record<string, unknown>>,
    ...(older.reviews || []) as unknown as Array<Record<string, unknown>>
  ]);
  const dist = computeRatingDistribution(combinedReviews);
  const sentiment = newer.aiSummary?.sentimentScore ?? computeSentimentScore(combinedReviews, dist);

  return {
    ...older,
    ...newer,
    storedImageUrl: newer.storedImageUrl || older.storedImageUrl || null,
    sourceUrl: newer.sourceUrl || older.sourceUrl || null,
    reviews: combinedReviews,
    ratingDistribution:
      combinedReviews.length > 0 ? dist : newer.ratingDistribution || older.ratingDistribution || emptyRatingDistribution(),
    totalReviewsCaptured: Math.max(
      combinedReviews.length,
      newer.totalReviewsCaptured || 0,
      older.totalReviewsCaptured || 0
    ),
    aiSummary:
      newer.aiSummary && (newer.aiSummary.executiveSummary || (newer.aiSummary.fiveUsp?.length || 0) > 0)
        ? { ...older.aiSummary, ...newer.aiSummary, sentimentScore: sentiment }
        : older.aiSummary
          ? { ...older.aiSummary, sentimentScore: sentiment }
          : undefined,
    evidenceSources:
      (newer.evidenceSources && newer.evidenceSources.length > 0)
        ? newer.evidenceSources
        : older.evidenceSources || []
  };
}

export interface ProductReviewSourceLike {
  id: string;
  url: string;
  marketplace: string;
  title: string;
  storedImageUrl?: string | null;
  imageUrl?: string | null;
  lowStarReviews?: Array<{ text: string; starRating?: number; variant?: string | null }>;
  positiveReviews?: Array<{ text: string; starRating?: number; variant?: string | null }>;
}

export interface MatchedProductReviewBundle {
  record: ReviewIntelligenceRecord | null;
  entityKey: string;
  reviews: ReviewItem[];
  totalCount: number;
  complaintCount: number;
  praiseCount: number;
  ratingDistribution: RatingDistribution;
  sentimentScore: number;
}

export interface FolderReviewEntry {
  productId: string;
  productTitle: string;
  productUrl: string;
  marketplace: string;
  storedImageUrl?: string | null;
  imageUrl?: string | null;
  review: ReviewItem;
}

export interface ProjectFolderReviewSummary {
  entries: FolderReviewEntry[];
  totalReviews: number;
  totalComplaints: number;
  totalPraises: number;
  productsWithReviews: number;
  breakdown: ShopReviewBreakdown;
}

function normalizeComparableUrl(rawUrl: string | null | undefined): string {
  return String(rawUrl || '')
    .trim()
    .split('?')[0]
    .split('#')[0]
    .replace(/\/+$/, '')
    .toLowerCase();
}

export interface ShopeeProductPair {
  shopId: string;
  itemId: string;
  canonicalKey: string;
}

export function extractShopeeProductPair(rawUrl: string | null | undefined): ShopeeProductPair | null {
  const clean = normalizeComparableUrl(rawUrl);
  if (!clean) return null;
  const keyMatch = clean.match(/^shopee[:.](\d+)[.:](\d+)$/i);
  if (keyMatch) {
    return {
      shopId: keyMatch[1],
      itemId: keyMatch[2],
      canonicalKey: `shopee:${keyMatch[1]}:${keyMatch[2]}`
    };
  }
  if (!clean.includes('shopee.co.id')) return null;
  const dashMatch = clean.match(/-i\.(\d+)\.(\d+)(?:$|[/?#])/i);
  if (dashMatch) {
    return {
      shopId: dashMatch[1],
      itemId: dashMatch[2],
      canonicalKey: `shopee:${dashMatch[1]}:${dashMatch[2]}`
    };
  }
  const prodMatch = clean.match(/\/product\/(\d+)\/(\d+)(?:$|[/?#])/i);
  if (prodMatch) {
    return {
      shopId: prodMatch[1],
      itemId: prodMatch[2],
      canonicalKey: `shopee:${prodMatch[1]}:${prodMatch[2]}`
    };
  }
  return null;
}

export function extractProductMatchKey(
  rawUrl: string | null | undefined,
  marketplace = ''
): string {
  const pair = extractShopeeProductPair(rawUrl);
  if (pair) return pair.canonicalKey;
  const clean = normalizeComparableUrl(rawUrl);
  if (!clean) return '';
  const mp = String(marketplace || '').toLowerCase().trim();
  return mp ? `${mp}:${clean}` : clean;
}

export function matchProductReviewIntelligence(
  product: ProductReviewSourceLike,
  reviewIntelligenceMap: Record<string, ReviewIntelligenceRecord>
): MatchedProductReviewBundle {
  const cleanUrl = normalizeComparableUrl(product.url);
  const targetMatchKey = extractProductMatchKey(product.url || product.id, product.marketplace || '');
  const cleanTitle = String(product.title || '').trim().toLowerCase();
  const primaryKey = makeReviewEntityKey(
    'product',
    product.url || product.title || product.id,
    product.marketplace || 'shopee'
  );

  let record: ReviewIntelligenceRecord | null = reviewIntelligenceMap[primaryKey] || null;
  if (!record) {
    const records = Object.values(reviewIntelligenceMap || {});
    record =
      records.find((rec) => {
        const recUrl = normalizeComparableUrl(rec.sourceUrl);
        if (cleanUrl && recUrl && recUrl === cleanUrl) return true;
        if (targetMatchKey) {
          const recMatchKey = extractProductMatchKey(rec.sourceUrl || rec.entityKey, rec.marketplace || '');
          if (recMatchKey && recMatchKey === targetMatchKey) return true;
          const pairInKey = extractShopeeProductPair(rec.entityKey);
          if (pairInKey && pairInKey.canonicalKey === targetMatchKey) return true;
        }
        const recKeyNorm = String(rec.entityKey || '').toLowerCase();
        if (cleanUrl && recKeyNorm.endsWith(cleanUrl)) return true;
        if (
          cleanTitle.length >= 6 &&
          String(rec.entityTitle || '').trim().toLowerCase() === cleanTitle
        ) {
          return true;
        }
        return false;
      }) || null;
  }

  const embeddedReviews: Array<Record<string, unknown>> = [
    ...(Array.isArray(product.lowStarReviews) ? product.lowStarReviews : []).map((r) => ({
      comment: r.text,
      rating: r.starRating ?? 2,
      variant: r.variant || null,
      productTitle: product.title,
      source: 'extension'
    })),
    ...(Array.isArray(product.positiveReviews) ? product.positiveReviews : []).map((r) => ({
      comment: r.text,
      rating: r.starRating ?? 5,
      variant: r.variant || null,
      productTitle: product.title,
      source: 'extension'
    }))
  ];

  const reviews = normalizeReviewItems([
    ...((record?.reviews || []) as unknown as Array<Record<string, unknown>>),
    ...embeddedReviews
  ]);

  const ratingDistribution =
    reviews.length > 0
      ? computeRatingDistribution(reviews)
      : record?.ratingDistribution || emptyRatingDistribution();

  const complaintCount = (ratingDistribution['1'] || 0) + (ratingDistribution['2'] || 0);
  const praiseCount = (ratingDistribution['4'] || 0) + (ratingDistribution['5'] || 0);
  const totalCount = Math.max(reviews.length, complaintCount + praiseCount + (ratingDistribution['3'] || 0));
  const sentimentScore =
    typeof record?.aiSummary?.sentimentScore === 'number' && record.aiSummary.sentimentScore > 0
      ? record.aiSummary.sentimentScore
      : computeSentimentScore(reviews, ratingDistribution);

  return {
    record,
    entityKey: record?.entityKey || primaryKey,
    reviews,
    totalCount,
    complaintCount,
    praiseCount,
    ratingDistribution,
    sentimentScore
  };
}

export function collectProjectFolderReviews(
  products: ProductReviewSourceLike[],
  reviewIntelligenceMap: Record<string, ReviewIntelligenceRecord>
): ProjectFolderReviewSummary {
  const entries: FolderReviewEntry[] = [];
  const allReviews: ReviewItem[] = [];
  let totalComplaints = 0;
  let totalPraises = 0;
  let productsWithReviews = 0;

  for (const product of Array.isArray(products) ? products : []) {
    const bundle = matchProductReviewIntelligence(product, reviewIntelligenceMap);
    if (bundle.reviews.length > 0) {
      productsWithReviews += 1;
      for (const rev of bundle.reviews) {
        const enriched: ReviewItem = {
          ...rev,
          productTitle: rev.productTitle || product.title
        };
        entries.push({
          productId: product.id,
          productTitle: product.title,
          productUrl: product.url,
          marketplace: product.marketplace,
          storedImageUrl: product.storedImageUrl || bundle.record?.storedImageUrl || null,
          imageUrl: product.imageUrl || null,
          review: enriched
        });
        allReviews.push(enriched);
      }
      totalComplaints += bundle.complaintCount;
      totalPraises += bundle.praiseCount;
    }
  }

  entries.sort((a, b) => {
    const aIsComp = (a.review.rating || 5) <= 2 ? 0 : 1;
    const bIsComp = (b.review.rating || 5) <= 2 ? 0 : 1;
    if (aIsComp !== bIsComp) return aIsComp - bIsComp;
    return (a.review.rating || 5) - (b.review.rating || 5);
  });

  return {
    entries,
    totalReviews: entries.length,
    totalComplaints,
    totalPraises,
    productsWithReviews,
    breakdown: computeShopReviewBreakdown(allReviews)
  };
}
