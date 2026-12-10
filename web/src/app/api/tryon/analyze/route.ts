import { NextResponse } from 'next/server';
import { callGeminiJson, callGroqJson } from '@/lib/server/ai-providers';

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

interface TryOnBody {
  category?: string;
  product?: {
    title?: string;
    ingredients?: string;
    specifications?: Record<string, string>;
  };
  skinProfile?: { skin_type?: string };
  photoDataUrl?: string | null;
  photoPath?: string | null;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as TryOnBody;
    const category = String(body?.category || 'skincare').toLowerCase();
    const title = String(body?.product?.title || 'Produk').trim();
    const ingredients = String(body?.product?.ingredients || '').trim();
    const specs = body?.product?.specifications || {};
    const skinType = String(body?.skinProfile?.skin_type || 'normal').toLowerCase();

    let suitabilityScore = 82;
    let compatibilityStatus = 'COCOK';
    let summary = `Produk "${title}" siap dievaluasi untuk profil ${skinType}.`;
    const ingredientNotes: string[] = [];

    if (category === 'skincare') {
      const lower = ingredients.toLowerCase();
      if (lower.includes('niacinamide') || lower.includes('panthenol') || lower.includes('ceramide')) {
        ingredientNotes.push('Mengandung bahan penenang & pelindung barrier kulit (Niacinamide/Panthenol/Ceramide).');
      }
      if (lower.includes('alcohol denat') || lower.includes('fragrance') || lower.includes('parfum')) {
        suitabilityScore -= 18;
        ingredientNotes.push('Terdeteksi pewangi/alkohol mengeringkan: perhatikan bila kulit sensitif.');
      }
      if (ingredientNotes.length === 0) {
        ingredientNotes.push('Daftar bahan tidak menunjukkan pemicu iritasi umum pada pengecekan awal.');
      }
      compatibilityStatus = suitabilityScore >= 75 ? 'COCOK' : 'PERLU UJI TEMPEL';
    } else if (category === 'kasur' || category === 'furnitur' || category === 'fashion') {
      const dim = specs.size || 'Ukuran standar';
      compatibilityStatus = 'VERIFIKASI SKALA';
      summary = `Dimensi terdeteksi: ${dim}. Pastikan jarak akses pintu & luas ruangan mencukupi sebelum checkout.`;
    } else {
      const mem = specs.memory_type || 'DDR4';
      const titleUpper = title.toUpperCase();
      const mismatch = (mem === 'DDR4' && titleUpper.includes('DDR5')) || (mem === 'DDR5' && titleUpper.includes('DDR4'));
      compatibilityStatus = mismatch ? 'TIDAK COCOK' : 'COCOK';
      suitabilityScore = mismatch ? 20 : 94;
      summary = mismatch
        ? `Peringatan spesifikasi: produk memuat generasi memori berbeda dari profil ${mem}.`
        : `Spesifikasi ${mem} selaras dengan parameter perangkat.`;
    }

    const aiPrompt = `Berikan evaluasi singkat Bahasa Indonesia (tanpa karakter em-dash) untuk produk "${title}" kategori "${category}", skor awal ${suitabilityScore}/100, info tambahan: "${ingredients || JSON.stringify(specs)}". Balas JSON {"summary": string, "suitabilityScore": number}.`;
    const ai = await runAiJson<{ summary?: string; suitabilityScore?: number }>(
      'Asisten kompatibilitas produk Bahasa Indonesia. Jangan pakai em-dash.',
      aiPrompt
    );

    const finalSummary = ai.data?.summary || summary;
    const finalScore =
      typeof ai.data?.suitabilityScore === 'number' && Number.isFinite(ai.data.suitabilityScore)
        ? Math.max(0, Math.min(100, Math.round(ai.data.suitabilityScore)))
        : suitabilityScore;

    return NextResponse.json({
      success: true,
      mode: category,
      providerUsed: ai.provider || 'deterministic',
      suitabilityScore: finalScore,
      ingredientNotes,
      beforeAfterSimulation: body?.photoDataUrl
        ? { previewUrl: body.photoDataUrl, summary: 'Simulasi pratinjau lokal aktif (privat di perangkat Anda).' }
        : undefined,
      dimensionGuide:
        specs.size
          ? { detectedDimensions: specs.size, scaleNote: 'Bandingkan dengan ukuran area terukur.' }
          : undefined,
      compatibilityStatus,
      summary: finalSummary,
      storedPhotoPath: body?.photoPath || null,
      disclaimer: 'Hasil simulasi bersifat indikatif. Cek kembali label kemasan atau spesifikasi pabrikan.'
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: (err as Error).message || 'Gagal menjalankan analisis Try-On.' },
      { status: 500 }
    );
  }
}
