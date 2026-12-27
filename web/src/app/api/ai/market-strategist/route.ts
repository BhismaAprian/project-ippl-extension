import { NextResponse } from 'next/server';
import { callGeminiJson, callGroqJson, searchExaCrossMarket } from '@/lib/server/ai-providers';
import { formatRp, type AnalyticsBucket, type DashboardKpis } from '@/lib/market-analytics';

export const maxDuration = 60;

interface MarketStrategistRequest {
  keyword?: string;
  marketplace?: string;
  kpis?: DashboardKpis;
  ageBuckets?: AnalyticsBucket[];
  priceBuckets?: AnalyticsBucket[];
  topProducts?: Array<{
    title: string;
    price: number;
    monthlyRevenueEst?: number;
    rating?: number | null;
    listingAgeMonths?: number;
  }>;
}

interface StrategyLlmResponse {
  recommendedEntryPrice?: number;
  sweetSpotReason?: string;
  marketGap?: string;
  differentiationStrategies?: string[];
  riskNote?: string;
}

/**
 * Endpoint `POST /api/ai/market-strategist` untuk menyusun strategi masuk pasar (harga masuk,
 * celah pasar, diferensiasi) berbasis KPI sesi riset kata kunci + Exa Deep Search 4 marketplace.
 * @param request - HTTP Request berformat JSON (`MarketStrategistRequest`).
 * @returns Respons JSON berisi strategi pasar terstruktur, `marketplaceSummary`, dan `exaModeUsed`.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as MarketStrategistRequest;
    const keyword = String(body?.keyword || '').trim();
    if (!keyword) {
      return NextResponse.json({ ok: false, error: 'Parameter keyword wajib diisi.' }, { status: 400 });
    }

    const marketplace = String(body.marketplace || 'shopee').toLowerCase();
    const kpis = body.kpis;
    const ageBuckets = Array.isArray(body.ageBuckets) ? body.ageBuckets : [];
    const priceBuckets = Array.isArray(body.priceBuckets) ? body.priceBuckets : [];
    const topProducts = Array.isArray(body.topProducts) ? body.topProducts.slice(0, 12) : [];

    // 1. Exa Cross-Market Grounding (Shopee, Tokopedia, Lazada, Blibli via Exa Deep Search)
    const exa = await searchExaCrossMarket(
      keyword,
      ['shopee.co.id', 'tokopedia.com', 'lazada.co.id', 'blibli.com'],
      8,
      { mode: 'deep', referencePrice: kpis?.medianPrice || null, kind: 'product' }
    );

    const peakPriceBucket = priceBuckets.length > 0
      ? priceBuckets.reduce((best, cur) => (cur.revenue30d > best.revenue30d ? cur : best), priceBuckets[0])
      : null;
    const youngSharePct = ageBuckets.slice(0, 3).reduce((acc, b) => acc + (b.sharePct || 0), 0);
    const fallbackPrice = kpis?.medianPrice || kpis?.minPrice || 0;

    // 2. Gemini 2.5 Flash (+ failover Groq)
    const prompt = `Anda adalah Analis Strategi Pasar E-Commerce Indonesia.
Tugas: Berikan analisis taktis berbasis data nyata berikut dalam Bahasa Indonesia baku tanpa kata promosi subjektif.
Kata kunci: "${keyword}" (${marketplace.toUpperCase()})
Ringkasan 8 KPI: ${JSON.stringify(kpis || {})}
Distribusi Umur Listing: ${JSON.stringify(ageBuckets.map((b) => ({ label: b.label, count: b.count, sharePct: b.sharePct })))}
Distribusi Rentang Harga: ${JSON.stringify(priceBuckets.map((b) => ({ label: b.label, count: b.count, sharePct: b.sharePct })))}
Top Produk SRP: ${JSON.stringify(topProducts)}
Referensi Lintas Marketplace Exa (${exa.results.length} hasil): ${JSON.stringify(exa.results.slice(0, 8).map((r) => ({ title: r.title, marketplace: r.marketplace, price: r.price })))}

Kembalikan HANYA JSON valid:
{
  "recommendedEntryPrice": number,
  "sweetSpotReason": "alasan ringkas 1-2 kalimat berdasarkan data rentang harga",
  "marketGap": "celah pasar konkret berdasarkan umur listing dan kompetitor lintas marketplace",
  "differentiationStrategies": ["strategi 1", "strategi 2", "strategi 3"],
  "riskNote": "risiko utama yang perlu diantisipasi penjual"
}`;

    let provider: 'gemini' | 'groq' | 'deterministic' = 'deterministic';
    let aiResult = await callGeminiJson<StrategyLlmResponse>(prompt, 10_000);
    if (aiResult && aiResult.marketGap) {
      provider = 'gemini';
    } else {
      aiResult = await callGroqJson<StrategyLlmResponse>(
        'Anda analis strategi pasar e-commerce Indonesia yang hanya mengembalikan JSON valid berbasis data.',
        prompt,
        10_000
      );
      if (aiResult && aiResult.marketGap) {
        provider = 'groq';
      }
    }

    const recommendedEntryPrice = Number(aiResult?.recommendedEntryPrice) > 0
      ? Math.round(Number(aiResult?.recommendedEntryPrice))
      : fallbackPrice;

    const sweetSpotReason = aiResult?.sweetSpotReason?.trim() || (
      peakPriceBucket
        ? `Rentang ${peakPriceBucket.label} menyerap ${peakPriceBucket.sharePct}% estimasi omzet pasar (${peakPriceBucket.count} produk), sehingga titik masuk dekat ${formatRp(recommendedEntryPrice)} paling rasional.`
        : `Titik harga masuk disarankan di sekitar median pasar ${formatRp(recommendedEntryPrice)}.`
    );

    const marketGap = aiResult?.marketGap?.trim() || (
      youngSharePct >= 25
        ? `Listing baru (<6 bulan) telah menyumbang ~${youngSharePct}% estimasi omzet. Ada ruang masuk bagi produk baru dengan foto perbandingan varian dan pengiriman cepat.`
        : `Pemain lama masih mendominasi (~${100 - youngSharePct}% omzet). Celah paling aman adalah menyasar sub-varian spesifik dan menutup kelemahan ulasan bintang 1–2 kompetitor.`
    );

    const differentiationStrategies = Array.isArray(aiResult?.differentiationStrategies) && aiResult.differentiationStrategies.length > 0
      ? aiResult.differentiationStrategies.slice(0, 3).map((s) => String(s).trim()).filter(Boolean)
      : [
          `Posisikan harga di rentang sweet spot ${peakPriceBucket?.label || formatRp(recommendedEntryPrice)} sambil memastikan margin bersih >= 20% di Competitor Lab.`,
          'Sertakan tabel ukuran/spesifikasi aktual pada slide foto ke-2 untuk menekan retur akibat salah varian.',
          'Gunakan paket bundling (2-pack atau pelengkap esensial) guna menaikkan nilai transaksi rata-rata dan ruang biaya iklan.'
        ];

    const riskNote = aiResult?.riskNote?.trim() ||
      'Waspadai perang harga pada segmen termurah; pantau biaya admin & promo marketplace agar Break-Even ROAS tetap terjangkau.';

    return NextResponse.json({
      ok: true,
      provider,
      exaMode: exa.exaMode,
      exaModeUsed: exa.exaModeUsed,
      exaStatus: exa.status,
      exaLatencyMs: exa.latencyMs,
      notices: exa.notices,
      marketplaceSummary: exa.marketplaceSummary,
      exaReferences: exa.results.slice(0, 20),
      recommendedEntryPrice,
      sweetSpotReason,
      marketGap,
      differentiationStrategies,
      riskNote
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: (err as Error).message || 'Gagal menjalankan agen Market Strategist.' },
      { status: 500 }
    );
  }
}
