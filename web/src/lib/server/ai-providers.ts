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

export async function callGeminiJson<T>(prompt: string, timeoutMs = 10_000): Promise<T | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const tryModel = async (model: string) => {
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
          generationConfig: {
            temperature: 0.2,
            responseMimeType: 'application/json'
          }
        })
      },
      timeoutMs
    );
  };

  let res = await tryModel('gemini-2.5-flash');
  if (res.status === 404) {
    res = await tryModel('gemini-3.5-flash-lite');
  }
  if (!res.ok) return null;
  const text = res.data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  return parseJsonSafe<T>(text);
}

export async function callGroqJson<T>(
  systemPrompt: string,
  userPrompt: string,
  timeoutMs = 10_000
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
          temperature: 0.2,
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

  let res = await tryModel('openai/gpt-oss-120b');
  if (!res.ok && (res.status === 404 || res.status === 429 || res.status >= 500)) {
    res = await tryModel('llama-3.1-70b-versatile');
  }
  if (!res.ok) return null;
  const text = res.data?.choices?.[0]?.message?.content || '';
  return parseJsonSafe<T>(text);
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
