import { NextResponse } from 'next/server';
import { callGeminiJson, callGroqJson } from '@/lib/server/ai-providers';
import { formatRp } from '@/lib/market-analytics';

interface CopilotMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface CopilotRequest {
  persona?: 'seller' | 'buyer';
  messages?: CopilotMessage[];
  activeContext?: Record<string, unknown>;
}

function buildDeterministicCopilotAnswer(
  persona: 'seller' | 'buyer',
  question: string,
  ctx: Record<string, unknown>
): { answer: string; evidenceUsed: string[] } {
  const q = question.toLowerCase();
  const evidenceUsed: string[] = [];

  if (persona === 'seller') {
    const kpis = (ctx.kpis || {}) as Record<string, number | string | null>;
    const keyword = String(ctx.keyword || 'kata kunci aktif');
    const margin = (ctx.margin || null) as Record<string, number | string | null> | null;
    const sweetSpot = String(ctx.sweetSpotLabel || '');

    const pageType = String(ctx.pageType || 'market');

    if (pageType === 'project' && ctx.projectName) {
      evidenceUsed.push(`Folder Riset "${String(ctx.projectName)}"`);
      return {
        answer: `Project "${String(ctx.projectName)}" berisi ${String(ctx.productCount ?? 0)} produk dengan estimasi omzet rata-rata ${formatRp(Number(ctx.avgMonthlyRevenue || 0))}/bln. Klik "Generate Judul & USP" pada produk pembanding terkuat untuk menutup keluhan varian kompetitor.`,
        evidenceUsed
      };
    }

    if (pageType === 'shop' && ctx.shopName) {
      evidenceUsed.push(`Snapshot Toko "${String(ctx.shopName)}"`);
      return {
        answer: `Toko "${String(ctx.shopName)}" membukukan estimasi omzet ${formatRp(Number(ctx.estMonthlyRevenueIdr || 0))}/bln dari ${String(ctx.totalActiveProducts ?? '-')} produk aktif dengan kategori dominan ${String(ctx.dominantCategory || '-')}. Celah masuk terbaik ada pada perbaikan ${String(ctx.complaintCount || 0)} isu keluhan bintang 1-2 yang tercatat.`,
        evidenceUsed
      };
    }

    if (margin && (q.includes('margin') || q.includes('roas') || q.includes('harga jual'))) {
      evidenceUsed.push('Simulator Margin/ROAS');
      return {
        answer: `Berdasarkan simulasi saat ini, margin bersih Anda ${margin.netMarginPct}% (${formatRp(Number(margin.netContribution))}) dengan Break-Even ROAS ${margin.breakEvenRoas ?? '-'}x. ${String(margin.vsMedianLabel || '')}.`,
        evidenceUsed
      };
    }

    if (kpis.totalAnalyzed) {
      evidenceUsed.push(`Dataset "${keyword}" (${kpis.totalAnalyzed} produk)`);
      if (q.includes('baru') || q.includes('umur') || q.includes('bersaing')) {
        return {
          answer: `Pada pasar "${keyword}", rentang umur listing tercatat ${kpis.ageRangeLabel || '-'} dengan skor peluang ${kpis.opportunityScore ?? '-'}/100 (${kpis.opportunityLabel || '-'}). Fokuskan peluncuran pada rentang harga ${sweetSpot || formatRp(Number(kpis.medianPrice))} untuk mempercepat traksi awal.`,
          evidenceUsed
        };
      }
      return {
        answer: `Ringkasan data "${keyword}": Estimasi Market Size ~${formatRp(Number(kpis.marketSizeEst30d))}/bln dari ${kpis.totalAnalyzed} produk (${kpis.uniqueShopCount || '-'} toko), median harga ${formatRp(Number(kpis.medianPrice))}, dan Sweet Spot di ${sweetSpot || 'sekitar median'}. Gunakan Competitor Lab untuk memastikan margin bersih >= 20% di harga tersebut.`,
        evidenceUsed
      };
    }

    return {
      answer: 'Sinkronkan sesi riset keyword dari Chrome Extension atau pilih kata kunci di layar agar Copilot dapat menghitung rekomendasi dari angka pasar aktual.',
      evidenceUsed: ['Konteks Penjual']
    };
  }

  // Buyer persona fallback
  const pdp = (ctx.pdpAudit || null) as Record<string, unknown> | null;
  const bundle = (ctx.bundle || null) as Record<string, unknown> | null;

  if (pdp && pdp.product) {
    const prod = pdp.product as Record<string, unknown>;
    const deal = (pdp.deal || {}) as Record<string, unknown>;
    evidenceUsed.push('Audit Produk PDP Extension');
    if (q.includes('garansi')) {
      const w = (pdp.warranty || {}) as Record<string, string>;
      return {
        answer: `Informasi garansi terdeteksi pada "${String(prod.title || 'produk')}": ${w.type || 'tidak dicantumkan eksplisit'} (${w.duration || '-'}). Pastikan menyimpan bukti transaksi dan video unboxing sebelum checkout.`,
        evidenceUsed
      };
    }
    return {
      answer: `Untuk "${String(prod.title || 'produk')}" (${formatRp(Number(prod.price))}), skor keputusan tercatat ${String(deal.dealScore ?? '-')}/100 (${String(deal.verdict || 'CHECK')}). ${String(deal.verdictReason || 'Periksa kembali ulasan varian sebelum membeli.')}`,
      evidenceUsed
    };
  }

  if (bundle) {
    evidenceUsed.push('Paket Bundler Aktif');
    return {
      answer: `Paket "${String(bundle.title || 'Belanja')}" memiliki estimasi total ${formatRp(Number(bundle.total_estimated_price))} (batas anggaran ${formatRp(Number(bundle.budget_limit))}). Klik "Siapkan Keranjang" bila ingin membuka daftar tab produk secara asistif di ekstensi.`,
      evidenceUsed
    };
  }

  return {
    answer: 'Ceritakan kebutuhan produk dan anggaran Anda di kolom AI Concierge, atau kirim produk dari Chrome Extension untuk diaudit di sini.',
    evidenceUsed: ['Konteks Pembeli']
  };
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as CopilotRequest;
    const persona: 'seller' | 'buyer' = body?.persona === 'buyer' ? 'buyer' : 'seller';
    const messages = Array.isArray(body?.messages) ? body.messages : [];
    const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user')?.content?.trim() || '';

    if (!lastUserMsg) {
      return NextResponse.json({ ok: false, error: 'Pertanyaan pengguna wajib diisi.' }, { status: 400 });
    }

    const activeContext = body?.activeContext || {};
    const sysPrompt = `Anda adalah Data-Grounded Copilot Shopping Intelligence untuk ${persona === 'seller' ? 'PENJUAL e-commerce Indonesia' : 'PEMBELI e-commerce Indonesia'}.
ATURAN KETAT:
1. Jawab ringkas (maksimal 4 kalimat) dalam Bahasa Indonesia baku tanpa kata promosi subjektif.
2. Hanya gunakan angka dan fakta yang ada pada DATASET AKTIF berikut. Jika data tidak tersedia, nyatakan secara jujur tanpa mengarang.
3. Kembalikan HANYA JSON valid: { "answer": "string", "evidenceUsed": ["sumber data singkat"] }`;

    const userPrompt = `DATASET AKTIF:\n${JSON.stringify(activeContext).slice(0, 6000)}\n\nRIWAYAT SINGKAT:\n${JSON.stringify(messages.slice(-6))}\n\nPERTANYAAN TERAKHIR:\n${lastUserMsg}`;

    let provider: 'groq' | 'gemini' | 'deterministic' = 'deterministic';
    let ai = await callGroqJson<{ answer?: string; evidenceUsed?: string[] }>(sysPrompt, userPrompt, 9_000);
    if (ai?.answer) {
      provider = 'groq';
    } else {
      ai = await callGeminiJson<{ answer?: string; evidenceUsed?: string[] }>(`${sysPrompt}\n\n${userPrompt}`, 9_000);
      if (ai?.answer) provider = 'gemini';
    }

    if (ai?.answer) {
      return NextResponse.json({
        ok: true,
        provider,
        answer: ai.answer.trim(),
        evidenceUsed: Array.isArray(ai.evidenceUsed) ? ai.evidenceUsed.slice(0, 4) : ['Dataset Layar Aktif']
      });
    }

    const fallback = buildDeterministicCopilotAnswer(persona, lastUserMsg, activeContext);
    return NextResponse.json({
      ok: true,
      provider: 'deterministic',
      answer: fallback.answer,
      evidenceUsed: fallback.evidenceUsed
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: (err as Error).message || 'Gagal memproses pesan Copilot.' },
      { status: 500 }
    );
  }
}
