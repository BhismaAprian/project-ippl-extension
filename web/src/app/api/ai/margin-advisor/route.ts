import { NextResponse } from 'next/server';
import { callGeminiJson, callGroqJson } from '@/lib/server/ai-providers';
import {
  calculateMarginAndRoas,
  evaluatePricePosition,
  formatRp
} from '@/lib/market-analytics';

export const maxDuration = 60;

interface MarginAdvisorRequest {
  productTitle?: string;
  marketplace?: 'shopee' | 'tokopedia' | 'lazada' | 'blibli' | 'custom';
  sellingPrice?: number;
  cogs?: number;
  adminFeePct?: number;
  promoFeePct?: number;
  packagingCost?: number;
  otherCost?: number;
  targetProfitMarginPct?: number;
  marketMedianPrice?: number | null;
  marketMinPrice?: number | null;
  marketMaxPrice?: number | null;
}

interface MarginAdvisorLlmOutput {
  rationale?: string;
  bundlingStrategies?: string[];
  recommendedMinPrice?: number;
  recommendedMaxPrice?: number;
}

/**
 * Endpoint `POST /api/ai/margin-advisor` untuk mengevaluasi posisi harga jual terhadap median pasar
 * (`OVERPRICED`, `UNDERPRICED`, `COMPETITIVE`), menghitung HPP/ROAS deterministik, dan memberi saran bundling AI.
 * @param request - HTTP Request berformat JSON (`MarginAdvisorRequest`).
 * @returns Respons JSON berisi evaluasi posisi harga, rincian margin/ROAS, dan saran strategi AI.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as MarginAdvisorRequest;
    const productTitle = String(body?.productTitle || '').trim();
    const marketplace = body?.marketplace || 'shopee';
    const sellingPrice = Math.max(100, Math.round(Number(body?.sellingPrice) || 0));
    const cogs = Math.max(0, Math.round(Number(body?.cogs) || 0));
    const adminFeePct = Math.max(0, Number(body?.adminFeePct) || 0);
    const promoFeePct = Math.max(0, Number(body?.promoFeePct) || 0);
    const packagingCost = Math.max(0, Math.round(Number(body?.packagingCost) || 0));
    const otherCost = Math.max(0, Math.round(Number(body?.otherCost) || 0));
    const targetProfitMarginPct = Math.max(0, Number(body?.targetProfitMarginPct) || 20);
    const marketMedianPrice =
      Number(body?.marketMedianPrice) > 0 ? Math.round(Number(body.marketMedianPrice)) : null;
    const marketMinPrice =
      Number(body?.marketMinPrice) > 0 ? Math.round(Number(body.marketMinPrice)) : null;
    const marketMaxPrice =
      Number(body?.marketMaxPrice) > 0 ? Math.round(Number(body.marketMaxPrice)) : null;

    if (!sellingPrice || sellingPrice < 100) {
      return NextResponse.json(
        { ok: false, error: 'Harga jual wajib diisi minimal Rp 100.' },
        { status: 400 }
      );
    }

    const margin = calculateMarginAndRoas(
      {
        marketplace,
        sellingPrice,
        cogs,
        adminFeePct,
        promoFeePct,
        packagingCost,
        otherCost,
        targetProfitMarginPct
      },
      marketMedianPrice
    );

    const pos = evaluatePricePosition(
      sellingPrice,
      marketMedianPrice,
      marketMinPrice,
      marketMaxPrice
    );

    const breakEvenFloor = Math.ceil(
      margin.totalDirectCost / Math.max(0.2, 1 - margin.totalFeePct / 100)
    );
    const floorWithTarget = Math.max(
      pos.optimalPriceRange.min,
      breakEvenFloor + Math.round(sellingPrice * 0.08)
    );
    const safeMin = Math.min(floorWithTarget, pos.optimalPriceRange.max);
    const safeMax = Math.max(safeMin, pos.optimalPriceRange.max);

    const prompt = `Anda adalah penasihat strategi harga dan profitabilitas penjual e-commerce Indonesia.
Tugas: Evaluasi harga jual terhadap pasar, HPP, biaya admin marketplace, dan berikan saran bundling/varian yang realistis dalam Bahasa Indonesia baku tanpa kata promosi subjektif.
Produk: "${productTitle || 'Produk E-Commerce'}" (${marketplace.toUpperCase()})
Harga Jual User: ${formatRp(sellingPrice)}
HPP Modal: ${formatRp(cogs)}
Biaya Kemasan & Lainnya: ${formatRp(packagingCost + otherCost)}
Biaya Marketplace (${margin.totalFeePct}%): ${formatRp(margin.totalPlatformFee)}
Untung Bersih: ${formatRp(margin.netContribution)} (Margin ${margin.netMarginPct}%, Status ${margin.healthStatus})
Break-Even ROAS: ${margin.breakEvenRoas ?? '-'}x · Batas Biaya Iklan/Pcs: ${formatRp(margin.maxCpaIdr)}
Median Pasar Pembanding: ${marketMedianPrice ? formatRp(marketMedianPrice) : 'belum tersedia'}
Posisi Harga: ${pos.warningLabel}
Rentang Harga Pasar Wajar Awal: ${formatRp(safeMin)} - ${formatRp(safeMax)}

Kembalikan HANYA JSON valid:
{
  "rationale": "evaluasi singkat 2 kalimat mengenai daya saing harga vs profitabilitas dan batas biaya iklan",
  "bundlingStrategies": ["strategi bundling atau pembeda varian 1", "strategi 2", "strategi 3"],
  "recommendedMinPrice": ${safeMin},
  "recommendedMaxPrice": ${safeMax}
}`;

    let provider: 'gemini' | 'groq' | 'deterministic' = 'deterministic';
    let ai = await callGeminiJson<MarginAdvisorLlmOutput>(prompt, 9_500);
    if (ai?.rationale) {
      provider = 'gemini';
    } else {
      ai = await callGroqJson<MarginAdvisorLlmOutput>(
        'Anda adalah penasihat margin dan harga jual e-commerce Indonesia yang faktual. Kembalikan hanya JSON valid.',
        prompt,
        9_500
      );
      if (ai?.rationale) provider = 'groq';
    }

    const fallbackRationale =
      pos.priceStatus === 'OVERPRICED'
        ? `Harga jual ${formatRp(sellingPrice)} lebih tinggi ${pos.diffPct}% dibanding median pasar (${formatRp(marketMedianPrice || 0)}). Turunkan bertahap ke rentang ${formatRp(safeMin)} - ${formatRp(safeMax)} atau tambahkan bonus pelengkap agar konversi iklan tetap aman di bawah batas CPA ${formatRp(margin.maxCpaIdr)}.`
        : pos.priceStatus === 'UNDERPRICED'
          ? `Harga jual ${formatRp(sellingPrice)} berada ${Math.abs(pos.diffPct)}% di bawah median pasar (${formatRp(marketMedianPrice || 0)}) sehingga berisiko menekan margin bersih (${margin.netMarginPct}%). Anda masih punya ruang menaikkan harga mendekati ${formatRp(safeMin)} - ${formatRp(safeMax)}.`
          : pos.priceStatus === 'COMPETITIVE'
            ? `Harga jual ${formatRp(sellingPrice)} sudah sejajar dengan median pasar (${formatRp(marketMedianPrice || 0)}) dengan untung bersih ${formatRp(margin.netContribution)}/pcs (${margin.netMarginPct}%). Pertahankan batas biaya iklan maksimal ${formatRp(margin.maxCpaIdr)} per transaksi.`
            : `Margin bersih tercatat ${formatRp(margin.netContribution)}/pcs (${margin.netMarginPct}%) dengan batas biaya iklan maksimal ${formatRp(margin.maxCpaIdr)}/pcs. Klik "Cek Harga Pasar Produk Ini (4 Marketplace)" untuk mengukur posisi harga dibanding pesaing.`;

    const fallbackStrategies =
      pos.priceStatus === 'OVERPRICED'
        ? [
            `Buat paket hemat isi 2 pcs atau bundling aksesoris murah agar nilai keranjang terasa sepadan di atas ${formatRp(marketMedianPrice || sellingPrice)}.`,
            'Tampilkan perbandingan kualitas bahan dan garansi tukar ukuran pada slide foto ke-2 untuk membenarkan selisih harga.',
            `Batasi bid iklan agar biaya per konversi tetap di bawah ${formatRp(margin.maxCpaIdr)}.`
          ]
        : [
            'Sediakan varian entry-level bernilai ekonomis untuk menarik klik lalu tawarkan varian lengkap di harga sweet spot.',
            'Tambahkan catatan kemasan aman di deskripsi guna menekan biaya retur pengiriman.',
            `Pantau rasio iklan tetap di atas Break-Even ROAS ${margin.breakEvenRoas ?? 3}x.`
          ];

    const finalMin =
      Number(ai?.recommendedMinPrice) >= 1000 ? Math.round(Number(ai?.recommendedMinPrice)) : safeMin;
    const finalMax =
      Number(ai?.recommendedMaxPrice) >= finalMin ? Math.round(Number(ai?.recommendedMaxPrice)) : safeMax;

    return NextResponse.json({
      ok: true,
      provider,
      priceStatus: pos.priceStatus,
      diffPct: pos.diffPct,
      warningLabel: pos.warningLabel,
      tone: pos.tone,
      optimalPriceRange: { min: finalMin, max: finalMax },
      maxAdSpendPerUnit: margin.maxCpaIdr,
      rationale: ai?.rationale?.trim() || fallbackRationale,
      bundlingStrategies:
        Array.isArray(ai?.bundlingStrategies) && ai.bundlingStrategies.length > 0
          ? ai.bundlingStrategies.slice(0, 3).map((s) => String(s).trim()).filter(Boolean)
          : fallbackStrategies,
      margin
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: (err as Error).message || 'Gagal menjalankan evaluator margin & harga AI.' },
      { status: 500 }
    );
  }
}
