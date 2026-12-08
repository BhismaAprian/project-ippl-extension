import { NextResponse } from 'next/server';

interface ProviderStatusEntry {
  provider: 'gemini' | 'groq' | 'exa' | 'magpie';
  label: string;
  envVar: string;
  role: string;
  configured: boolean;
}

function getProviderStatuses(): ProviderStatusEntry[] {
  return [
    {
      provider: 'gemini',
      label: 'Gemini 2.5 Flash',
      envVar: 'GEMINI_API_KEY',
      role: 'Strategi Pasar, Audit Ulasan & Copilot',
      configured: Boolean(process.env.GEMINI_API_KEY?.trim())
    },
    {
      provider: 'groq',
      label: 'Groq (openai/gpt-oss-120b)',
      envVar: 'GROQ_API_KEY',
      role: 'Failover AI Cepat & Audit Listing',
      configured: Boolean(process.env.GROQ_API_KEY?.trim())
    },
    {
      provider: 'exa',
      label: 'Exa Cross-Marketplace Search',
      envVar: 'EXA_API_KEY',
      role: 'Perbandingan 4 Marketplace & Arbitrase',
      configured: Boolean(process.env.EXA_API_KEY?.trim())
    },
    {
      provider: 'magpie',
      label: 'Magpie Marketplace Data',
      envVar: 'MAGPIE_API_KEY',
      role: 'Ekstraksi & Verifikasi Ekosistem Ekstensi',
      configured: Boolean(process.env.MAGPIE_API_KEY?.trim())
    }
  ];
}

async function probeWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 6_000
): Promise<{ ok: boolean; status: number; latencyMs: number; detail: string }> {
  const t0 = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal, cache: 'no-store' });
    const latencyMs = Date.now() - t0;
    return {
      ok: res.ok,
      status: res.status,
      latencyMs,
      detail: res.ok ? `Terhubung (${res.status})` : `HTTP ${res.status}`
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      latencyMs: Date.now() - t0,
      detail: (err as Error)?.name === 'AbortError' ? 'Timeout (>6s)' : 'Gagal menjangkau host'
    };
  } finally {
    clearTimeout(timer);
  }
}

async function testSingleProvider(provider: ProviderStatusEntry['provider']) {
  if (provider === 'gemini') {
    const key = process.env.GEMINI_API_KEY?.trim();
    if (!key) return { provider, ok: false, configured: false, latencyMs: 0, detail: 'GEMINI_API_KEY belum diisi' };
    const r = await probeWithTimeout(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          contents: [{ parts: [{ text: 'Balas OK' }] }],
          generationConfig: { maxOutputTokens: 8 }
        })
      }
    );
    return { provider, configured: true, ...r };
  }

  if (provider === 'groq') {
    const key = process.env.GROQ_API_KEY?.trim();
    if (!key) return { provider, ok: false, configured: false, latencyMs: 0, detail: 'GROQ_API_KEY belum diisi' };
    const r = await probeWithTimeout('https://api.groq.com/openai/v1/models', {
      method: 'GET',
      headers: { Authorization: `Bearer ${key}` }
    });
    return { provider, configured: true, ...r };
  }

  if (provider === 'exa') {
    const key = process.env.EXA_API_KEY?.trim();
    if (!key) return { provider, ok: false, configured: false, latencyMs: 0, detail: 'EXA_API_KEY belum diisi' };
    const r = await probeWithTimeout('https://api.exa.ai/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': key },
      body: JSON.stringify({ query: 'botol minum stainless', numResults: 1, type: 'auto' })
    });
    return { provider, configured: true, ...r };
  }

  const magpieKey = process.env.MAGPIE_API_KEY?.trim();
  if (!magpieKey) {
    return { provider: 'magpie', ok: false, configured: false, latencyMs: 0, detail: 'MAGPIE_API_KEY belum diisi' };
  }
  return {
    provider: 'magpie',
    ok: true,
    configured: true,
    status: 200,
    latencyMs: 0,
    detail: 'MAGPIE_API_KEY terdeteksi di server env (NFR-11)'
  };
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    securityMode: 'SERVER_SIDE_ENV_ONLY',
    providers: getProviderStatuses()
  });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      provider?: 'gemini' | 'groq' | 'exa' | 'magpie' | 'all';
    };
    const target = body?.provider || 'all';
    const list: ProviderStatusEntry['provider'][] =
      target === 'all' ? ['gemini', 'groq', 'exa', 'magpie'] : [target];

    const checks = await Promise.all(list.map((p) => testSingleProvider(p)));
    return NextResponse.json({
      ok: true,
      securityMode: 'SERVER_SIDE_ENV_ONLY',
      checks
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: (err as Error).message || 'Gagal menjalankan diagnostik API.' },
      { status: 500 }
    );
  }
}
