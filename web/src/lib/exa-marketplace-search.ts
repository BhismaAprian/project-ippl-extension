import {
  MARKETPLACE_BRANDS,
  MARKETPLACE_BRAND_ORDER,
  normalizeMarketplaceKey,
  type MarketplaceBrandKey
} from '@/lib/marketplace-brand';

export interface ExaOutputSchemaNode {
  type?: string;
  description?: string;
  required?: string[];
  maxItems?: number;
  items?: ExaOutputSchemaNode;
  properties?: Record<string, ExaOutputSchemaNode>;
}

/**
 * Skema output terstruktur sesuai batas keras Exa.txt:
 * - Maks 10 properti total (di sini: 6 properti)
 * - Maks 2 level nesting (listings -> item -> primitif)
 * - Setiap array wajib mendefinisikan items
 */
export const EXA_FOUR_MARKET_OUTPUT_SCHEMA: ExaOutputSchemaNode = {
  type: 'object',
  required: ['listings'],
  properties: {
    listings: {
      type: 'array',
      maxItems: 4,
      items: {
        type: 'object',
        required: ['title', 'priceIdr', 'url'],
        properties: {
          title: { type: 'string' },
          priceIdr: { type: 'number' },
          shopName: { type: 'string' },
          url: { type: 'string' },
          note: { type: 'string' }
        }
      }
    }
  }
};

/**
 * Skema output terstruktur keluhan nyata pembeli (5 properti total, 2 level nesting).
 */
export const EXA_REAL_COMPLAINTS_OUTPUT_SCHEMA: ExaOutputSchemaNode = {
  type: 'object',
  required: ['complaints'],
  properties: {
    complaints: {
      type: 'array',
      maxItems: 6,
      items: {
        type: 'object',
        required: ['variant', 'issue', 'url'],
        properties: {
          variant: { type: 'string' },
          issue: { type: 'string' },
          rating: { type: 'number' },
          url: { type: 'string' }
        }
      }
    }
  }
};

export interface ExaMarketplaceMatch {
  title: string;
  url: string;
  marketplace: string;
  marketplaceKey: MarketplaceBrandKey;
  price: number | null;
  shopName: string | null;
  imageUrl?: string | null;
  snippet: string;
  grounded?: boolean;
}

export interface ExaMarketplaceSummarySlot {
  key: MarketplaceBrandKey;
  marketplace: string;
  count: number;
  minPrice: number | null;
  medianPrice: number | null;
  topUrl: string | null;
  topTitle: string | null;
  topImageUrl?: string | null;
  shopName: string | null;
  diffFromRefIdr: number | null;
  diffFromRefPct: number | null;
}

export interface ExaNoticeItem {
  code?: string;
  path?: string;
  message?: string;
}

export interface ExaFourMarketSearchResult {
  ok: boolean;
  results: ExaMarketplaceMatch[];
  marketplaceSummary: ExaMarketplaceSummarySlot[];
  exaMode: 'deep' | 'deep-lite' | 'auto' | 'none';
  status: string;
  latencyMs: number;
  groundingCount: number;
  notices: ExaNoticeItem[];
}

export interface ExaRealComplaintMatch {
  variant: string | null;
  issue: string;
  rating: number;
  url: string;
  marketplace: string;
}

export interface ExaRealComplaintSearchResult {
  ok: boolean;
  complaints: ExaRealComplaintMatch[];
  sources: Array<{ title: string; url: string; marketplace: string }>;
  status: string;
  exaMode: 'deep' | 'deep-lite' | 'auto' | 'none';
  latencyMs: number;
}

export function extractRupiahPriceFromText(text: string): number | null {
  if (!text) return null;
  const match = text.match(/Rp\.?\s*([0-9]{1,3}(?:[.,][0-9]{3})+|[0-9]{4,9})/i);
  if (!match?.[1]) return null;
  const val = parseInt(match[1].replace(/[^\d]/g, ''), 10);
  if (!Number.isFinite(val) || val < 1000 || val > 500_000_000) return null;
  return val;
}

function sanitizePriceIdr(raw: unknown): number | null {
  const num = Number(raw);
  if (!Number.isFinite(num)) return null;
  const rounded = Math.round(num);
  if (rounded < 1000 || rounded > 500_000_000) return null;
  return rounded;
}

function sanitizeExaImageUrl(raw: unknown): string | null {
  const clean = String(raw || '').trim();
  if (!clean || clean.length > 2000) return null;
  if (!/^https:\/\//i.test(clean)) return null;
  if (/\.(?:svg|ico)(?:$|\?)/i.test(clean) || /favicon/i.test(clean)) return null;
  return clean;
}

function computeMedian(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

interface RawExaApiResponse {
  requestId?: string;
  searchTime?: number;
  costDollars?: { total?: number };
  results?: Array<{
    title?: string;
    url?: string;
    image?: string;
    highlights?: string[];
    text?: string;
  }>;
  output?: {
    content?: {
      listings?: Array<{
        title?: string;
        priceIdr?: number;
        shopName?: string;
        url?: string;
        note?: string;
      }>;
      complaints?: Array<{
        variant?: string;
        issue?: string;
        rating?: number;
        url?: string;
      }>;
    };
    grounding?: Array<{
      field?: string;
      citations?: Array<{ title?: string; url?: string }>;
      confidence?: string;
    }>;
  };
  warnings?: Array<{ code?: string; path?: string; message?: string }>;
  notices?: ExaNoticeItem[];
}

export function buildExaSearchPayload(params: {
  query: string;
  domain: string;
  mode: 'deep' | 'deep-lite' | 'auto';
  numResults: number;
  objective: string;
  systemPrompt?: string;
  outputSchema?: ExaOutputSchemaNode;
  additionalQueries?: string[];
  userIdentifier?: string;
}): Record<string, unknown> {
  const body: Record<string, unknown> = {
    query: params.query,
    includeDomains: [params.domain],
    numResults: params.numResults,
    type: params.mode,
    contents: { highlights: true },
    objective: params.objective
  };

  if (params.mode === 'deep' || params.mode === 'deep-lite') {
    if (params.systemPrompt) body.systemPrompt = params.systemPrompt;
    if (params.outputSchema) body.outputSchema = params.outputSchema;
    if (Array.isArray(params.additionalQueries) && params.additionalQueries.length > 0) {
      body.additionalQueries = params.additionalQueries.slice(0, 10);
    }
  } else if (params.outputSchema) {
    body.outputSchema = params.outputSchema;
  }

  if (params.userIdentifier && /^[a-zA-Z0-9_-]{1,64}$/.test(params.userIdentifier)) {
    body.userIdentifier = params.userIdentifier;
  }

  return body;
}

async function postExaSearch(
  apiKey: string,
  payload: Record<string, unknown>,
  timeoutMs: number
): Promise<{ ok: boolean; status: number; data: RawExaApiResponse | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch('https://api.exa.ai/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
      cache: 'no-store'
    });
    let data: RawExaApiResponse | null = null;
    try {
      data = (await res.json()) as RawExaApiResponse;
    } catch {
      data = null;
    }
    if (Array.isArray(data?.warnings) && data.warnings.length > 0) {
      console.warn('[Exa API warnings]', JSON.stringify(data.warnings));
    }
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  } finally {
    clearTimeout(timer);
  }
}

export async function searchFourMarketplacesExa(options: {
  query: string;
  domains?: string[];
  mode?: 'deep' | 'deep-lite' | 'auto';
  numResultsPerDomain?: number;
  referencePrice?: number | null;
  kind?: 'product' | 'store';
  userIdentifier?: string;
}): Promise<ExaFourMarketSearchResult> {
  const cleanKw = String(options.query || '').trim();
  const emptySummary = buildFourMarketSummary([], options.referencePrice ?? null);

  if (!cleanKw) {
    return {
      ok: true,
      results: [],
      marketplaceSummary: emptySummary,
      exaMode: 'none',
      status: 'EMPTY_KEYWORD',
      latencyMs: 0,
      groundingCount: 0,
      notices: []
    };
  }

  const apiKey = process.env.EXA_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: true,
      results: [],
      marketplaceSummary: emptySummary,
      exaMode: 'none',
      status: 'EXA_KEY_UNSET',
      latencyMs: 0,
      groundingCount: 0,
      notices: []
    };
  }

  const domains =
    Array.isArray(options.domains) && options.domains.length > 0
      ? options.domains
      : MARKETPLACE_BRAND_ORDER.map((k) => MARKETPLACE_BRANDS[k].domain);

  const requestedMode: 'deep' | 'deep-lite' | 'auto' = options.mode || 'deep-lite';
  const numResults = Math.max(1, Math.min(8, options.numResultsPerDomain || 4));
  const kind = options.kind || 'product';
  const t0 = Date.now();

  const settled = await Promise.allSettled(
    domains.map(async (domain) => {
      const mktBrand = MARKETPLACE_BRANDS[normalizeMarketplaceKey(domain)];
      const queryText =
        kind === 'store'
          ? `Halaman toko resmi dan katalog produk ${cleanKw} di ${mktBrand.label}`
          : `Harga jual produk ${cleanKw} di ${mktBrand.label} Indonesia`;
      const objective =
        kind === 'store'
          ? `Temukan halaman toko resmi "${cleanKw}" dan daftar harga produknya di ${domain}; utamakan profil toko dan produk terlaris dengan harga Rupiah eksplisit.`
          : `Temukan listing produk "${cleanKw}" di ${domain} dengan harga Rupiah eksplisit, nama toko, dan URL halaman produk; hindari artikel berita atau halaman login.`;
      const systemPrompt = `Utamakan halaman produk atau toko aktif di ${domain} yang mencantumkan harga Rupiah. Hindari duplikasi URL varian dan abaikan halaman blog.`;
      const additionalQueries =
        requestedMode === 'deep'
          ? [
              `jual ${cleanKw} harga termurah ${mktBrand.label}`,
              `${cleanKw} official store terlaris ${mktBrand.label}`
            ]
          : undefined;

      const primaryPayload = buildExaSearchPayload({
        query: queryText,
        domain,
        mode: requestedMode,
        numResults,
        objective,
        systemPrompt,
        outputSchema: EXA_FOUR_MARKET_OUTPUT_SCHEMA,
        additionalQueries,
        userIdentifier: options.userIdentifier
      });

      const primaryTimeout = requestedMode === 'deep' ? 20_000 : 14_000;
      let res = await postExaSearch(apiKey, primaryPayload, primaryTimeout);
      let usedMode: 'deep' | 'deep-lite' | 'auto' = requestedMode;

      // Failover deterministik ke standard auto search bila deep gagal/timeout/rate-limit
      if (!res.ok && requestedMode !== 'auto') {
        const fallbackPayload = buildExaSearchPayload({
          query: cleanKw,
          domain,
          mode: 'auto',
          numResults,
          objective,
          userIdentifier: options.userIdentifier
        });
        res = await postExaSearch(apiKey, fallbackPayload, 9_000);
        usedMode = 'auto';
      }

      return { domain, usedMode, res };
    })
  );

  const latencyMs = Date.now() - t0;
  const seenUrls = new Set<string>();
  const results: ExaMarketplaceMatch[] = [];
  const notices: ExaNoticeItem[] = [];
  let anyOk = false;
  let groundingCount = 0;
  let finalMode: 'deep' | 'deep-lite' | 'auto' | 'none' = 'none';

  for (const outcome of settled) {
    if (outcome.status !== 'fulfilled' || !outcome.value.res.ok) continue;
    anyOk = true;
    const { domain, usedMode, res } = outcome.value;
    if (finalMode === 'none' || usedMode !== 'auto') finalMode = usedMode;

    const data = res.data || {};
    if (Array.isArray(data.notices)) {
      for (const n of data.notices) {
        if (n?.message) notices.push(n);
      }
    }

    const groundingArr = Array.isArray(data.output?.grounding) ? data.output!.grounding! : [];
    groundingCount += groundingArr.length;

    const structuredListings = Array.isArray(data.output?.content?.listings)
      ? data.output!.content!.listings!
      : [];

    const imageByNormUrl = new Map<string, string>();
    for (const r of data.results || []) {
      const rUrl = String(r?.url || '').trim();
      const img = sanitizeExaImageUrl(r?.image);
      if (rUrl && img) {
        const rNorm = rUrl.split('?')[0].replace(/\/+$/, '').toLowerCase();
        imageByNormUrl.set(rNorm, img);
      }
    }

    for (const item of structuredListings) {
      const url = String(item?.url || '').trim();
      if (!url || !/^https?:\/\//i.test(url)) continue;
      const norm = url.split('?')[0].replace(/\/+$/, '').toLowerCase();
      if (seenUrls.has(norm)) continue;
      seenUrls.add(norm);

      const mktKey = normalizeMarketplaceKey(url || domain);
      const brand = MARKETPLACE_BRANDS[mktKey];
      const title = String(item?.title || `${cleanKw} - ${brand.label}`).trim();
      const price = sanitizePriceIdr(item?.priceIdr) ?? extractRupiahPriceFromText(`${title} ${item?.note || ''}`);
      results.push({
        title,
        url,
        marketplace: brand.label,
        marketplaceKey: mktKey,
        price,
        shopName: item?.shopName ? String(item.shopName).trim() : null,
        imageUrl: imageByNormUrl.get(norm) || Array.from(imageByNormUrl.values())[0] || null,
        snippet: String(item?.note || '').slice(0, 220),
        grounded: groundingArr.length > 0
      });
    }

    for (const r of data.results || []) {
      const url = String(r?.url || '').trim();
      if (!url || !/^https?:\/\//i.test(url)) continue;
      const norm = url.split('?')[0].replace(/\/+$/, '').toLowerCase();
      if (seenUrls.has(norm)) continue;
      seenUrls.add(norm);

      const mktKey = normalizeMarketplaceKey(url || domain);
      const brand = MARKETPLACE_BRANDS[mktKey];
      const title = String(r?.title || `Produk ${brand.label}`).trim();
      const highlightText = Array.isArray(r?.highlights)
        ? r.highlights.join(' ')
        : String(r?.text || '');
      const snippet = highlightText.slice(0, 220);
      results.push({
        title,
        url,
        marketplace: brand.label,
        marketplaceKey: mktKey,
        price: extractRupiahPriceFromText(`${title} ${highlightText}`),
        shopName: null,
        imageUrl: sanitizeExaImageUrl(r?.image),
        snippet,
        grounded: false
      });
    }
  }

  results.sort((a, b) => (a.price ?? Number.MAX_SAFE_INTEGER) - (b.price ?? Number.MAX_SAFE_INTEGER));
  const marketplaceSummary = buildFourMarketSummary(results, options.referencePrice ?? null);

  return {
    ok: true,
    results,
    marketplaceSummary,
    exaMode: finalMode,
    status: anyOk ? `OK (${results.length} hasil · ${finalMode})` : 'EXA_UNAVAILABLE',
    latencyMs,
    groundingCount,
    notices: notices.slice(0, 4)
  };
}

export function buildFourMarketSummary(
  matches: ExaMarketplaceMatch[],
  referencePrice: number | null
): ExaMarketplaceSummarySlot[] {
  const ref = referencePrice && referencePrice > 0 ? Math.round(referencePrice) : null;

  return MARKETPLACE_BRAND_ORDER.map((key) => {
    const brand = MARKETPLACE_BRANDS[key];
    const items = matches.filter((m) => normalizeMarketplaceKey(m.marketplace || m.url) === key);
    const priced = items.filter((m) => typeof m.price === 'number' && (m.price as number) > 0);
    const sortedPriced = [...priced].sort((a, b) => (a.price as number) - (b.price as number));
    const bestItem = sortedPriced[0] || items[0] || null;
    const prices = sortedPriced.map((p) => p.price as number);
    const minPrice = prices.length > 0 ? prices[0] : null;
    const medianPrice = computeMedian(prices);
    const diffFromRefIdr = ref && minPrice ? minPrice - ref : null;
    const diffFromRefPct = ref && minPrice ? Math.round(((minPrice - ref) / ref) * 100) : null;

    const firstImg = bestItem?.imageUrl || items.find((m) => m.imageUrl)?.imageUrl || null;
    return {
      key,
      marketplace: brand.label,
      count: items.length,
      minPrice,
      medianPrice,
      topUrl: bestItem?.url || null,
      topTitle: bestItem?.title || null,
      topImageUrl: firstImg,
      shopName: bestItem?.shopName || null,
      diffFromRefIdr,
      diffFromRefPct
    };
  });
}

const SEO_SPAM_STOPWORDS = new Set([
  'cod', 'termurah', 'murah', 'promo', 'diskon', 'terlaris', 'viral', 'original', 'ori',
  '100', 'ready', 'stock', 'stok', 'gratis', 'free', 'ongkir', 'flash', 'sale', 'bayar',
  'ditempat', 'tempat', 'bisa', 'terbaru', 'kekinian', 'hits', 'import', 'impor', 'premium',
  'best', 'seller', 'garansi', 'resmi', 'official', 'store', 'mall', 'realpict', 'real',
  'pict', 'berkualitas', 'bagus', 'awet', 'super', 'mega', 'big', 'hemat', 'paket',
  'bundling', 'bonus', 'dan', 'atau', 'untuk', 'dengan', 'yang', 'dari', 'di', 'ke',
  'terbaik', 'lengkap', 'murmer', 'grosir', 'eceran', 'ecer', 'dropship', 'reseller',
  'new', 'hot', 'top', 'sale', 'disc', 'off', 'cashback', 'voucher', 'bestseller'
]);

/**
 * Menyaring judul produk panjang penuh spam SEO menjadi 4-6 kata inti produk
 * agar pencarian ulasan nyata di Exa tidak menghasilkan 0 hasil.
 */
export function distillProductReviewQuery(rawTitle: string): string {
  const cleaned = String(rawTitle || '')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';

  const tokens = cleaned.split(/\s+/);
  const seen = new Set<string>();
  const core: string[] = [];

  for (const tok of tokens) {
    const low = tok.toLowerCase().replace(/^-+|-+$/g, '');
    if (!low || low.length < 2) continue;
    if (/^\d+%?$/.test(low)) continue;
    if (SEO_SPAM_STOPWORDS.has(low)) continue;
    if (seen.has(low)) continue;
    seen.add(low);
    core.push(tok.replace(/^-+|-+$/g, ''));
    if (core.length >= 6) break;
  }

  if (core.length >= 4) {
    return core.slice(0, 6).join(' ');
  }

  // Fallback jika judul sangat pendek atau banyak angka model (mis. "A55 5G"): ambil hingga 6 token terbersih
  const fallback: string[] = [];
  const seenFb = new Set<string>();
  for (const tok of tokens) {
    const low = tok.toLowerCase();
    if (!low || SEO_SPAM_STOPWORDS.has(low) || seenFb.has(low)) continue;
    seenFb.add(low);
    fallback.push(tok);
    if (fallback.length >= 6) break;
  }
  return (fallback.length > 0 ? fallback : tokens.slice(0, 5)).join(' ').trim();
}

function extractComplaintSnippetsFromHighlights(
  results: Array<{ title?: string; url?: string; highlights?: string[]; text?: string }>,
  marketplaceLabel: string,
  seenIssues: Set<string>
): ExaRealComplaintMatch[] {
  const out: ExaRealComplaintMatch[] = [];
  const cueRegex =
    /\b(bahan|jahitan|kualitas|kurang|tipis|rusak|cacat|pengiriman|packing|kemasan|warna|ukuran|kekecilan|kebesaran|beda|salah|pecah|bocor|kecewa|panas|baterai|suara|lem|sobek|penyok|lama|lambat|retur|komplain|tapi|namun|sayang|minus|kekurangan|kelebihan|nyaman|bagus)\b/i;
  const complaintToneRegex =
    /\b(kurang|tipis|rusak|cacat|kekecilan|kebesaran|beda|salah|pecah|bocor|kecewa|sobek|penyok|lama|lambat|komplain|minus|kekurangan|panas|jelek|longgar|seret|tidak sesuai)\b/i;
  const boilerplateRegex =
    /\b(login|daftar|keranjang|gratis ongkir|cicilan|shopee garansi|download aplikasi|kebijakan privasi|syarat dan ketentuan|tentang kami)\b/i;

  for (const r of results || []) {
    const url = String(r?.url || '').trim();
    const chunks = [
      ...(Array.isArray(r?.highlights) ? r.highlights : []),
      ...(typeof r?.text === 'string' && r.text.length > 20 ? r.text.split(/[.!?\n]+/).slice(0, 6) : [])
    ];
    for (const rawChunk of chunks) {
      const sentence = String(rawChunk || '').replace(/\s+/g, ' ').trim();
      if (sentence.length < 22 || sentence.length > 320) continue;
      if (boilerplateRegex.test(sentence)) continue;
      if (!cueRegex.test(sentence)) continue;
      const normKey = sentence.toLowerCase().slice(0, 60);
      if (seenIssues.has(normKey)) continue;
      seenIssues.add(normKey);
      const isNegative = complaintToneRegex.test(sentence);
      out.push({
        variant: null,
        issue: sentence.slice(0, 260),
        rating: isNegative ? 2 : 4,
        url: /^https?:\/\//i.test(url) ? url : '',
        marketplace: marketplaceLabel
      });
      if (out.length >= 6) return out;
    }
  }
  return out;
}

export async function searchRealProductComplaintsExa(
  productTitle: string,
  preferredMarketplace?: string
): Promise<ExaRealComplaintSearchResult> {
  const cleanTitle = String(productTitle || '').trim();
  if (!cleanTitle || cleanTitle.length < 2) {
    return {
      ok: true,
      complaints: [],
      sources: [],
      status: 'EMPTY_TITLE',
      exaMode: 'none',
      latencyMs: 0
    };
  }

  const apiKey = process.env.EXA_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: true,
      complaints: [],
      sources: [],
      status: 'EXA_KEY_UNSET',
      exaMode: 'none',
      latencyMs: 0
    };
  }

  const coreQuery = distillProductReviewQuery(cleanTitle) || cleanTitle.slice(0, 60);
  const targetKey = preferredMarketplace ? normalizeMarketplaceKey(preferredMarketplace) : 'shopee';
  const orderedKeys: MarketplaceBrandKey[] = [
    targetKey,
    ...MARKETPLACE_BRAND_ORDER.filter((k) => k !== targetKey)
  ].slice(0, 2);

  const t0 = Date.now();
  const settled = await Promise.allSettled(
    orderedKeys.map(async (k) => {
      const brand = MARKETPLACE_BRANDS[k];
      const objective = `Cari ulasan nyata pembeli Indonesia (bintang 1-3 atau kekurangan varian/kemasan/kualitas) untuk produk "${coreQuery}" di ${brand.domain}. Kembalikan hanya keluhan yang benar-benar tertulis di halaman beserta URL aslinya.`;
      const payload = buildExaSearchPayload({
        query: `ulasan review kekurangan keluhan ${coreQuery} ${brand.label}`,
        domain: brand.domain,
        mode: 'deep-lite',
        numResults: 4,
        objective,
        systemPrompt: 'Hanya rangkum keluhan nyata dari halaman ulasan/listing produk; jangan mengarang jika tidak ditemukan.',
        outputSchema: EXA_REAL_COMPLAINTS_OUTPUT_SCHEMA
      });
      let res = await postExaSearch(apiKey, payload, 12_000);
      let usedMode: 'deep-lite' | 'auto' = 'deep-lite';
      if (!res.ok) {
        const fallback = buildExaSearchPayload({
          query: `review ulasan kekurangan ${coreQuery}`,
          domain: brand.domain,
          mode: 'auto',
          numResults: 4,
          objective
        });
        res = await postExaSearch(apiKey, fallback, 8_000);
        usedMode = 'auto';
      }
      return { brand, usedMode, res };
    })
  );

  const complaints: ExaRealComplaintMatch[] = [];
  const sources: Array<{ title: string; url: string; marketplace: string }> = [];
  const seenIssues = new Set<string>();
  let anyOk = false;
  let exaMode: 'deep-lite' | 'auto' | 'none' = 'none';

  for (const outcome of settled) {
    if (outcome.status !== 'fulfilled' || !outcome.value.res.ok) continue;
    anyOk = true;
    const { brand, usedMode, res } = outcome.value;
    if (exaMode === 'none' || usedMode === 'deep-lite') exaMode = usedMode;

    const rawComplaints = res.data?.output?.content?.complaints || [];
    for (const c of rawComplaints) {
      const issue = String(c?.issue || '').trim();
      const url = String(c?.url || '').trim();
      if (!issue || issue.length < 8) continue;
      const normKey = issue.toLowerCase().slice(0, 60);
      if (seenIssues.has(normKey)) continue;
      seenIssues.add(normKey);
      const ratingNum = Number(c?.rating);
      complaints.push({
        variant: c?.variant ? String(c.variant).trim() : null,
        issue,
        rating: Number.isFinite(ratingNum) && ratingNum >= 1 && ratingNum <= 5 ? Math.round(ratingNum) : 2,
        url: /^https?:\/\//i.test(url) ? url : '',
        marketplace: brand.label
      });
    }

    // Jika structured complaints masih kosong/sedikit (misal saat mode auto), ekstrak kutipan ulasan dari highlights
    if (complaints.length < 3 && Array.isArray(res.data?.results) && res.data.results.length > 0) {
      const hlMatches = extractComplaintSnippetsFromHighlights(res.data.results, brand.label, seenIssues);
      complaints.push(...hlMatches);
    }

    for (const r of res.data?.results || []) {
      const url = String(r?.url || '').trim();
      if (!url || !/^https?:\/\//i.test(url)) continue;
      if (!sources.some((s) => s.url === url)) {
        sources.push({
          title: String(r?.title || cleanTitle).trim(),
          url,
          marketplace: brand.label
        });
      }
    }
  }

  // Fallback terbuka lintas web ulasan Indonesia bila pencarian domain marketplace menghasilkan 0 keluhan
  if (complaints.length === 0) {
    const broadPayload: Record<string, unknown> = {
      query: `review jujur kekurangan kelebihan ${coreQuery} indonesia`,
      type: 'auto',
      numResults: 4,
      contents: { highlights: true }
    };
    const broadRes = await postExaSearch(apiKey, broadPayload, 8_000);
    if (broadRes.ok && Array.isArray(broadRes.data?.results)) {
      anyOk = true;
      if (exaMode === 'none') exaMode = 'auto';
      const hlMatches = extractComplaintSnippetsFromHighlights(broadRes.data.results, 'Web Ulasan', seenIssues);
      complaints.push(...hlMatches);
      for (const r of broadRes.data.results) {
        const url = String(r?.url || '').trim();
        if (!url || !/^https?:\/\//i.test(url)) continue;
        if (!sources.some((s) => s.url === url)) {
          sources.push({
            title: String(r?.title || coreQuery).trim(),
            url,
            marketplace: 'Web Ulasan'
          });
        }
      }
    }
  }

  return {
    ok: true,
    complaints: complaints.slice(0, 10),
    sources: sources.slice(0, 6),
    status: anyOk ? `OK (${complaints.length} ulasan nyata · kueri "${coreQuery}")` : 'EXA_UNAVAILABLE',
    exaMode,
    latencyMs: Date.now() - t0
  };
}
