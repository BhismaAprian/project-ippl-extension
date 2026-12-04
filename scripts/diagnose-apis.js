#!/usr/bin/env node
/**
 * scripts/diagnose-apis.js
 *
 * Utilitas CLI diagnostik untuk menguji konektivitas dan status HTTP
 * 4 Cloud API (Exa, Magpie, Groq, Gemini) dari environment variables:
 *   EXA_API_KEY, MAGPIE_API_KEY, GROQ_API_KEY, GEMINI_API_KEY
 *
 * Penggunaan:
 *   EXA_API_KEY=... MAGPIE_API_KEY=... GROQ_API_KEY=... GEMINI_API_KEY=... node scripts/diagnose-apis.js
 */

const { MagpieProvider } = require('../extension/shared/providers/magpie-provider.js');

async function runDiagnostics() {
    const keys = {
        exa: (process.env.EXA_API_KEY || '').trim(),
        magpie: (process.env.MAGPIE_API_KEY || '').trim(),
        groq: (process.env.GROQ_API_KEY || '').trim(),
        gemini: (process.env.GEMINI_API_KEY || '').trim()
    };

    const probe = async (name, fn) => {
        const t0 = Date.now();
        try {
            const out = await fn();
            return { name, ...out, latencyMs: Date.now() - t0 };
        } catch (err) {
            return { name, ok: false, httpStatus: null, detail: err.message, latencyMs: Date.now() - t0 };
        }
    };

    const report = await Promise.all([
        probe('Exa API (auto)', async () => {
            if (!keys.exa) return { ok: false, httpStatus: null, detail: 'EXA_API_KEY tidak diset' };
            const res = await fetch('https://api.exa.ai/search', {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${keys.exa}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    query: 'laptop asus vivobook 14',
                    type: 'auto',
                    numResults: 1,
                    includeDomains: ['tokopedia.com'],
                    contents: { highlights: true, text: { maxCharacters: 500 } }
                })
            });
            return { ok: res.ok, httpStatus: res.status, detail: res.ok ? 'OK' : `HTTP ${res.status}` };
        }),
        probe('Magpie API (health + account)', async () => {
            const magpie = new MagpieProvider({ apiKey: keys.magpie });
            const res = await magpie.checkHealthAndAccount({ apiKey: keys.magpie, skipStorage: true });
            return {
                ok: res.ok,
                httpStatus: res.httpStatus,
                scrapingHealthy: res.scrapingHealthy,
                detail: res.ok ? `OK (plan/balance tersedia)` : res.error
            };
        }),
        probe('Groq API (models)', async () => {
            if (!keys.groq) return { ok: false, httpStatus: null, detail: 'GROQ_API_KEY tidak diset' };
            const res = await fetch('https://api.groq.com/openai/v1/models', {
                method: 'GET',
                headers: { 'Authorization': `Bearer ${keys.groq}` }
            });
            return { ok: res.ok, httpStatus: res.status, detail: res.ok ? 'OK' : `HTTP ${res.status}` };
        }),
        probe('Gemini API (gemini-3.5-flash-lite)', async () => {
            if (!keys.gemini) return { ok: false, httpStatus: null, detail: 'GEMINI_API_KEY tidak diset' };
            let res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite', {
                method: 'GET',
                headers: { 'x-goog-api-key': keys.gemini }
            });
            if (res.status === 404) {
                res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash', {
                    method: 'GET',
                    headers: { 'x-goog-api-key': keys.gemini }
                });
            }
            return { ok: res.ok, httpStatus: res.status, detail: res.ok ? 'OK' : `HTTP ${res.status}` };
        })
    ]);

    console.log('=== Shopping Intelligence 4-API Diagnostic Report ===');
    console.table(report);
}

if (require.main === module) {
    runDiagnostics().catch(err => {
        console.error('Diagnostic failed:', err.message);
        process.exit(1);
    });
}

module.exports = { runDiagnostics };
