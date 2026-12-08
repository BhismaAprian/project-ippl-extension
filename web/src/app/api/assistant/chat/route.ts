import { NextResponse } from 'next/server';
import { callGroqJson, searchExaCrossMarket } from '@/lib/server/ai-providers';
import { createSupabaseServerClient } from '@/lib/supabase/server';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface ParsedIntent {
  needsClarification?: boolean;
  questions?: string[];
  quickChips?: string[];
  bundleTitle?: string;
  budgetLimit?: number | null;
  slots?: Array<{ roleLabel: string; query: string; maxSharePct?: number }>;
}

const ACCESSORY_BANNED = ['sprei', 'seprai', 'sarung', 'cover', 'tas ', 'charger', 'kabel', 'stiker', 'casing'];

function parseBudgetFromIndonesianText(text: string): number | null {
  const lower = text.toLowerCase();
  const jt = lower.match(/(\d+(?:[.,]\d+)?)\s*(?:jt|juta)/);
  if (jt?.[1]) {
    const v = parseFloat(jt[1].replace(',', '.'));
    if (Number.isFinite(v) && v > 0) return Math.round(v * 1_000_000);
  }
  const rb = lower.match(/(\d+(?:[.,]\d+)?)\s*(?:rb|ribu|k)\b/);
  if (rb?.[1]) {
    const v = parseFloat(rb[1].replace(',', '.'));
    if (Number.isFinite(v) && v > 0) return Math.round(v * 1_000);
  }
  const plain = lower.match(/rp\.?\s*([0-9]{1,3}(?:[.,][0-9]{3})+)/);
  if (plain?.[1]) {
    const v = parseInt(plain[1].replace(/[^\d]/g, ''), 10);
    if (Number.isFinite(v) && v >= 10_000) return v;
  }
  return null;
}

function isLikelyAccessoryMismatch(slotQuery: string, candidateTitle: string): boolean {
  const qLow = slotQuery.toLowerCase();
  const tLow = candidateTitle.toLowerCase();
  const firstWords = tLow.split(/\s+/).slice(0, 4).join(' ');
  for (const acc of ACCESSORY_BANNED) {
    if (!qLow.includes(acc.trim()) && firstWords.includes(acc)) {
      return true;
    }
  }
  return false;
}

function buildFallbackSlots(fullText: string): Array<{ roleLabel: string; query: string; estPrice: number }> {
  const low = fullText.toLowerCase();
  if (low.includes('kasur') || low.includes('springbed')) {
    return [
      { roleLabel: 'Unit Utama', query: 'kasur springbed 160x200', estPrice: 2_650_000 },
      { roleLabel: 'Pelengkap Tidur', query: 'bantal guling microfiber hotel', estPrice: 290_000 }
    ];
  }
  if (low.includes('laptop') || low.includes('kerja')) {
    return [
      { roleLabel: 'Perangkat Utama', query: 'laptop kerja ram 16gb ssd 512gb', estPrice: 5_950_000 },
      { roleLabel: 'Aksesoris Kerja', query: 'mouse wireless silent ergonomic', estPrice: 245_000 }
    ];
  }
  if (low.includes('skincare')) {
    return [
      { roleLabel: 'Pembersih', query: 'facial wash gentle low ph', estPrice: 75_000 },
      { roleLabel: 'Pelembap', query: 'moisturizer ceramide barrier', estPrice: 125_000 },
      { roleLabel: 'Perlindungan UV', query: 'sunscreen spf 50 pa++++ ringan', estPrice: 95_000 }
    ];
  }
  const cleanQuery = fullText.replace(/budget|anggaran|rp\.?\s*[\d.,]+|juta|jt|ribu|rb/gi, '').trim().slice(0, 60) || 'produk pilihan';
  return [
    { roleLabel: 'Produk Utama', query: cleanQuery, estPrice: 350_000 }
  ];
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { messages?: ChatMessage[] };
    const messages = Array.isArray(body?.messages) ? body.messages : [];
    const userMessages = messages.filter((m) => m.role === 'user');
    if (userMessages.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Field messages wajib berisi minimal satu pesan pengguna.' },
        { status: 400 }
      );
    }

    const combinedText = userMessages.map((m) => m.content).join(' ');
    const detectedBudget = parseBudgetFromIndonesianText(combinedText);

    // 1. Slot-filling klarifikasi jika anggaran belum disebut pada pesan pertama
    const aiIntent = await callGroqJson<ParsedIntent>(
      'Anda adalah AI Shopping Concierge e-commerce Indonesia. Ekstrak kebutuhan paket belanja dan kembalikan hanya JSON valid.',
      `Percakapan pengguna: ${JSON.stringify(messages.slice(-6))}
Jika kebutuhan atau anggaran masih terlalu samar (hanya 1 pesan singkat tanpa budget & kategori jelas), set needsClarification: true dengan maks 2 pertanyaan singkat + 3 quickChips.
Jika sudah cukup jelas, set needsClarification: false dan susun 1-3 slot produk konkret.
Format JSON:
{
  "needsClarification": boolean,
  "questions": ["pertanyaan 1"],
  "quickChips": ["opsi cepat 1", "opsi cepat 2", "opsi cepat 3"],
  "bundleTitle": "Nama Paket",
  "budgetLimit": number | null,
  "slots": [{ "roleLabel": "Peran Produk", "query": "query pencarian 3-5 kata", "maxSharePct": 70 }]
}`,
      8_000
    );

    if (aiIntent?.needsClarification && userMessages.length === 1 && !detectedBudget) {
      return NextResponse.json({
        success: true,
        mode: 'CLARIFICATION',
        questions: (aiIntent.questions || ['Berapa perkiraan batas anggaran total Anda?', 'Apakah ada merek atau ukuran spesifik yang diutamakan?']).slice(0, 2),
        quickChips: (aiIntent.quickChips || ['Budget 500rb', 'Budget 2 Juta', 'Budget 5 Juta']).slice(0, 4)
      });
    }

    if (!detectedBudget && userMessages.length === 1 && combinedText.trim().split(/\s+/).length < 4) {
      return NextResponse.json({
        success: true,
        mode: 'CLARIFICATION',
        questions: [
          'Berapa perkiraan batas anggaran total paket belanja Anda?',
          'Ada spesifikasi ukuran/kapasitas khusus yang perlu diprioritaskan?'
        ],
        quickChips: [
          `${combinedText.trim()} budget 500rb`,
          `${combinedText.trim()} budget 2 juta`,
          `${combinedText.trim()} budget 5 juta`
        ]
      });
    }

    const budgetLimit = aiIntent?.budgetLimit || detectedBudget || null;
    const fallbackSlots = buildFallbackSlots(combinedText);
    const slots = (Array.isArray(aiIntent?.slots) && aiIntent.slots.length > 0)
      ? aiIntent.slots.slice(0, 3).map((s, idx) => ({
          roleLabel: s.roleLabel || `Item ${idx + 1}`,
          query: s.query || fallbackSlots[0].query,
          estPrice: Math.round((budgetLimit || 1_000_000) * ((s.maxSharePct || Math.round(100 / Math.max(1, aiIntent.slots!.length))) / 100) * 0.8)
        }))
      : fallbackSlots;

    // 2. Pencarian kandidat lintas marketplace via Exa + Gatekeeper anti-aksesoris
    const items = [];
    const marketplaces = ['shopee', 'tokopedia', 'lazada', 'blibli'];

    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      const exa = await searchExaCrossMarket(slot.query, ['shopee.co.id', 'tokopedia.com', 'lazada.co.id', 'blibli.com'], 2);
      const valid = exa.results.filter((r) => !isLikelyAccessoryMismatch(slot.query, r.title));
      const chosen = valid.find((r) => r.price && (!budgetLimit || r.price <= budgetLimit)) || valid[0];

      if (chosen) {
        items.push({
          id: `item-${Date.now()}-${i}`,
          marketplace: chosen.marketplace.toLowerCase(),
          product_url: chosen.url,
          title: chosen.title,
          price: chosen.price || slot.estPrice,
          image_url: null,
          role_label: slot.roleLabel,
          selected_variant: null,
          ai_rationale: `Kandidat lolos filter Gatekeeper untuk peran "${slot.roleLabel}" di ${chosen.marketplace}.`
        });
      } else {
        const mkt = marketplaces[i % marketplaces.length];
        const searchUrl = mkt === 'tokopedia'
          ? `https://www.tokopedia.com/search?st=product&q=${encodeURIComponent(slot.query)}`
          : mkt === 'lazada'
            ? `https://www.lazada.co.id/catalog/?q=${encodeURIComponent(slot.query)}`
            : mkt === 'blibli'
              ? `https://www.blibli.com/cari/${encodeURIComponent(slot.query)}`
              : `https://shopee.co.id/search?keyword=${encodeURIComponent(slot.query)}`;
        items.push({
          id: `item-${Date.now()}-${i}`,
          marketplace: mkt,
          product_url: searchUrl,
          title: `Rekomendasi ${slot.query}`,
          price: budgetLimit ? Math.min(slot.estPrice, Math.round(budgetLimit / slots.length)) : slot.estPrice,
          image_url: null,
          role_label: slot.roleLabel,
          selected_variant: null,
          ai_rationale: `Tautan pencarian langsung terkurasi (mode fallback lokal NFR-06) untuk "${slot.roleLabel}".`
        });
      }
    }

    const totalEstimated = items.reduce((acc, it) => acc + (Number(it.price) || 0), 0);
    const bundleId = `bundle-${Date.now()}`;
    const bundle = {
      id: bundleId,
      title: aiIntent?.bundleTitle || `Paket ${slots[0]?.query || 'Belanja Pilihan'}`,
      budget_limit: budgetLimit,
      total_estimated_price: totalEstimated,
      status: 'DRAFT' as const,
      items
    };

    // Simpan opsional ke Supabase bila pengguna login
    try {
      const supabase = createSupabaseServerClient();
      if (supabase) {
        const { data: userData } = await supabase.auth.getUser();
        if (userData?.user?.id) {
          const { data: inserted } = await supabase
            .from('bundles')
            .insert({
              user_id: userData.user.id,
              title: bundle.title,
              prompt_context: combinedText.slice(0, 500),
              budget_limit: bundle.budget_limit,
              total_estimated_price: bundle.total_estimated_price,
              status: 'DRAFT'
            })
            .select('id')
            .single();
          if (inserted?.id) {
            bundle.id = inserted.id;
            await supabase.from('bundle_items').insert(
              items.map((it) => ({
                bundle_id: inserted.id,
                marketplace: it.marketplace,
                product_url: it.product_url,
                title: it.title,
                price: it.price,
                image_url: it.image_url,
                role_label: it.role_label,
                selected_variant: it.selected_variant,
                ai_rationale: it.ai_rationale
              }))
            );
          }
        }
      }
    } catch {
      // Tetap lanjutkan pada mode tamu bila penyimpanan cloud tidak aktif
    }

    return NextResponse.json({
      success: true,
      mode: 'BUNDLE_SYNTHESIS',
      bundle
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: (err as Error).message || 'Gagal merakit paket belanja.' },
      { status: 500 }
    );
  }
}
