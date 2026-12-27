import { NextResponse } from 'next/server';
import { callGeminiJson, callGroqJson } from '@/lib/server/ai-providers';
import {
  buildNaturalFallbackTitle,
  type SeoTitleVariant
} from '@/lib/title-builder';

export const maxDuration = 60;

async function runAiJson<T>(
  systemPrompt: string,
  prompt: string,
  timeoutMs = 18_000
): Promise<{ provider: 'gemini' | 'groq' | 'deterministic'; data: T | null }> {
  const gem = await callGeminiJson<T>(`${systemPrompt}\n\n${prompt}`, timeoutMs);
  if (gem) return { provider: 'gemini', data: gem };
  const groq = await callGroqJson<T>(systemPrompt, prompt, timeoutMs);
  if (groq) return { provider: 'groq', data: groq };
  return { provider: 'deterministic', data: null };
}

interface TitleBuilderApiRequest {
  action?: 'analyze' | 'rewrite';
  productTitle?: string;
  competitorTitles?: string[];
  currentTitle?: string;
  primaryKeyword?: string;
  selectedKeywords?: string[];
  prefix?: string;
  infix?: string;
  suffix?: string;
  marketplace?: string;
  priceBand?: { p25?: number; median?: number };
}

interface RewriteLlmPayload {
  rewrittenTitle?: string;
  rationale?: string;
  variants?: Array<{ label?: string; title?: string; focus?: string }>;
  suggestedPrefix?: string;
  suggestedInfix?: string;
  suggestedSuffix?: string;
}

const SPAM_PHRASES_REGEX = /\b(termurah|ready\s+stock|kualitas\s+terbaik|best\s+seller|promo\s+hebat|murah\s+meriah)\b/gi;

function sanitizeTitleOutput(raw: string | undefined | null, maxChars = 255): string {
  const cleaned = String(raw || '')
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/—/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= maxChars) return cleaned;
  const sliced = cleaned.slice(0, maxChars);
  const lastSpace = sliced.lastIndexOf(' ');
  return (lastSpace > maxChars - 25 ? sliced.slice(0, lastSpace) : sliced).trim();
}

function sanitizeShortAffix(raw: string | undefined | null): string {
  return sanitizeTitleOutput(raw, 48).replace(/^[-|/]+|[-|/]+$/g, '').trim();
}

function normalizeVariants(
  rawVariants: RewriteLlmPayload['variants'],
  fallbackVariants: SeoTitleVariant[]
): SeoTitleVariant[] {
  const cleaned: SeoTitleVariant[] = [];
  const seen = new Set<string>();

  for (const item of rawVariants || []) {
    const title = sanitizeTitleOutput(item?.title, 255);
    if (!title || title.length < 30) continue;
    const key = title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push({
      label: sanitizeTitleOutput(item?.label || `Variasi ${cleaned.length + 1}`, 32),
      title,
      focus: sanitizeTitleOutput(item?.focus || 'Disusun untuk meningkatkan keterbacaan dan pencarian.', 140)
    });
    if (cleaned.length >= 3) break;
  }

  return cleaned.length > 0 ? cleaned : fallbackVariants;
}

/**
 * Endpoint `POST /api/ai/title-builder` untuk menganalisis kualitas judul SEO (`action: 'analyze'`)
 * atau menulis ulang judul produk marketplace Indonesia secara natural lengkap dengan 3 variasi
 * siap pakai dan saran Kata Awalan/Sisipan/Akhiran (`action: 'rewrite'`).
 * @param request - HTTP Request JSON (`TitleBuilderApiRequest`).
 * @returns Respons JSON berisi skor analisis atau 3 variasi judul terstruktur beserta sumber provider jujur.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as TitleBuilderApiRequest;
    const action = body?.action === 'rewrite' ? 'rewrite' : 'analyze';
    const productTitle = sanitizeTitleOutput(body?.productTitle || '', 255);
    const competitorTitles = Array.isArray(body?.competitorTitles)
      ? body.competitorTitles
          .map((t) => sanitizeTitleOutput(t, 180))
          .filter(Boolean)
          .slice(0, 8)
      : [];
    const currentTitle = sanitizeTitleOutput(body?.currentTitle || '', 255);
    const primaryKeyword = sanitizeTitleOutput(body?.primaryKeyword || '', 80);
    const selectedKeywords = Array.isArray(body?.selectedKeywords)
      ? body.selectedKeywords.map((k) => sanitizeTitleOutput(k, 60)).filter(Boolean)
      : [];
    const prefix = sanitizeShortAffix(body?.prefix);
    const infix = sanitizeShortAffix(body?.infix);
    const suffix = sanitizeShortAffix(body?.suffix);
    const marketplace = String(body?.marketplace || 'shopee').toUpperCase();

    if (!currentTitle && !productTitle && selectedKeywords.length === 0) {
      return NextResponse.json(
        { ok: false, error: 'Pilih minimal 1 kata kunci atau isi judul terlebih dahulu.' },
        { status: 400 }
      );
    }

    if (action === 'analyze') {
      const targetTitle = currentTitle || productTitle;
      const charCount = targetTitle.length;
      const mobilePreview = targetTitle.slice(0, 58);
      const words = targetTitle.toLowerCase().split(/\s+/).filter(Boolean);
      const counts = new Map<string, number>();
      for (const w of words) {
        const cleanW = w.replace(/[^a-z0-9]/g, '');
        if (cleanW.length >= 3) counts.set(cleanW, (counts.get(cleanW) || 0) + 1);
      }
      const duplicateWords = Array.from(counts.entries())
        .filter(([, c]) => c > 1)
        .map(([w]) => w);

      const primaryInMobile = Boolean(
        primaryKeyword && mobilePreview.toLowerCase().includes(primaryKeyword.toLowerCase())
      );
      const spamHits = targetTitle.match(SPAM_PHRASES_REGEX) || [];

      const deterministicScore = Math.max(
        30,
        Math.min(
          98,
          56 +
            (charCount >= 100 && charCount <= 210 ? 22 : charCount >= 95 && charCount <= 255 ? 16 : charCount >= 60 ? 6 : -6) +
            (primaryInMobile ? 14 : primaryKeyword ? 4 : 6) -
            duplicateWords.length * 7 -
            spamHits.length * 6
        )
      );

      const prompt = `Analisis kualitas judul SEO produk ${marketplace} berikut ini secara objektif dan praktis:
- Produk asli: "${productTitle || targetTitle}"
- Judul yang dinilai: "${targetTitle}"
- Pratinjau 58 karakter pertama di layar HP pembeli: "${mobilePreview}"
- Kata kunci utama target: "${primaryKeyword || '(belum ditentukan)'}"
- Panjang karakter aktual: ${charCount} karakter (target ideal Shopee/Tokopedia: 100-200 karakter, batas aman 95-255).
- Kata berulang terdeteksi: ${duplicateWords.length > 0 ? duplicateWords.join(', ') : 'tidak ada'}.
- Kata spam/klise terdeteksi: ${spamHits.length > 0 ? spamHits.join(', ') : 'tidak ada'}.

Evaluasi 4 aspek: (1) apakah kata kunci utama langsung terbaca di layar HP (58 char pertama), (2) panjang karakter aktual, (3) keterbacaan alami manusia (bukan tumpukan kata acak/spam), dan (4) kelengkapan informasi (jenis produk, spesifikasi, manfaat).
Balas JSON tepat: {"score": number, "verdict": string, "strengths": string[], "improvements": string[]}.
Gunakan Bahasa Indonesia lugas, singkat, dan tanpa karakter em-dash.`;

      const ai = await runAiJson<{
        score?: number;
        verdict?: string;
        strengths?: string[];
        improvements?: string[];
      }>(
        'Pakar SEO marketplace Indonesia (Shopee & Tokopedia). Nilai jujur sesuai data aktual, balas JSON valid tanpa markdown dan tanpa em-dash.',
        prompt
      );

      const strengths = ai.data?.strengths?.length
        ? ai.data.strengths.map((s) => sanitizeTitleOutput(s, 180))
        : [
            primaryInMobile
              ? `Kata kunci utama "${primaryKeyword}" langsung terbaca di 58 karakter pertama layar HP pembeli.`
              : 'Struktur kata kunci inti sudah tercantum dalam judul.',
            duplicateWords.length === 0
              ? 'Tidak ada pengulangan kata berlebihan.'
              : `Ada kata berulang yang bisa diringkas: ${duplicateWords.join(', ')}.`
          ];

      const improvements = ai.data?.improvements?.length
        ? ai.data.improvements.map((s) => sanitizeTitleOutput(s, 180))
        : [
            charCount < 95
              ? `Panjang saat ini ${charCount} karakter; tambahkan minimal ${95 - charCount} karakter berupa sinonim pencarian, bahan, ukuran, atau skenario pemakaian agar masuk rentang ideal 95-255.`
              : 'Panjang karakter sudah masuk rentang ideal pencarian marketplace.',
            spamHits.length > 0
              ? `Ganti kata klise (${spamHits.join(', ')}) dengan manfaat spesifik atau sinonim kata kunci pembeli.`
              : 'Tambahkan sinonim pencarian pembeli atau skenario penggunaan agar jangkauan kata kunci lebih luas.'
          ];

      return NextResponse.json({
        ok: true,
        action: 'analyze',
        provider: ai.provider || 'deterministic',
        usedFallback: ai.provider === 'deterministic',
        score:
          typeof ai.data?.score === 'number'
            ? Math.max(20, Math.min(99, Math.round(ai.data.score)))
            : deterministicScore,
        verdict:
          sanitizeTitleOutput(ai.data?.verdict, 180) ||
          (charCount >= 95 && primaryInMobile
            ? 'Struktur judul kuat, terbaca di layar HP, dan siap tayang.'
            : 'Judul masih bisa dioptimalkan agar lebih alami dan memenuhi panjang ideal 95-255 karakter.'),
        strengths,
        improvements,
        duplicateWords,
        mobilePreview,
        primaryInMobile
      });
    }

    // action === 'rewrite'
    const fallback = buildNaturalFallbackTitle({
      productTitle: productTitle || currentTitle,
      primaryKeyword: primaryKeyword || selectedKeywords[0] || '',
      selectedKeywords,
      prefix,
      infix,
      suffix,
      marketplace
    });

    const competitorBlock =
      competitorTitles.length > 0
        ? competitorTitles.map((t, idx) => `${idx + 1}. ${t}`).join('\n')
        : '(tidak ada sampel kompetitor tambahan)';

    const affixRules = [
      prefix
        ? `- WAJIB menempatkan Kata Awalan "${prefix}" tepat di posisi paling depan, langsung diikuti kata kunci utama.`
        : '- Kata Awalan KOSONG: WAJIB memulai judul langsung dari Kata Kunci Utama di karakter pertama (terbaik untuk CTR layar HP).',
      infix ? `- WAJIB menyisipkan frasa "${infix}" secara alami di bagian tengah judul.` : '- Kata Sisipan kosong: sambungkan spesifikasi dan manfaat secara mengalir alami.',
      suffix ? `- WAJIB menempatkan frasa "${suffix}" di bagian akhir judul.` : '- Kata Akhiran kosong: tutup judul dengan manfaat atau konteks pemakaian nyata.'
    ].join('\n');

    const prompt = `Anda adalah Copywriter SEO Senior khusus marketplace Indonesia (${marketplace}: Shopee, Tokopedia, Lazada, Blibli).
Tugas: Tulis ulang judul produk di bawah ini menjadi judul SEO yang SANGAT NATURAL dibaca manusia, berkonversi tinggi, dan kaya kata kunci pencarian pembeli.

DATA PRODUK NYATA (WAJIB DIJADIKAN PATOKAN):
- Nama Produk Asli: "${productTitle || currentTitle}"
- Kata Kunci Utama (WAJIB tampil dalam 45 karakter pertama): "${primaryKeyword || selectedKeywords[0] || ''}"
- Kata Kunci / Frasa Terpilih Pengguna: ${selectedKeywords.length > 0 ? selectedKeywords.join(' | ') : '(gunakan dari produk asli)'}
- Judul Kompetitor Serumpun di Pasar:
${competitorBlock}

ATURAN STRUKTUR & PENEMPATAN:
${affixRules}

ATURAN KETAT KUALITAS SEO:
1. ZERO HALUSINASI: Dilarang keras mengarang merek, ukuran (cm/ml/watt/GB), bahan, atau garansi yang TIDAK ada di Nama Produk Asli / Kata Kunci Terpilih / Kompetitor.
2. ANTI-SPAM: DILARANG menggunakan kata klise/spam seperti "Termurah", "Ready Stock", "Kualitas Terbaik", "Best Seller", "Murah Meriah", "Promo Hebat" KECUALI pengguna memintanya secara eksplisit di Awalan/Sisipan/Akhiran.
3. PANJANG WAJIB IDEAL:
   - "rewrittenTitle" dan variasi 1 ("SEO Seimbang") WAJIB sepanjang 115 sampai 175 karakter (TIDAK BOLEH di bawah 95 karakter!).
   - Variasi 2 ("Fokus Manfaat") sepanjang 105 sampai 160 karakter.
   - Variasi 3 ("Ringkas Mobile") sepanjang 95 sampai 125 karakter, sangat tajam di 58 karakter pertama.
   - Cara memperpanjang yang BENAR: tambahkan sinonim pencarian pembeli yang relevan dengan jenis produk (mis. Hijab -> Kerudung/Jilbab, Kipas Angin Mini -> Kipas Genggam Portable, Tumbler -> Botol Minum) dan skenario pemakaian nyata (harian, kantor, sekolah, traveling, hadiah).
4. FORMAT BERSIH: Gunakan Title Case yang rapi (jangan ALL CAPS), boleh memakai 1 tanda hubung "-" sebagai pemisah blok jika membantu keterbacaan, DILARANG memakai em-dash (—), emoji, atau pengulangan kata yang sama.
5. SARAN AFFIX SPESIFIK: Berikan juga saran "suggestedPrefix" (kosongkan "" jika lebih kuat langsung kata kunci utama), "suggestedInfix" (2-4 kata fitur/keunggulan spesifik produk ini), dan "suggestedSuffix" (2-5 kata konteks pemakaian/penguat spesifik produk ini).

Balas HANYA JSON valid dengan skema persis berikut:
{
  "rewrittenTitle": "string (115-175 karakter)",
  "rationale": "string (1-2 kalimat lugas menjelaskan kelebihan struktur judul ini dan panjang aktualnya)",
  "variants": [
    { "label": "SEO Seimbang", "title": "string (115-175 karakter)", "focus": "string singkat" },
    { "label": "Fokus Manfaat", "title": "string (105-160 karakter)", "focus": "string singkat" },
    { "label": "Ringkas Mobile", "title": "string (95-125 karakter)", "focus": "string singkat" }
  ],
  "suggestedPrefix": "string",
  "suggestedInfix": "string",
  "suggestedSuffix": "string"
}`;

    const ai = await runAiJson<RewriteLlmPayload>(
      'Copywriter SEO e-commerce Indonesia berpengalaman di Shopee & Tokopedia. Balas JSON valid tanpa markdown dan tanpa karakter em-dash.',
      prompt,
      18_000
    );

    const usedFallback = ai.provider === 'deterministic' || !ai.data;
    const variants = usedFallback
      ? fallback.variants
      : normalizeVariants(ai.data?.variants, fallback.variants);

    let rewrittenTitle = usedFallback
      ? fallback.rewrittenTitle
      : sanitizeTitleOutput(ai.data?.rewrittenTitle, 255);

    // Jika judul utama AI terlalu pendek (<95 char) namun salah satu variasi memenuhi rentang ideal, promosikan
    if (!rewrittenTitle || rewrittenTitle.length < 95) {
      const idealVariant = variants.find((v) => v.title.length >= 95 && v.title.length <= 220);
      if (idealVariant) {
        rewrittenTitle = idealVariant.title;
      } else if (!rewrittenTitle) {
        rewrittenTitle = fallback.rewrittenTitle;
      }
    }

    // Pastikan variasi pertama sinkron dengan rewrittenTitle bila belum ada
    if (variants.length > 0 && !variants.some((v) => v.title.toLowerCase() === rewrittenTitle.toLowerCase())) {
      variants[0] = { ...variants[0], title: rewrittenTitle };
    }

    const suggestedPrefix = usedFallback
      ? fallback.suggestedPrefix
      : sanitizeShortAffix(ai.data?.suggestedPrefix);
    const suggestedInfix = usedFallback
      ? fallback.suggestedInfix
      : sanitizeShortAffix(ai.data?.suggestedInfix) || fallback.suggestedInfix;
    const suggestedSuffix = usedFallback
      ? fallback.suggestedSuffix
      : sanitizeShortAffix(ai.data?.suggestedSuffix) || fallback.suggestedSuffix;

    const rationale = usedFallback
      ? `Disusun otomatis secara terstruktur (${rewrittenTitle.length} karakter) karena layanan AI sedang sibuk. Anda bisa memilih salah satu dari 3 variasi di bawah atau coba klik ulang beberapa detik lagi.`
      : sanitizeTitleOutput(ai.data?.rationale, 240) ||
        `Judul disusun ulang (${rewrittenTitle.length} karakter) dengan kata kunci utama di area layar HP dan sinonim pencarian pembeli.`;

    return NextResponse.json({
      ok: true,
      action: 'rewrite',
      provider: ai.provider || 'deterministic',
      usedFallback,
      rewrittenTitle,
      charCount: rewrittenTitle.length,
      rationale,
      variants,
      suggestedPrefix,
      suggestedInfix,
      suggestedSuffix
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: (err as Error).message || 'Gagal memproses builder judul.' },
      { status: 500 }
    );
  }
}
