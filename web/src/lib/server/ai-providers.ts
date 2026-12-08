/**
 * web/src/lib/server/ai-providers.ts
 *
 * Klien server-side eksklusif untuk Gemini 2.5 Flash, Groq (openai/gpt-oss-120b), dan Exa API.
 * Kunci API hanya dibaca dari process.env.* di sisi server Next.js (NFR-11).
 */

export interface ExaReferenceItem {
  title: string;
  url: string;
  marketplace: string;
  price: number | null;
  snippet: string;
}

function detectMarketplace(url: string): string {
  const u = url.toLowerCase();
  if (u.includes('shopee.co.id')) return 'Shopee';
  if (u.includes('tokopedia.com')) return 'Tokopedia';
  if (u.includes('lazada.co.id')) return 'Lazada';
  if (u.includes('blibli.com')) return 'Blibli';
  return 'Marketplace';
}

export function extractRupiahFromText(text: string): number | null {
  if (!text) return null;
  const match = text.match(/Rp\.?\s*([0-9]{1,3}(?:[.,][0-9]{3})+|[0-9]{4,9})/i);
  if (!match?.[1]) return null;
  const val = parseInt(match[1].replace(/[^\d]/g, ''), 10);
  if (!Number.isFinite(val) || val < 1000 || val > 500_000_000) return null;
  return val;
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
  domains: string[] = ['tokopedia.com', 'lazada.co.id', 'blibli.com', 'shopee.co.id'],
  numResultsPerDomain = 3
): Promise<{ results: ExaReferenceItem[]; latencyMs: number; status: string }> {
  const apiKey = process.env.EXA_API_KEY?.trim();
  if (!apiKey) {
    return { results: [], latencyMs: 0, status: 'EXA_KEY_UNSET' };
  }
  const cleanKw = String(keyword || '').trim();
  if (!cleanKw) {
    return { results: [], latencyMs: 0, status: 'EMPTY_KEYWORD' };
  }

  const t0 = Date.now();
  const settled = await Promise.allSettled(
    domains.map((domain) =>
      fetchJsonWithTimeout<{
        results?: Array<{ title?: string; url?: string; text?: string }>;
      }>(
        'https://api.exa.ai/search',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey
          },
          body: JSON.stringify({
            query: cleanKw,
            includeDomains: [domain],
            numResults: numResultsPerDomain,
            type: 'auto',
            contents: { text: { maxCharacters: 450 } }
          })
        },
        8_000
      )
    )
  );

  const latencyMs = Date.now() - t0;
  const seen = new Set<string>();
  const results: ExaReferenceItem[] = [];
  let anyOk = false;

  for (const outcome of settled) {
    if (outcome.status === 'fulfilled' && outcome.value.ok) {
      anyOk = true;
      for (const item of outcome.value.data?.results || []) {
        const url = String(item.url || '').trim();
        if (!url || !/^https?:\/\//i.test(url)) continue;
        const norm = url.split('?')[0].replace(/\/+$/, '').toLowerCase();
        if (seen.has(norm)) continue;
        seen.add(norm);
        const title = String(item.title || 'Produk Marketplace').trim();
        const snippet = String(item.text || '').slice(0, 220);
        results.push({
          title,
          url,
          marketplace: detectMarketplace(url),
          price: extractRupiahFromText(`${title} ${snippet}`),
          snippet
        });
      }
    }
  }

  return {
    results,
    latencyMs,
    status: anyOk ? `OK (${results.length} hasil)` : 'EXA_UNAVAILABLE'
  };
}
