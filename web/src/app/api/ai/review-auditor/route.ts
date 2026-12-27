import { NextResponse } from 'next/server';
import { searchRealProductComplaintsExa } from '@/lib/exa-marketplace-search';
import { callGeminiJson, callGroqJson } from '@/lib/server/ai-providers';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import {
  computeRatingDistribution,
  computeSentimentScore,
  computeShopReviewBreakdown,
  makeReviewEntityKey,
  normalizeReviewItems,
  type ReviewAiSummary,
  type ReviewIntelligenceRecord
} from '@/lib/review-intelligence-store';
import {
  analyzeVariantComplaintsDeterministic,
  analyzeVariantDemandAndComplaints,
  formatRp
} from '@/lib/market-analytics';

export const maxDuration = 60;

interface ReviewAuditorRequest {
  productTitle?: string;
  entityType?: 'product' | 'shop';
  entityKey?: string;
  sourceUrl?: string | null;
  storedImageUrl?: string | null;
  persistToDb?: boolean;
  sampleProducts?: string[];
  marketplace?: string;
  price?: number;
  marketMedianPrice?: number | null;
  autoFetchReviews?: boolean;
  reviews?: Array<{
    text?: string;
    comment?: string;
    author?: string | null;
    rating?: number;
    starRating?: number;
    variant?: string | null;
    productTitle?: string | null;
    sourceUrl?: string | null;
    createdAt?: string | null;
    source?: string;
  }>;
  positiveReviews?: Array<{
    text?: string;
    comment?: string;
    author?: string | null;
    rating?: number;
    starRating?: number;
    variant?: string | null;
  }>;
}

interface AuditorLlmResponse {
  executiveSummary?: string;
  anomalyNote?: string;
  topPraises?: string[];
  improvementOpportunities?: string[];
  suggestedSeoTitle?: string;
  sellingPoints?: string[];
  packagingAndSpecAdvice?: string[];
}

/**
 * Endpoint `POST /api/ai/review-auditor` untuk mengaudit keluhan nyata pembeli bintang 1-5
 * (baik dari panen DOM ekstensi maupun pencarian bukti Exa), menyusun 5 USP + judul SEO,
 * serta menyimpan ringkasan ke `public.review_intelligence` bila diminta.
 * @param request - HTTP Request berformat JSON (`ReviewAuditorRequest`).
 * @returns Respons JSON berisi distribusi bintang, peta keluhan varian, dan ringkasan AI.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as ReviewAuditorRequest;
    const productTitle = String(body?.productTitle || '').trim();
    const entityType = body?.entityType === 'shop' ? 'shop' : 'product';
    const marketplace = String(body?.marketplace || 'shopee').toUpperCase();
    const price = Number(body?.price) || 0;
    const marketMedianPrice = Number(body?.marketMedianPrice) || null;
    const autoFetchReviews = Boolean(body?.autoFetchReviews);
    const persistToDb = Boolean(body?.persistToDb);
    const sampleProducts = Array.isArray(body?.sampleProducts)
      ? body.sampleProducts.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 3)
      : [];

    let reviews = Array.isArray(body?.reviews)
      ? body.reviews
          .map((r) => ({
            ...r,
            text: String(r?.text ?? r?.comment ?? '').trim()
          }))
          .filter((r) => r.text.length > 0)
      : [];
    const explicitPos = Array.isArray(body?.positiveReviews)
      ? body.positiveReviews
          .map((r) => ({
            ...r,
            text: String(r?.text ?? r?.comment ?? '').trim()
          }))
          .filter((r) => r.text.length > 0)
      : [];

    let evidenceSources: Array<{ title: string; url: string; marketplace: string }> = [];
    let exaFetchStatus = reviews.length > 0 ? 'USER_OR_HARVESTED_INPUT' : 'NOT_REQUESTED';

    if (reviews.length === 0 && autoFetchReviews && (productTitle || sampleProducts.length > 0)) {
      const searchTargets = sampleProducts.length > 0 ? sampleProducts : [productTitle];
      const combinedComplaints: Array<{
        text: string;
        rating: number;
        starRating: number;
        variant: string | null;
        sourceUrl: string | null;
      }> = [];

      for (const targetTitle of searchTargets.slice(0, 2)) {
        const exaRes = await searchRealProductComplaintsExa(targetTitle, marketplace);
        exaFetchStatus = exaRes.status;
        for (const s of exaRes.sources) {
          if (!evidenceSources.some((x) => x.url === s.url)) {
            evidenceSources.push(s);
          }
        }
        for (const c of exaRes.complaints) {
          combinedComplaints.push({
            text: `${targetTitle.slice(0, 45)}: ${c.issue}`,
            rating: c.rating,
            starRating: c.rating,
            variant: c.variant,
            sourceUrl: c.url || null
          });
        }
      }
      reviews = combinedComplaints;
    }

    if (reviews.length === 0) {
      return NextResponse.json({
        ok: true,
        provider: 'deterministic',
        evidenceStatus: 'NO_REAL_REVIEWS_FOUND',
        exaFetchStatus,
        evidenceSources,
        realComplaints: [],
        variantReport: {
          totalReviews: 0,
          lowStarTotal: 0,
          variants: [],
          topWeaknesses: []
        },
        variantDemandVsComplaint: {
          totalPositive: 0,
          totalComplaints: 0,
          summary: 'Belum ada ulasan bintang 1-2 nyata yang tersedia untuk produk ini.',
          variants: []
        },
        anomalyNote:
          'Belum ditemukan ulasan bintang 1-2 nyata (baik dari panen ekstensi maupun pencarian Exa). Sistem tidak mengarang keluhan fiktif; silakan buka ulasan produk asli via ekstensi atau tempel ulasan pembeli nyata.',
        improvementOpportunities: [],
        suggestedSeoTitle: productTitle
          ? productTitle.replace(/\b(murah|promo|terlaris|viral)\b/gi, '').replace(/\s+/g, ' ').trim().slice(0, 95)
          : '',
        sellingPoints: [],
        packagingAndSpecAdvice: []
      });
    }

    const positiveReviews = explicitPos.length > 0
      ? explicitPos
      : reviews.filter((r) => Number(r?.starRating ?? r?.rating ?? 0) >= 4);
    const lowStarReviews = reviews.filter((r) => Number(r?.starRating ?? r?.rating ?? 2) <= 2);

    const deterministicReport = analyzeVariantComplaintsDeterministic(reviews);
    const variantDemandVsComplaint = analyzeVariantDemandAndComplaints(positiveReviews, lowStarReviews);
    const preNormalized = normalizeReviewItems([
      ...reviews,
      ...explicitPos.map((p) => ({ ...p, rating: Number(p?.starRating ?? p?.rating ?? 5) }))
    ] as Array<Record<string, unknown>>);
    const shopBreakdown = computeShopReviewBreakdown(preNormalized);

    const safeTitle = productTitle || sampleProducts[0] || 'Produk Kompetitor';
    const shopFocusLine =
      entityType === 'shop'
        ? `Mode Analisis: ULASAN TOKO KOMPETITOR.
Bedah Aspek Operasional Toko: ${JSON.stringify(shopBreakdown.aspects.filter((a) => a.totalMentions > 0))}
Performa Ulasan per Produk Toko: ${JSON.stringify(shopBreakdown.products.slice(0, 6))}
Fokuskan executiveSummary & improvementOpportunities pada kelemahan operasional toko kompetitor, produk toko yang paling banyak dikeluhkan, dan cara mengalahkan layanan/kualitas toko ini.`
        : '';

    const prompt = `Analisis keluhan & pujian nyata pembeli dan susun draf optimasi listing faktual (Bahasa Indonesia baku, tanpa kata promosi subjektif).
Produk/Toko: "${safeTitle}" (${marketplace})
Harga Kompetitor: ${formatRp(price)} | Median Pasar: ${marketMedianPrice ? formatRp(marketMedianPrice) : 'tidak tersedia'}
${shopFocusLine}
Ringkasan Keluhan Deterministik: ${JSON.stringify(deterministicReport)}
Sinyal Minat vs Keluhan Varian: ${variantDemandVsComplaint.summary}
Sampel Ulasan Nyata (maks 20): ${JSON.stringify(preNormalized.slice(0, 20))}

Kembalikan HANYA JSON valid:
{
  "executiveSummary": "ringkasan eksekutif 2 kalimat bahasa sehari-hari tentang suara pembeli nyata",
  "anomalyNote": "catatan singkat pola keluhan berulang dari sampel ulasan nyata (tanpa mengarang isu di luar data)",
  "topPraises": ["hal yang dipuji pembeli nyata 1", "pujian 2"],
  "improvementOpportunities": ["peluang perbaikan produk 1", "peluang 2", "peluang 3"],
  "suggestedSeoTitle": "usulan judul SEO faktual maksimal 95 karakter tanpa kata promosi subjektif",
  "sellingPoints": ["poin jualan 1 yang menutup keluhan nyata kompetitor", "poin 2", "poin 3", "poin 4", "poin 5"],
  "packagingAndSpecAdvice": ["saran kemasan/spec 1 berdasarkan keluhan nyata", "saran kemasan/spec 2", "saran kemasan/spec 3"]
}`;

    let provider: 'groq' | 'gemini' | 'deterministic' = 'deterministic';
    let aiResult = await callGroqJson<AuditorLlmResponse>(
      'Anda adalah auditor kualitas produk e-commerce dan spesialis listing SEO faktual. Hanya analisis keluhan yang ada pada data.',
      prompt,
      10_000
    );
    if (aiResult && aiResult.suggestedSeoTitle) {
      provider = 'groq';
    } else {
      aiResult = await callGeminiJson<AuditorLlmResponse>(prompt, 10_000);
      if (aiResult && aiResult.suggestedSeoTitle) {
        provider = 'gemini';
      }
    }

    const topWeak = deterministicReport.topWeaknesses;
    const fallbackOpportunities = topWeak.length > 0
      ? topWeak.slice(0, 3).map((w) => `Perbaiki isu "${w.label}" (${w.count} keluhan nyata) melalui QC sebelum kirim dan foto detail produk.`)
      : ['Tinjau varian yang paling banyak dikeluhkan pada ulasan nyata di atas sebelum produksi stok.'];

    const fallbackTitle = `${safeTitle.replace(/\b(murah|promo|terlaris|viral)\b/gi, '').replace(/\s+/g, ' ').trim().slice(0, 74)} - Garansi Tukar Varian`.slice(0, 95);

    const fallbackSellingPoints = topWeak.length > 0
      ? [
          `Solusi atas keluhan "${topWeak[0].label}" yang paling sering muncul di ulasan pembeli.`,
          'Foto produk aktual dilengkapi panduan dimensi dan ukuran terukur.',
          'Pengecekan kualitas sebelum pengiriman untuk menekan cacat varian.',
          'Kemasan pelindung berlapis agar barang tiba utuh tanpa penyok.',
          'Dukungan klaim tukar varian bila disertai video unboxing lengkap.'
        ]
      : [
          'Foto produk aktual dengan panduan dimensi dan ukuran terukur.',
          'Pengecekan kualitas sebelum pengiriman untuk menekan cacat varian.',
          'Kemasan pelindung berlapis agar barang tiba utuh tanpa penyok.',
          'Keterangan varian warna/ukuran ditulis jelas pada label kemasan.',
          'Dukungan klaim tukar varian bila disertai video unboxing lengkap.'
        ];

    const fallbackPackagingAdvice = topWeak.length > 0
      ? topWeak.slice(0, 3).map((w) => `Perkuat verifikasi & proteksi untuk klaster "${w.label}" (${w.count} keluhan) pada SOP pengemasan.`)
      : ['Tambahkan lapisan pelindung sesuai keluhan pengiriman pada sampel ulasan.'];

    const allNormalizedReviews = normalizeReviewItems([
      ...reviews,
      ...explicitPos.map((p) => ({ ...p, rating: Number(p?.starRating ?? p?.rating ?? 5) }))
    ] as Array<Record<string, unknown>>);
    const ratingDistribution = computeRatingDistribution(allNormalizedReviews);
    const sentimentScore = computeSentimentScore(allNormalizedReviews, ratingDistribution);
    const resolvedAnomalyNote =
      aiResult?.anomalyNote?.trim() ||
      `Terdeteksi ${deterministicReport.lowStarTotal} keluhan bintang rendah dari ${deterministicReport.totalReviews} ulasan nyata yang dianalisis.`;
    const resolvedOpportunities =
      Array.isArray(aiResult?.improvementOpportunities) && aiResult.improvementOpportunities.length > 0
        ? aiResult.improvementOpportunities.slice(0, 3)
        : fallbackOpportunities;
    const resolvedSeoTitle = (aiResult?.suggestedSeoTitle || fallbackTitle).trim().slice(0, 100);
    const resolvedSellingPoints =
      Array.isArray(aiResult?.sellingPoints) && aiResult.sellingPoints.length >= 5
        ? aiResult.sellingPoints.slice(0, 5)
        : Array.isArray(aiResult?.sellingPoints) && aiResult.sellingPoints.length > 0
          ? [...aiResult.sellingPoints, ...fallbackSellingPoints].slice(0, 5)
          : fallbackSellingPoints;
    const resolvedPackagingAdvice =
      Array.isArray(aiResult?.packagingAndSpecAdvice) && aiResult.packagingAndSpecAdvice.length > 0
        ? aiResult.packagingAndSpecAdvice.slice(0, 3)
        : fallbackPackagingAdvice;
    const resolvedTopPraises =
      Array.isArray(aiResult?.topPraises) && aiResult.topPraises.length > 0
        ? aiResult.topPraises.slice(0, 3)
        : positiveReviews.slice(0, 3).map((r) => String(r.text || '').slice(0, 120)).filter(Boolean);

    const aiSummary: ReviewAiSummary = {
      executiveSummary:
        aiResult?.executiveSummary?.trim() ||
        `Dari ${allNormalizedReviews.length} ulasan nyata yang tertangkap, skor sentimen pembeli berada di ${sentimentScore}/100. ${resolvedAnomalyNote}`,
      sentimentScore,
      topComplaints: resolvedOpportunities,
      topPraises: resolvedTopPraises,
      fiveUsp: resolvedSellingPoints,
      seoTitle: resolvedSeoTitle,
      packagingAdvice: resolvedPackagingAdvice
    };

    const resolvedEntityKey =
      String(body?.entityKey || '').trim() ||
      makeReviewEntityKey(entityType, body?.sourceUrl || safeTitle, marketplace.toLowerCase());
    const savedRecord: ReviewIntelligenceRecord = {
      entityType,
      entityKey: resolvedEntityKey,
      entityTitle: safeTitle,
      marketplace: marketplace.toLowerCase(),
      sourceUrl: body?.sourceUrl || null,
      storedImageUrl: body?.storedImageUrl || null,
      reviews: allNormalizedReviews,
      ratingDistribution,
      totalReviewsCaptured: allNormalizedReviews.length,
      aiSummary,
      evidenceSources,
      updatedAt: new Date().toISOString(),
      source: exaFetchStatus.includes('EXA') ? 'exa' : 'extension'
    };

    let persistedToCloud = false;
    if (persistToDb) {
      try {
        const supabase = await createSupabaseServerClient();
        if (supabase) {
          const {
            data: { user }
          } = await supabase.auth.getUser();
          if (user) {
            const { error: upsertErr } = await supabase.from('review_intelligence').upsert(
              {
                user_id: user.id,
                entity_type: savedRecord.entityType,
                entity_key: savedRecord.entityKey,
                entity_title: savedRecord.entityTitle,
                marketplace: savedRecord.marketplace,
                source_url: savedRecord.sourceUrl,
                stored_image_url: savedRecord.storedImageUrl,
                reviews_json: savedRecord.reviews,
                rating_distribution_json: savedRecord.ratingDistribution,
                total_reviews_captured: savedRecord.totalReviewsCaptured,
                ai_summary_json: savedRecord.aiSummary,
                evidence_sources_json: savedRecord.evidenceSources || [],
                updated_at: savedRecord.updatedAt
              },
              { onConflict: 'user_id,entity_type,entity_key' }
            );
            if (!upsertErr) {
              persistedToCloud = true;
              savedRecord.source = 'cloud';
            }
          }
        }
      } catch {
        // Fallback aman: tetap kembalikan hasil audit meskipun DB sementara gagal
      }
    }

    return NextResponse.json({
      ok: true,
      provider,
      evidenceStatus: 'VERIFIED_REAL_REVIEWS',
      exaFetchStatus,
      evidenceSources,
      persistedToCloud,
      reviewRecord: savedRecord,
      ratingDistribution,
      aiSummary,
      realComplaints: reviews.slice(0, 15).map((r) => ({
        variant: r.variant || null,
        issue: r.text,
        rating: Number(r.starRating ?? r.rating ?? 2),
        sourceUrl: r.sourceUrl || null
      })),
      variantReport: deterministicReport,
      variantDemandVsComplaint,
      anomalyNote: resolvedAnomalyNote,
      improvementOpportunities: resolvedOpportunities,
      suggestedSeoTitle: resolvedSeoTitle,
      sellingPoints: resolvedSellingPoints,
      packagingAndSpecAdvice: resolvedPackagingAdvice
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: (err as Error).message || 'Gagal menjalankan agen Review Auditor.' },
      { status: 500 }
    );
  }
}
