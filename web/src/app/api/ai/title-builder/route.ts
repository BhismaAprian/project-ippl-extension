import { NextResponse } from 'next/server';
import { callGeminiJson, callGroqJson } from '@/lib/server/ai-providers';

export const maxDuration = 60;

async function runAiJson<T>(
  systemPrompt: string,
  prompt: string
): Promise<{ provider: 'gemini' | 'groq' | 'deterministic'; data: T | null }> {
  const gem = await callGeminiJson<T>(`${systemPrompt}\n\n${prompt}`);
  if (gem) return { provider: 'gemini', data: gem };
  const groq = await callGroqJson<T>(systemPrompt, prompt);
  if (groq) return { provider: 'groq', data: groq };
  return { provider: 'deterministic', data: null };
}

interface TitleBuilderApiRequest {
  action?: 'analyze' | 'rewrite';
  currentTitle?: string;
  primaryKeyword?: string;
  selectedKeywords?: string[];
  prefix?: string;
  infix?: string;
  suffix?: string;
  marketplace?: string;
  priceBand?: { p25?: number; median?: number };
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as TitleBuilderApiRequest;
    const action = body?.action === 'rewrite' ? 'rewrite' : 'analyze';
    const currentTitle = String(body?.currentTitle || '').trim();
    const primaryKeyword = String(body?.primaryKeyword || '').trim();
    const selectedKeywords = Array.isArray(body?.selectedKeywords) ? body.selectedKeywords.filter(Boolean) : [];
    const marketplace = String(body?.marketplace || 'shopee').toUpperCase();

    if (!currentTitle && selectedKeywords.length === 0) {
      return NextResponse.json(
        { ok: false, error: 'Pilih minimal 1 kata kunci atau isi judul terlebih dahulu.' },
        { status: 400 }
      );
    }

    if (action === 'analyze') {
      const charCount = currentTitle.length;
      const words = currentTitle.toLowerCase().split(/\s+/).filter(Boolean);
      const counts = new Map<string, number>();
      for (const w of words) counts.set(w, (counts.get(w) || 0) + 1);
      const duplicateWords = Array.from(counts.entries())
        .filter(([, c]) => c > 1)
        .map(([w]) => w);

      const deterministicScore = Math.max(
        35,
        Math.min(
          98,
          60 +
            (charCount >= 95 && charCount <= 255 ? 20 : charCount >= 50 ? 8 : 0) +
            (primaryKeyword && currentTitle.toLowerCase().startsWith(primaryKeyword.toLowerCase()) ? 12 : 4) -
            duplicateWords.length * 6
        )
      );

      const prompt = `Analisis kualitas judul SEO produk ${marketplace} berikut ini: "${currentTitle}".
Kata kunci utama target: "${primaryKeyword}". Jumlah karakter: ${charCount} (target ideal 95-255).
Balas JSON tepat: {"score": number, "verdict": string, "strengths": string[], "improvements": string[]}.
Gunakan Bahasa Indonesia awam tanpa karakter em-dash.`;

      const ai = await runAiJson<{
        score?: number;
        verdict?: string;
        strengths?: string[];
        improvements?: string[];
      }>(
        'Pakar SEO marketplace Indonesia. Balas JSON valid tanpa markdown dan tanpa em-dash.',
        prompt
      );

      const strengths = ai.data?.strengths?.length
        ? ai.data.strengths
        : [
            primaryKeyword
              ? `Kata kunci utama "${primaryKeyword}" sudah tercantum untuk menangkap pencarian pembeli.`
              : 'Struktur kata kunci sudah terbaca jelas.',
            duplicateWords.length === 0
              ? 'Tidak ada pengulangan kata berlebihan.'
              : `Perlu perapian pada kata berulang: ${duplicateWords.join(', ')}.`
          ];

      const improvements = ai.data?.improvements?.length
        ? ai.data.improvements
        : [
            charCount < 95
              ? `Tambahkan ${95 - charCount} karakter lagi (misal bahan, ukuran, atau fungsi utama) agar mendekati batas ideal 95-255 karakter.`
              : 'Panjang karakter sudah memadai untuk indeks pencarian marketplace.',
            'Pertimbangkan menyebut manfaat spesifik atau garansi pada bagian akhiran.'
          ];

      return NextResponse.json({
        ok: true,
        action: 'analyze',
        provider: ai.provider || 'deterministic',
        score: typeof ai.data?.score === 'number' ? Math.round(ai.data.score) : deterministicScore,
        verdict:
          ai.data?.verdict ||
          (charCount >= 95 ? 'Struktur judul kuat dan siap tayang.' : 'Judul rapi, masih bisa diperkaya detail produk hingga minimal 95 karakter.'),
        strengths,
        improvements,
        duplicateWords
      });
    }

    // action === 'rewrite'
    const prompt = `Susun ulang judul SEO produk ${marketplace} Bahasa Indonesia yang natural dan mudah dibaca pembeli.
Wajib memulai judul dengan kata kunci utama "${primaryKeyword || selectedKeywords[0] || ''}".
Gabungkan kata kunci: ${selectedKeywords.join(', ')}.
Awalan: "${body?.prefix || ''}", Sisipan: "${body?.infix || ''}", Akhiran: "${body?.suffix || ''}".
Panjang ideal 95 sampai 210 karakter (maksimal 255), tanpa spam simbol atau huruf kapital semua, tanpa em-dash.
Balas JSON: {"rewrittenTitle": string, "rationale": string}.`;

    const ai = await runAiJson<{
      rewrittenTitle?: string;
      rationale?: string;
    }>(
      'Copywriter SEO e-commerce Indonesia. Balas JSON valid tanpa markdown dan tanpa em-dash.',
      prompt
    );

    const fallbackPieces = [
      primaryKeyword,
      body?.prefix,
      ...selectedKeywords.filter((k) => k.toLowerCase() !== primaryKeyword.toLowerCase()),
      body?.infix,
      body?.suffix
    ]
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 255);

    const rewrittenTitle = String(ai.data?.rewrittenTitle || currentTitle || fallbackPieces)
      .replace(/—/g, '-')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 255);

    return NextResponse.json({
      ok: true,
      action: 'rewrite',
      provider: ai.provider || 'deterministic',
      rewrittenTitle,
      rationale:
        ai.data?.rationale ||
        'Judul disusun ulang dengan kata kunci utama di posisi depan agar relevan dengan niat cari pembeli.'
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: (err as Error).message || 'Gagal memproses builder judul.' },
      { status: 500 }
    );
  }
}
