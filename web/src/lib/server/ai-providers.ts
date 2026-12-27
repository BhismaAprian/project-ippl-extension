/**
 * web/src/lib/server/ai-providers.ts
 *
 * Klien server-side eksklusif untuk Gemini 2.5 Flash, Groq (openai/gpt-oss-120b), dan Exa API.
 * Kunci API hanya dibaca dari process.env.* di sisi server Next.js (NFR-11).
 */

import {
  extractRupiahPriceFromText,
  searchFourMarketplacesExa,
  type ExaMarketplaceSummarySlot,
  type ExaNoticeItem
} from '@/lib/exa-marketplace-search';

export interface ExaReferenceItem {
  title: string;
  url: string;
  marketplace: string;
  price: number | null;
  shopName?: string | null;
  imageUrl?: string | null;
  snippet: string;
}

export function extractRupiahFromText(text: string): number | null {
  return extractRupiahPriceFromText(text);
}

async function fetchJsonWithTimeout<T>(
  url: string,
  init: RequestInit,
  timeoutMs = 10_000
): Promise<{ ok: boolean; status: number; data: T | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal, cache: 'no-store' });
    let data: T | null = null;
    try {
      data = (await res.json()) as T;
    } catch {
      data = null;
    }
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  } finally {
    clearTimeout(timer);
  }
}

function parseJsonSafe<T>(rawText: string): T | null {
  if (!rawText) return null;
  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

const GEMINI_JSON_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'] as const;
const GROQ_JSON_MODELS = ['openai/gpt-oss-120b', 'llama-3.3-70b-versatile'] as const;

/**
 * Memanggil Gemini GenerateContent API dengan keluaran JSON terstruktur dan failover model aktif.
 * @param prompt - Instruksi lengkap beserta skema JSON yang diharapkan.
 * @param timeoutMs - Batas waktu per percobaan model dalam milidetik (default 15.000 ms).
 * @returns Objek JSON hasil parsing tipe `T`, atau `null` bila seluruh model gagal.
 */
export async function callGeminiJson<T>(prompt: string, timeoutMs = 15_000): Promise<T | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const tryModel = async (model: string) => {
    const generationConfig: Record<string, unknown> = {
      temperature: 0.25,
      responseMimeType: 'application/json'
    };

    return fetchJsonWithTimeout<{
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    }>(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig
        })
      },
      timeoutMs
    );
  };

  for (const model of GEMINI_JSON_MODELS) {
    const res = await tryModel(model);
    if (!res.ok) {
      console.warn(`[ai-providers] Gemini model ${model} gagal (status=${res.status})`);
      continue;
    }
    const text = res.data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsed = parseJsonSafe<T>(text);
    if (parsed) return parsed;
    console.warn(`[ai-providers] Gemini model ${model} mengembalikan JSON tidak valid`);
  }
  return null;
}

/**
 * Memanggil Groq Chat Completions API dengan mode `json_object` dan failover model aktif.
 * @param systemPrompt - Peran sistem dan aturan keluaran JSON.
 * @param userPrompt - Instruksi utama untuk diproses model.
 * @param timeoutMs - Batas waktu per percobaan model dalam milidetik (default 15.000 ms).
 * @returns Objek JSON hasil parsing tipe `T`, atau `null` bila seluruh model gagal.
 */
export async function callGroqJson<T>(
  systemPrompt: string,
  userPrompt: string,
  timeoutMs = 15_000
): Promise<T | null> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) return null;

  const tryModel = async (model: string) => {
    return fetchJsonWithTimeout<{
      choices?: Array<{ message?: { content?: string } }>;
    }>(
      'https://api.groq.com/openai/v1/chat/completions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model,
          temperature: 0.25,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
          ]
        })
      },
      timeoutMs
    );
  };

  for (const model of GROQ_JSON_MODELS) {
    const res = await tryModel(model);
    if (!res.ok) {
      console.warn(`[ai-providers] Groq model ${model} gagal (status=${res.status})`);
      continue;
    }
    const text = res.data?.choices?.[0]?.message?.content || '';
    const parsed = parseJsonSafe<T>(text);
    if (parsed) return parsed;
    console.warn(`[ai-providers] Groq model ${model} mengembalikan JSON tidak valid`);
  }
  return null;
}

export async function searchExaCrossMarket(
  keyword: string,
  domains: string[] = ['shopee.co.id', 'tokopedia.com', 'lazada.co.id', 'blibli.com'],
  numResultsPerDomain = 8,
  options?: { mode?: 'deep' | 'deep-lite' | 'auto'; referencePrice?: number | null; kind?: 'product' | 'store' }
): Promise<{
  results: Array<ExaReferenceItem & { grounded?: boolean; relevanceScore?: number }>;
  marketplaceSummary: ExaMarketplaceSummarySlot[];
  exaMode: 'deep' | 'deep-lite' | 'auto' | 'none';
  exaModeUsed: 'deep' | 'deep-lite' | 'auto' | 'none';
  groundingCount: number;
  notices: ExaNoticeItem[];
  latencyMs: number;
  status: string;
}> {
  const exaRes = await searchFourMarketplacesExa({
    query: keyword,
    domains,
    numResultsPerDomain,
    mode: options?.mode || 'deep',
    referencePrice: options?.referencePrice ?? null,
    kind: options?.kind || 'product'
  });

  return {
    results: exaRes.results.map((r) => ({
      title: r.title,
      url: r.url,
      marketplace: r.marketplace,
      price: r.price,
      shopName: r.shopName,
      imageUrl: r.imageUrl ?? null,
      snippet: r.snippet,
      grounded: r.grounded,
      relevanceScore: r.relevanceScore
    })),
    marketplaceSummary: exaRes.marketplaceSummary,
    exaMode: exaRes.exaMode,
    exaModeUsed: exaRes.exaModeUsed,
    groundingCount: exaRes.groundingCount,
    notices: exaRes.notices,
    latencyMs: exaRes.latencyMs,
    status: exaRes.status
  };
}
