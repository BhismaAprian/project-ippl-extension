import { NextResponse } from 'next/server';
import { callGeminiJson, callGroqJson, searchExaCrossMarket } from '@/lib/server/ai-providers';
import type {
  StoreMirrorCatalogGap,
  StoreMirrorPlatformItem,
  StoreMirrorResponse
} from '@/lib/extension-bridge';

export const maxDuration = 60;

interface StoreMirrorRequest {
  shopName?: string;
  shopSlug?: string;
  sourceMarketplace?: string;
  shopAvgPrice?: number;
  topProducts?: Array<{ title?: string; price?: number; soldCount?: number; url?: string }>;
  localMatches?: Array<{
    marketplace: string;
    matched: boolean;
    confidence?: 'HIGH' | 'MEDIUM' | 'LOW';
    shopName?: string | null;
    shopUrl?: string | null;
    avgPrice?: number | null;
    priceDiffPct?: number | null;
    catalogGaps?: StoreMirrorCatalogGap[];
  }>;
}

interface StoreMirrorAiSummary {
  summary?: string;
  catalogGaps?: StoreMirrorCatalogGap[];
}

function normalizeMarketKey(raw: string): 'shopee' | 'tokopedia' | 'lazada' | 'blibli' {
  const low = String(raw || '').toLowerCase();
  if (low.includes('tokopedia')) return 'tokopedia';
  if (low.includes('lazada')) return 'lazada';
  if (low.includes('blibli')) return 'blibli';
  return 'shopee';
}

/**
 * Endpoint `POST /api/ai/store-mirror` untuk melacak jejak toko kompetitor di 4 marketplace
 * (Shopee, Tokopedia, Lazada, Blibli) via Exa Deep Search dan mengidentifikasi celah katalog.
 * @param request - HTTP Request berformat JSON (`StoreMirrorRequest`).
 * @returns Respons JSON `StoreMirrorResponse` berisi `platforms`, `marketplaceSummary`, dan `catalogGaps`.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as StoreMirrorRequest;
    const shopName = String(body?.shopName || '').trim();
    const shopSlug = String(body?.shopSlug || '').trim();
    const sourceMarketplace = normalizeMarketKey(String(body?.sourceMarketplace || 'shopee'));
    const topProducts = Array.isArray(body?.topProducts) ? body.topProducts.slice(0, 10) : [];

    if (!shopName || shopName.length < 2) {
      return NextResponse.json(
        { ok: false, error: 'Nama toko wajib diisi minimal 2 karakter.' },
        { status: 400 }
      );
    }

    const basePrices = topProducts.map((p) => Number(p.price) || 0).filter((n) => n > 0);
    const sourceAvgPrice =
      Number(body?.shopAvgPrice) > 0
        ? Math.round(Number(body.shopAvgPrice))
        : basePrices.length > 0
          ? Math.round(basePrices.reduce((a, b) => a + b, 0) / basePrices.length)
          : 0;

    const localByMkt = new Map<string, NonNullable<StoreMirrorRequest['localMatches']>[number]>();
    for (const m of body?.localMatches || []) {
      if (m && m.marketplace) localByMkt.set(normalizeMarketKey(m.marketplace), m);
    }

    const domainByMkt: Record<string, string> = {
      shopee: 'shopee.co.id',
      tokopedia: 'tokopedia.com',
      lazada: 'lazada.co.id',
      blibli: 'blibli.com'
    };

    const missingDomains = (['shopee', 'tokopedia', 'lazada', 'blibli'] as const)
      .filter((m) => m !== sourceMarketplace && !localByMkt.get(m)?.matched)
      .map((m) => domainByMkt[m]);

    const exaQuery = shopSlug && shopSlug !== shopName ? `${shopName} ${shopSlug}` : shopName;
    const exa = missingDomains.length > 0
      ? await searchExaCrossMarket(exaQuery, missingDomains, 8, {
          mode: 'deep',
          referencePrice: sourceAvgPrice || null,
          kind: 'store'
        })
      : { ok: false, status: 'LOCAL_ONLY', exaMode: 'none' as const, exaModeUsed: 'none' as const, groundingCount: 0, notices: [], latencyMs: 0, results: [] };

    const exaByMkt = new Map<string, typeof exa.results>();
    for (const item of exa.results) {
      const key = normalizeMarketKey(item.marketplace);
      const list = exaByMkt.get(key) || [];
      list.push(item);
      exaByMkt.set(key, list);
    }

    const markets: Array<'shopee' | 'tokopedia' | 'lazada' | 'blibli'> = [
      'shopee',
      'tokopedia',
      'lazada',
      'blibli'
    ];

    const platforms: StoreMirrorPlatformItem[] = markets.map((mkt) => {
      if (mkt === sourceMarketplace) {
        return {
          marketplace: mkt,
          matched: true,
          confidence: 'HIGH',
          shopName,
          shopUrl: null,
          avgPrice: sourceAvgPrice || null,
          priceDiffPct: 0,
          source: 'local_snapshot',
          sampleProducts: topProducts.slice(0, 3).map((p) => ({
            title: String(p.title || ''),
            price: Number(p.price) || 0,
            url: String(p.url || '')
          }))
        };
      }

      const local = localByMkt.get(mkt);
      if (local && local.matched) {
        return {
          marketplace: mkt,
          matched: true,
          confidence: local.confidence || 'HIGH',
          shopName: local.shopName || shopName,
          shopUrl: local.shopUrl || null,
          avgPrice: typeof local.avgPrice === 'number' ? local.avgPrice : null,
          priceDiffPct: typeof local.priceDiffPct === 'number' ? local.priceDiffPct : null,
          source: 'local_snapshot',
          sampleProducts: []
        };
      }

      const found = exaByMkt.get(mkt) || [];
      if (found.length > 0) {
        const prices = found.map((f) => Number(f.price) || 0).filter((n) => n > 0);
        const avgPrice =
          prices.length > 0
            ? Math.round(prices.reduce((a, b) => a + b, 0) / prices.length)
            : null;
        const priceDiffPct =
          avgPrice && sourceAvgPrice > 0
            ? Math.round(((avgPrice - sourceAvgPrice) / sourceAvgPrice) * 1000) / 10
            : null;
        return {
          marketplace: mkt,
          matched: true,
          confidence: found.length >= 2 ? 'MEDIUM' : 'LOW',
          shopName,
          shopUrl: found[0]?.url || null,
          avgPrice,
          priceDiffPct,
          source: 'exa_gemini',
          sampleProducts: found.slice(0, 3).map((f) => ({
            title: f.title,
            price: Number(f.price) || 0,
            url: f.url
          }))
        };
      }

      return {
        marketplace: mkt,
        matched: false,
        confidence: 'LOW',
        shopName: null,
        shopUrl: null,
        avgPrice: null,
        priceDiffPct: null,
        source: 'deterministic_fallback',
        sampleProducts: []
      };
    });

    const deterministicGaps: StoreMirrorCatalogGap[] = [];
    for (const m of Array.from(localByMkt.values())) {
      for (const gap of m.catalogGaps || []) {
        deterministicGaps.push(gap);
      }
    }
    if (deterministicGaps.length === 0) {
      const missingMarkets = platforms.filter((p) => !p.matched).map((p) => p.marketplace);
      for (const prod of topProducts.slice(0, 3)) {
        if (!prod.title) continue;
        deterministicGaps.push({
          title: prod.title,
          availableOn: sourceMarketplace,
          missingOn: missingMarkets[0] || 'tokopedia',
          estPrice: Number(prod.price) || 0,
          reason:
            missingMarkets.length > 0
              ? `SKU laku di ${sourceMarketplace}, berpotensi ekspansi ke ${missingMarkets.join(', ')}`
              : `SKU utama pada etalase ${shopName}`
        });
      }
    }

    const matchedPlatforms = platforms.filter((p) => p.matched).map((p) => p.marketplace);
    let provider = 'deterministic';
    let summary =
      matchedPlatforms.length > 1
        ? `Toko "${shopName}" terdeteksi pada ${matchedPlatforms.length} marketplace (${matchedPlatforms.join(', ')}). Bandingkan selisih harga dan selisih SKU di daftar celah katalog.`
        : `Toko "${shopName}" baru terdeteksi di ${sourceMarketplace}; belum ditemukan cerminan langsung di 3 marketplace lain sehingga peluang ekspansi kanal masih terbuka.`;
    let catalogGaps = deterministicGaps.slice(0, 5);

    if (exa.results.length > 0 || topProducts.length > 0) {
      const prompt = `Analisis keberadaan Cross-Platform Store Mirroring untuk toko "${shopName}" (asal: ${sourceMarketplace}).
Bahasa Indonesia baku, ringkas, faktual, tanpa istilah promosi subjektif.
Hasil pencocokan per marketplace: ${JSON.stringify(platforms)}
Sampel produk teratas toko: ${JSON.stringify(topProducts.slice(0, 5))}
Celah katalog awal: ${JSON.stringify(catalogGaps)}

Kembalikan HANYA JSON valid:
{
  "summary": "ringkasan 2 kalimat posisi harga dan kanal toko lintas 4 marketplace",
  "catalogGaps": [
    {
      "title": "nama SKU",
      "availableOn": "shopee",
      "missingOn": "lazada",
      "estPrice": 45000,
      "reason": "alasan singkat 1 kalimat"
    }
  ]
}`;

      const gem = await callGeminiJson<StoreMirrorAiSummary>(prompt, 9_000);
      if (gem?.summary) {
        provider = 'gemini';
        summary = gem.summary;
        if (Array.isArray(gem.catalogGaps) && gem.catalogGaps.length > 0) {
          catalogGaps = gem.catalogGaps.slice(0, 5);
        }
      } else {
        const groq = await callGroqJson<StoreMirrorAiSummary>(
          'Anda adalah analis pasar e-commerce Indonesia yang faktual. Kembalikan hanya JSON valid.',
          prompt,
          9_000
        );
        if (groq?.summary) {
          provider = 'groq';
          summary = groq.summary;
          if (Array.isArray(groq.catalogGaps) && groq.catalogGaps.length > 0) {
            catalogGaps = groq.catalogGaps.slice(0, 5);
          }
        }
      }
    }

    const payload: StoreMirrorResponse = {
      ok: true,
      provider,
      shopName,
      sourceMarketplace,
      platforms,
      catalogGaps,
      summary,
      generatedAt: new Date().toISOString()
    };

    return NextResponse.json(payload);
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Gagal menganalisis cermin toko' },
      { status: 500 }
    );
  }
}
