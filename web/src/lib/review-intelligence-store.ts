export interface ReviewItem {
  author?: string | null;
  rating: number;
  variant?: string | null;
  comment: string;
  createdAt?: string | null;
  source?: string;
  sourceUrl?: string | null;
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
      comment: comment.slice(0, 600),
      createdAt: raw.createdAt ? String(raw.createdAt) : null,
      source: raw.source ? String(raw.source) : undefined,
      sourceUrl: raw.sourceUrl ? String(raw.sourceUrl) : null
    });
    if (out.length >= 60) break;
  }
  return out;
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
