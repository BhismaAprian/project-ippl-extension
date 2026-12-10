export interface TitleBuilderKeywordRow {
  keyword: string;
  freq: number;
  selected: boolean;
  isPrimary: boolean;
}

export interface TitleBuilderPricingBand {
  p25: number;
  median: number;
  min: number;
  max: number;
  sampleCount: number;
  recommendationText: string;
}

export interface ComposedSeoTitleResult {
  title: string;
  charCount: number;
  minChars: number;
  maxChars: number;
  status: 'short' | 'ideal' | 'over';
  statusLabel: string;
  usedKeywordsCount: number;
}

const STOPWORDS_ID = new Set([
  'dan', 'yang', 'untuk', 'dengan', 'di', 'ke', 'dari', 'ini', 'itu', 'atau',
  'pada', 'adalah', 'sebagai', 'oleh', 'agar', 'bisa', 'akan', 'the', 'for',
  'with', 'and', 'in', 'to', 'of', 'by', 'free', 'gratis', 'promo', 'diskon',
  'sale', 'flash', 'best', 'seller', 'produk', 'barang', 'toko', 'official',
  'store', 'shop', 'mall', 'star', 'super', 'terbaru', '2024', '2025', '2026',
  'isi', 'pcs', 'pack', 'set', 'buah', 'rp', 'rb', 'jt', 'yg', 'utk', 'dgn'
]);

function normalizeToken(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9\-/+]/g, '')
    .trim();
}

export function extractCompetitorKeywords(
  titles: string[],
  maxCount = 24
): TitleBuilderKeywordRow[] {
  const docFreq = new Map<string, { display: string; freq: number }>();

  for (const rawTitle of titles || []) {
    const clean = String(rawTitle || '').replace(/[\[\]()|/,!?.•·]/g, ' ');
    const seenInTitle = new Set<string>();
    const rawWords = clean.split(/\s+/).filter(Boolean);

    for (const w of rawWords) {
      const token = normalizeToken(w);
      if (token.length < 2 || STOPWORDS_ID.has(token)) continue;
      if (/^\d+$/.test(token) && token.length > 4) continue;
      if (seenInTitle.has(token)) continue;
      seenInTitle.add(token);

      const prev = docFreq.get(token);
      if (prev) {
        prev.freq += 1;
      } else {
        const display =
          token.length <= 3 && /[a-z]/.test(token)
            ? w.replace(/[^a-zA-Z0-9\-/+]/g, '')
            : token.charAt(0).toUpperCase() + token.slice(1);
        docFreq.set(token, { display: display || token, freq: 1 });
      }
    }
  }

  return Array.from(docFreq.values())
    .sort((a, b) => b.freq - a.freq || a.display.localeCompare(b.display))
    .slice(0, maxCount)
    .map((entry, idx) => ({
      keyword: entry.display,
      freq: entry.freq,
      selected: idx < 6,
      isPrimary: idx === 0
    }));
}

export function composeSeoTitle(params: {
  keywords: TitleBuilderKeywordRow[];
  prefix?: string;
  infix?: string;
  suffix?: string;
  minChars?: number;
  maxChars?: number;
}): ComposedSeoTitleResult {
  const minChars = params.minChars ?? 95;
  const maxChars = params.maxChars ?? 255;

  const selected = (params.keywords || []).filter((k) => k.selected && k.keyword.trim());
  const primary = selected.find((k) => k.isPrimary) || null;
  const secondary = selected.filter((k) => !k.isPrimary);

  const orderedKeywords = primary ? [primary, ...secondary] : [...secondary];

  const seenTokens = new Set<string>();
  const pushUniquePhrase = (phrase: string | undefined, target: string[]) => {
    const cleaned = String(phrase || '').replace(/\s+/g, ' ').trim();
    if (!cleaned) return;
    const parts = cleaned.split(' ').filter(Boolean);
    const kept: string[] = [];
    for (const part of parts) {
      const key = part.toLowerCase();
      if (seenTokens.has(key)) continue;
      seenTokens.add(key);
      kept.push(part);
    }
    if (kept.length > 0) target.push(kept.join(' '));
  };

  const segments: string[] = [];

  // Primary UTAMA berada tepat di posisi terdepan kata kunci
  if (primary) {
    pushUniquePhrase(primary.keyword, segments);
  }
  pushUniquePhrase(params.prefix, segments);

  const rest = orderedKeywords.filter((k) => k !== primary);
  const splitIdx = Math.min(2, rest.length);
  for (let i = 0; i < splitIdx; i++) {
    pushUniquePhrase(rest[i].keyword, segments);
  }
  pushUniquePhrase(params.infix, segments);
  for (let i = splitIdx; i < rest.length; i++) {
    pushUniquePhrase(rest[i].keyword, segments);
  }
  pushUniquePhrase(params.suffix, segments);

  let title = segments.join(' ').replace(/\s+/g, ' ').trim();
  if (title.length > maxChars) {
    title = title.slice(0, maxChars).trim();
  }

  const charCount = title.length;
  let status: ComposedSeoTitleResult['status'] = 'ideal';
  let statusLabel = 'ideal';
  if (charCount < minChars) {
    status = 'short';
    statusLabel = `kurang ${minChars - charCount} char`;
  } else if (charCount > maxChars) {
    status = 'over';
    statusLabel = `lebih ${charCount - maxChars} char`;
  }

  return {
    title,
    charCount,
    minChars,
    maxChars,
    status,
    statusLabel,
    usedKeywordsCount: orderedKeywords.length
  };
}

export function computeCompetitivePriceBand(prices: number[]): TitleBuilderPricingBand {
  const valid = (prices || [])
    .map((p) => Math.round(Number(p) || 0))
    .filter((p) => Number.isFinite(p) && p >= 1000)
    .sort((a, b) => a - b);

  if (valid.length === 0) {
    return {
      p25: 0,
      median: 0,
      min: 0,
      max: 0,
      sampleCount: 0,
      recommendationText:
        'Belum ada sampel harga pasar cukup. Isi beberapa produk kompetitor agar persentil 25 - median pasar terhitung otomatis.'
    };
  }

  const p25 = valid[Math.min(valid.length - 1, Math.floor(valid.length * 0.25))];
  const mid = Math.floor(valid.length / 2);
  const median =
    valid.length % 2 === 1 ? valid[mid] : Math.round((valid[mid - 1] + valid[mid]) / 2);

  return {
    p25,
    median,
    min: valid[0],
    max: valid[valid.length - 1],
    sampleCount: valid.length,
    recommendationText:
      'Kisaran kompetitif (persentil 25 - median pasar). Pasang sedikit di bawah rata-rata agar lebih mudah menang di pencarian.'
  };
}
