import { NextResponse } from 'next/server';
import { callGeminiJson, callGroqJson } from '@/lib/server/ai-providers';
import {
  analyzeVariantComplaintsDeterministic,
  analyzeVariantDemandAndComplaints,
  formatRp
} from '@/lib/market-analytics';

interface ReviewAuditorRequest {
  productTitle?: string;
  marketplace?: string;
  price?: number;
  marketMedianPrice?: number | null;
  reviews?: Array<{
    text: string;
    rating?: number;
    starRating?: number;
    variant?: string | null;
  }>;
  positiveReviews?: Array<{
    text: string;
    rating?: number;
    starRating?: number;
    variant?: string | null;
  }>;
}

interface AuditorLlmResponse {
  anomalyNote?: string;
  improvementOpportunities?: string[];
  suggestedSeoTitle?: string;
  sellingPoints?: string[];
  packagingAndSpecAdvice?: string[];
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as ReviewAuditorRequest;
    const productTitle = String(body?.productTitle || 'Produk Kompetitor').trim();
    const marketplace = String(body?.marketplace || 'shopee').toUpperCase();
    const price = Number(body?.price) || 0;
    const marketMedianPrice = Number(body?.marketMedianPrice) || null;
    const reviews = Array.isArray(body?.reviews) ? body.reviews : [];
    const explicitPos = Array.isArray(body?.positiveReviews) ? body.positiveReviews : [];
    const positiveReviews = explicitPos.length > 0
      ? explicitPos
      : reviews.filter((r) => Number(r?.starRating ?? r?.rating ?? 0) >= 4);
    const lowStarReviews = reviews.filter((r) => Number(r?.starRating ?? r?.rating ?? 2) <= 2);

    // 1. Peta keluhan varian & sinyal minat vs keluhan deterministik (selalu tersedia bahkan tanpa API key, NFR-06)
    const deterministicReport = analyzeVariantComplaintsDeterministic(reviews);
    const variantDemandVsComplaint = analyzeVariantDemandAndComplaints(positiveReviews, lowStarReviews);

    // 2. Groq (openai/gpt-oss-120b) + failover Gemini 2.5 Flash
    const prompt = `Analisis keluhan kompetitor dan susun draf optimasi listing faktual (Bahasa Indonesia baku, tanpa kata promosi subjektif).
Produk Kompetitor: "${productTitle}" (${marketplace})
Harga Kompetitor: ${formatRp(price)} | Median Pasar: ${marketMedianPrice ? formatRp(marketMedianPrice) : 'tidak tersedia'}
Ringkasan Keluhan Deterministik: ${JSON.stringify(deterministicReport)}
Sinyal Minat vs Keluhan Varian: ${variantDemandVsComplaint.summary}
Sampel Ulasan Mentah (maks 15): ${JSON.stringify(reviews.slice(0, 15))}

Kembalikan HANYA JSON valid:
{
  "anomalyNote": "catatan singkat pola keluhan berulang atau anomali ulasan (tanpa tuduhan hukum mutlak)",
  "improvementOpportunities": ["peluang perbaikan produk 1", "peluang 2", "peluang 3"],
  "suggestedSeoTitle": "usulan judul SEO faktual maksimal 95 karakter tanpa kata promosi subjektif",
  "sellingPoints": ["poin jualan 1 yang menutup keluhan kompetitor", "poin 2", "poin 3", "poin 4", "poin 5"],
  "packagingAndSpecAdvice": ["saran kemasan/spec 1 berdasarkan keluhan", "saran kemasan/spec 2", "saran kemasan/spec 3"]
}`;

    let provider: 'groq' | 'gemini' | 'deterministic' = 'deterministic';
    let aiResult = await callGroqJson<AuditorLlmResponse>(
      'Anda adalah auditor kualitas produk e-commerce dan spesialis listing SEO faktual. Kembalikan hanya JSON valid.',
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
      ? topWeak.slice(0, 3).map((w) => `Perbaiki isu "${w.label}" (${w.count} keluhan) dengan kontrol kualitas sebelum kirim dan foto detail aktual.`)
      : [
          'Tambahkan foto perbandingan ukuran/varian aktual agar ekspektasi pembeli sesuai.',
          'Gunakan kemasan berlapis pelindung untuk meminimalkan kerusakan selama ekspedisi.',
          'Cantumkan panduan garansi dan prosedur tukar varian secara ringkas di deskripsi.'
        ];

    const fallbackTitle = `${productTitle.replace(/\b(murah|promo|terlaris|viral)\b/gi, '').replace(/\s+/g, ' ').trim().slice(0, 74)} - Garansi Tukar Varian`.slice(0, 95);

    const fallbackSellingPoints = [
      'Foto produk aktual dengan panduan dimensi dan ukuran terukur.',
      'Pengecekan kualitas sebelum pengiriman untuk menekan cacat varian.',
      'Kemasan pelindung berlapis agar barang tiba utuh tanpa penyok.',
      'Keterangan varian warna/ukuran ditulis jelas pada label kemasan.',
      'Dukungan klaim tukar varian bila disertai video unboxing lengkap.'
    ];

    const fallbackPackagingAdvice = topWeak.length > 0
      ? topWeak.slice(0, 3).map((w) => `Perkuat proteksi & verifikasi untuk klaster "${w.label}" (${w.count} keluhan) pada SOP pengemasan.`)
      : [
          'Tambahkan lapisan bubble wrap atau dus penyangga pada sudut rentan benturan.',
          'Sertakan kartu panduan pemakaian serta ukuran akurat dalam paket.',
          'Tempelkan segel QC sederhana sebagai bukti barang lolos pemeriksaan.'
        ];

    return NextResponse.json({
      ok: true,
      provider,
      variantReport: deterministicReport,
      variantDemandVsComplaint,
      anomalyNote: aiResult?.anomalyNote?.trim() || (
        deterministicReport.lowStarTotal > 0
          ? `Terdeteksi ${deterministicReport.lowStarTotal} ulasan bintang 1-2 dari ${deterministicReport.totalReviews} ulasan yang dianalisis. Fokuskan perbaikan pada klaster keluhan terbanyak.`
          : 'Belum ditemukan klaster keluhan bintang 1-2 pada sampel yang diberikan; gunakan data ulasan asli dari ekstensi untuk audit lebih tajam.'
      ),
      improvementOpportunities:
        Array.isArray(aiResult?.improvementOpportunities) && aiResult.improvementOpportunities.length > 0
          ? aiResult.improvementOpportunities.slice(0, 3)
          : fallbackOpportunities,
      suggestedSeoTitle: (aiResult?.suggestedSeoTitle || fallbackTitle).trim().slice(0, 100),
      sellingPoints:
        Array.isArray(aiResult?.sellingPoints) && aiResult.sellingPoints.length >= 5
          ? aiResult.sellingPoints.slice(0, 5)
          : Array.isArray(aiResult?.sellingPoints) && aiResult.sellingPoints.length > 0
            ? [...aiResult.sellingPoints, ...fallbackSellingPoints].slice(0, 5)
            : fallbackSellingPoints,
      packagingAndSpecAdvice:
        Array.isArray(aiResult?.packagingAndSpecAdvice) && aiResult.packagingAndSpecAdvice.length > 0
          ? aiResult.packagingAndSpecAdvice.slice(0, 3)
          : fallbackPackagingAdvice
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: (err as Error).message || 'Gagal menjalankan agen Review Auditor.' },
      { status: 500 }
    );
  }
}
