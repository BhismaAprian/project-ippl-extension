import { NextResponse } from 'next/server';
import { callGeminiJson, callGroqJson, searchExaCrossMarket } from '@/lib/server/ai-providers';
import { computeCrossMarketArbitrageSummary, formatRp } from '@/lib/market-analytics';

export const maxDuration = 60;

interface ArbitrageRequest {
  query?: string;
  mode?: 'seller' | 'buyer';
  deep?: boolean;
  referencePrice?: number | null;
  targetCogs?: number | null;
  marketplace?: string;
}

interface ArbitrageAiResponse {
  summaryNote?: string;
  recommendedAction?: string;
}

/**
 * Endpoint `POST /api/ai/arbitrage-finder` untuk memindai seluruh listing produk relevan
 * lintas 4 marketplace (Shopee, Tokopedia, Lazada, Blibli) via Exa Deep Search,
 * menghitung selisih harga/arbitrase, dan menyusun rekomendasi taktis AI.
 * @param request - HTTP Request berformat JSON (`ArbitrageRequest`).
 * @returns Respons JSON berisi `marketplaceSummary`, `matches`, `summary`, `exaModeUsed`, dan `notices`.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as ArbitrageRequest;
    const query = String(body?.query || '').trim();
    const mode: 'seller' | 'buyer' = body?.mode === 'buyer' ? 'buyer' : 'seller';
    const referencePrice = Number(body?.referencePrice) > 0 ? Math.round(Number(body?.referencePrice)) : null;
    const targetCogs = Number(body?.targetCogs) > 0 ? Math.round(Number(body?.targetCogs)) : null;

    if (!query || query.length < 2) {
      return NextResponse.json(
        { ok: false, error: 'Kata kunci atau nama produk wajib diisi minimal 2 karakter.' },
        { status: 400 }
      );
    }

    const exa = await searchExaCrossMarket(
      query,
      ['shopee.co.id', 'tokopedia.com', 'lazada.co.id', 'blibli.com'],
      8,
      {
        mode: body?.deep === false ? 'deep-lite' : 'deep',
        referencePrice,
        kind: 'product'
      }
    );

    const matches = [...exa.results].sort((a, b) => {
      const ap = a.price ?? Number.MAX_SAFE_INTEGER;
      const bp = b.price ?? Number.MAX_SAFE_INTEGER;
      return ap - bp;
    });

    const pricedMatches = matches.filter((m) => typeof m.price === 'number' && (m.price as number) > 0);
    const arbitrage = computeCrossMarketArbitrageSummary(pricedMatches);
    const cheapestMatch = pricedMatches[0] || matches[0] || null;
    const marketplaceSummary = exa.marketplaceSummary;
    const noticesNote =
      exa.notices && exa.notices.length > 0
        ? `\nCatatan Pencarian Exa: ${exa.notices.map((n) => n.message || n.code).filter(Boolean).join('; ')}`
        : '';

    const prompt = `Ringkas peluang harga lintas 4 marketplace Indonesia (Bahasa Indonesia baku, faktual, tanpa kata promosi subjektif).
Mode pengguna: ${mode === 'buyer' ? 'PEMBELI (mencari harga termurah & nilai terbaik)' : 'PENJUAL (mencari selisih harga / arbitrage antar platform)'}
Produk dicari: "${query}"
Harga Referensi Saat Ini: ${referencePrice ? formatRp(referencePrice) : 'tidak ada'}
Target HPP Penjual: ${targetCogs ? formatRp(targetCogs) : 'tidak diisi'}
Ringkasan Numerik: Termurah ${arbitrage.lowestPrice ? formatRp(arbitrage.lowestPrice) : '-'}, Median ${arbitrage.medianPrice ? formatRp(arbitrage.medianPrice) : '-'}, Termahal ${arbitrage.highestPrice ? formatRp(arbitrage.highestPrice) : '-'}, Spread ${arbitrage.spreadPct}%
Daftar Temuan Exa (${exa.exaMode}): ${JSON.stringify(matches.slice(0, 8))}${noticesNote}

Kembalikan HANYA JSON valid:
{
  "summaryNote": "ringkasan selisih harga atau ketiadaan harga eksplisit dari hasil Exa maksimal 2 kalimat",
  "recommendedAction": "rekomendasi langkah taktis untuk ${mode === 'buyer' ? 'pembeli memilih toko yang aman' : 'penjual menentukan marketplace dan titik harga jual'} maksimal 2 kalimat"
}`;

    let provider: 'gemini' | 'groq' | 'deterministic' = 'deterministic';
    let aiResult: ArbitrageAiResponse | null = null;
    if (matches.length > 0) {
      aiResult = await callGeminiJson<ArbitrageAiResponse>(prompt, 9_000);
      if (aiResult?.summaryNote) {
        provider = 'gemini';
      } else {
        aiResult = await callGroqJson<ArbitrageAiResponse>(
          'Anda adalah analis harga e-commerce faktual Indonesia. Kembalikan hanya JSON valid.',
          prompt,
          9_000
        );
        if (aiResult?.summaryNote) provider = 'groq';
      }
    }

    const savingsAmount =
      referencePrice && cheapestMatch?.price && cheapestMatch.price < referencePrice
        ? referencePrice - cheapestMatch.price
        : 0;

    let fallbackSummary = '';
    let fallbackAction = '';
    if (exa.status === 'EXA_KEY_UNSET') {
      fallbackSummary =
        'EXA_API_KEY belum terpasang di server Web App sehingga pencarian lintas marketplace langsung belum dapat ditarik.';
      fallbackAction =
        'Tambahkan EXA_API_KEY di berkas web/.env.local lalu uji koneksi melalui menu Kelola API (/settings/api).';
    } else if (pricedMatches.length === 0 && matches.length > 0) {
      fallbackSummary = `Ditemukan ${matches.length} listing di ${marketplaceSummary.filter((x) => x.count > 0).map((x) => x.marketplace).join(', ')}, namun nominal harga tidak tercantum di cuplikan indeks.`;
      fallbackAction =
        'Buka tautan produk termirip untuk memverifikasi harga varian aktif dan ongkos kirim.';
    } else if (pricedMatches.length > 0) {
      fallbackSummary = `Dari ${pricedMatches.length} listing berharga eksplisit, harga terendah berada di ${cheapestMatch?.marketplace} (${formatRp(arbitrage.lowestPrice)}) dan median pasar di ${formatRp(arbitrage.medianPrice)} dengan rentang selisih ${arbitrage.spreadPct}%.`;
      fallbackAction =
        mode === 'buyer'
          ? savingsAmount > 0
            ? `Listing di ${cheapestMatch?.marketplace} berpotensi hemat ${formatRp(savingsAmount)} dibanding harga referensi; cek rating toko dan video unboxing.`
            : 'Bandingkan ongkir dan voucher gratis ongkir sebelum checkout di platform pilihan Anda.'
          : targetCogs && arbitrage.medianPrice > targetCogs
            ? `Median harga lintas marketplace (${formatRp(arbitrage.medianPrice)}) masih di atas HPP (${formatRp(targetCogs)}); uji posisi harga sedikit di bawah median pada platform dengan pesaing paling sedikit.`
            : 'Pertimbangkan bundling atau pembeda kemasan agar tidak terjebak perang harga di angka terbawah.';
    } else {
      fallbackSummary = `Belum ditemukan hasil indeks untuk kata kunci "${query}" saat ini.`;
      fallbackAction = 'Persingkat kata kunci menjadi 2-4 kata inti produk tanpa kode SKU internal.';
    }

    return NextResponse.json({
      ok: true,
      provider,
      exaMode: exa.exaMode,
      exaModeUsed: exa.exaModeUsed,
      exaStatus: exa.status,
      exaLatencyMs: exa.latencyMs,
      groundingCount: exa.groundingCount,
      notices: exa.notices,
      query,
      mode,
      arbitrage,
      savingsAmount,
      cheapestMatch,
      marketplaceSummary,
      matches,
      summaryNote: aiResult?.summaryNote?.trim() || fallbackSummary,
      recommendedAction: aiResult?.recommendedAction?.trim() || fallbackAction
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: (err as Error).message || 'Gagal menjalankan pencarian lintas marketplace.' },
      { status: 500 }
    );
  }
}
