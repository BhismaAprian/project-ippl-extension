#!/usr/bin/env node
/**
 * scripts/benchmark-search-recipes.js
 *
 * Iterative Search Benchmark Lab (V2):
 * Menguji 7 produk lintas kategori Indonesia dan membandingkan resep pencarian
 * (C, E, F, G, H, serta A, B, D) lengkap dengan 4 mekanisme penyelamat harga (price === null).
 *
 * Seluruh API key dibaca ketat dari process.env:
 *   EXA_API_KEY, MAGPIE_API_KEY, GROQ_API_KEY, GEMINI_API_KEY
 *
 * Penggunaan:
 *   EXA_API_KEY=... MAGPIE_API_KEY=... GROQ_API_KEY=... GEMINI_API_KEY=... node scripts/benchmark-search-recipes.js
 *   node scripts/benchmark-search-recipes.js --recipes=C,E,F,G,H --samples=all
 *   node scripts/benchmark-search-recipes.js --recipes=E,F --samples=laptop,ram,kasur --dry-run
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { AIClient } = require('../extension/shared/ai-client.js');
const QueryBuilder = require('../extension/shared/query-builder.js');
const { ExaProvider } = require('../extension/shared/providers/exa-provider.js');
const { MagpieProvider, assertNonGatedEndpoint } = require('../extension/shared/providers/magpie-provider.js');
const { canonicalizeUrl } = require('../extension/shared/provider-registry.js');
const PdpUrlClassifier = require('../extension/shared/pdp-url-classifier.js');
const Gatekeeper = require('../extension/shared/gatekeeper.js');

const ROOT_DIR = path.resolve(__dirname, '..');
const MARKETPLACE_DOMAINS = ['tokopedia.com', 'lazada.co.id', 'blibli.com', 'shopee.co.id'];
const EXCLUDED_JUNK_DOMAINS = ['siplah.blibli.com', 'sv.shopee.co.id', 'brandwiki.lazada.co.id'];
const GEMINI_MODEL_V2 = 'gemini-3.5-flash-lite';
const LLM_THROTTLE_MS = 1200;
const PASSIVE_HTML_TIMEOUT_MS = 2500;
const MAX_SHOPEE_HYDRATE = 3;

const DEFAULT_RECIPES = ['C', 'E', 'F', 'G', 'H'];

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

// ============================================================================
// 1. UTILITAS SNAPSHOT HTML & DATASET 7 KATEGORI PRODUK
// ============================================================================

function unwrapViewSource(filePath) {
    const raw = fs.readFileSync(filePath, 'utf8');
    const urlMatch = raw.match(/saved from url=\(\d+\)(https?:\/\/[^\s>]+)/);
    const origUrl = urlMatch ? urlMatch[1] : null;
    if (!raw.includes('line-content')) {
        return { origUrl, content: raw };
    }

    const lines = [];
    const re = /<td class="line-content">([\s\S]*?)<\/td><\/tr>/g;
    let m;
    while ((m = re.exec(raw)) !== null) {
        const plain = m[1]
            .replace(/<[^>]+>/g, '')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, "'")
            .replace(/&amp;/g, '&');
        lines.push(plain);
    }
    return { origUrl, content: lines.join('\n') };
}

function buildIsolatedDoc(html) {
    const scriptBodies = [...html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/gi)].map(m => ({
        attrs: m[1],
        textContent: m[2]
    }));

    const metaAttrs = [...html.matchAll(/<meta\s+([^>]+)>/gi)].map(m => {
        const attrStr = m[1];
        const prop = (attrStr.match(/property=["']?([^"'\s>]+)/i) || [])[1] || '';
        const name = (attrStr.match(/name=["']?([^"'\s>]+)/i) || [])[1] || '';
        const content = (attrStr.match(/content=["']([^"']*)["']/i) || attrStr.match(/content=([^\s>]+)/i) || [])[1] || '';
        return { prop, name, content };
    });

    return {
        querySelector(sel) {
            const propMatch = sel.match(/^meta\[property="([^"]+)"\]$/);
            if (propMatch) {
                const found = metaAttrs.find(m => m.prop === propMatch[1]);
                return found ? { getAttribute: (k) => (k === 'content' ? found.content : null) } : null;
            }
            const nameMatch = sel.match(/^meta\[name="([^"]+)"\]$/);
            if (nameMatch) {
                const found = metaAttrs.find(m => m.name === nameMatch[1]);
                return found ? { getAttribute: (k) => (k === 'content' ? found.content : null) } : null;
            }
            if (sel === 'script[type="text/mfe-initial-data"]') {
                const found = scriptBodies.find(s => /text\/mfe-initial-data/i.test(s.attrs));
                return found ? { textContent: found.textContent } : null;
            }
            return null;
        },
        querySelectorAll(sel) {
            if (sel === 'script') {
                return scriptBodies.map(s => ({ textContent: s.textContent }));
            }
            if (sel === 'script[type="application/ld+json"]') {
                return scriptBodies.filter(s => /application\/ld\+json/i.test(s.attrs)).map(s => ({ textContent: s.textContent }));
            }
            if (sel === 'script[type="text/mfe-initial-data"]') {
                return scriptBodies.filter(s => /text\/mfe-initial-data/i.test(s.attrs)).map(s => ({ textContent: s.textContent }));
            }
            return [];
        }
    };
}

function loadBenchmarkSamples(sampleFilter = 'all') {
    const snapshotSpecs = [
        {
            id: 'shopee-kasur',
            file: 'contohproduk-shopee.html',
            adapterPath: '../extension/adapters/shopee-adapter.js',
            adapterKey: 'ShopeeAdapter',
            fallbackRefPrice: 950000
        },
        {
            id: 'lazada-oppo',
            file: 'contohproduk-lazada.html',
            adapterPath: '../extension/adapters/lazada-adapter.js',
            adapterKey: 'LazadaAdapter',
            fallbackRefPrice: 2799000
        },
        {
            id: 'blibli-seagate',
            file: 'ContohProduk-BliBli.html',
            adapterPath: '../extension/adapters/blibli-adapter.js',
            adapterKey: 'BlibliAdapter',
            fallbackRefPrice: 2799000
        }
    ];

    const samples = [];
    const prevWindow = global.window;
    const prevDoc = global.document;

    try {
        for (const spec of snapshotSpecs) {
            const abs = path.join(ROOT_DIR, spec.file);
            if (!fs.existsSync(abs)) continue;
            const { origUrl, content } = unwrapViewSource(abs);
            global.window = { location: new URL(origUrl) };
            global.document = buildIsolatedDoc(content);
            const AdapterCls = require(spec.adapterPath)[spec.adapterKey];
            const adapter = new AdapterCls();
            const extracted = adapter.extractProduct() || {};
            if (!extracted.price || extracted.price <= 0) {
                extracted.price = spec.fallbackRefPrice;
            }
            extracted.url = extracted.url || origUrl;
            extracted.sampleId = spec.id;
            extracted.snapshotFile = spec.file;
            samples.push(extracted);
        }
    } finally {
        global.window = prevWindow;
        global.document = prevDoc;
    }

    // 4 Sampel tambahan representatif dari SPEC.md
    const specSamples = [
        {
            sampleId: 'laptop-asus',
            snapshotFile: 'SPEC.md',
            title: 'ASUS Vivobook 14 A1404ZA Intel Core i3-1215U RAM 8GB SSD 512GB Garansi Resmi',
            price: 6499000,
            brand: 'ASUS',
            model: 'A1404ZA',
            category: 'Laptop',
            marketplace: 'tokopedia',
            specifications: { processor: 'Intel Core i3-1215U', ram: '8GB', storage: '512GB SSD' }
        },
        {
            sampleId: 'ram-corsair',
            snapshotFile: 'SPEC.md',
            title: 'Corsair Vengeance SODIMM DDR4 8GB 3200MHz RAM Laptop',
            price: 320000,
            brand: 'Corsair',
            model: 'Vengeance',
            category: 'RAM Laptop SODIMM',
            marketplace: 'shopee',
            specifications: { type: 'DDR4 SODIMM', capacity: '8GB', speed: '3200MHz' }
        },
        {
            sampleId: 'audio-sony',
            snapshotFile: 'SPEC.md',
            title: 'Sony WH-1000XM5 Wireless Noise Cancelling Headphones Garansi Resmi',
            price: 4999000,
            brand: 'Sony',
            model: 'WH-1000XM5',
            category: 'Headphone Wireless',
            marketplace: 'blibli',
            specifications: { connectivity: 'Bluetooth Wireless', feature: 'Active Noise Cancelling' }
        },
        {
            sampleId: 'appliance-philips',
            snapshotFile: 'SPEC.md',
            title: 'Philips Air Fryer HD9252/90 Digital 4.1L Low Watt Garansi Resmi 2 Tahun',
            price: 1199000,
            brand: 'Philips',
            model: 'HD9252/90',
            category: 'Air Fryer',
            marketplace: 'lazada',
            specifications: { capacity: '4.1L', control: 'Digital' }
        }
    ];

    const allSamples = [...samples, ...specSamples];
    if (!sampleFilter || sampleFilter === 'all') {
        return allSamples;
    }

    const tokens = sampleFilter.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    return allSamples.filter(s => {
        const hay = `${s.sampleId} ${s.category || ''} ${s.title || ''}`.toLowerCase();
        return tokens.some(t => hay.includes(t));
    });
}

// ============================================================================
// 2. TRIK PENYELAMAT HARGA (4 LAPIS: REGEX EXTENDED, EXA /CONTENTS, HTML, MAGPIE)
// ============================================================================

/**
 * Trik 1: Parser harga IDR lanjutan (Rp/IDR, JSON-LD, singkatan rb/jt, anti-cicilan).
 */
function extractPriceExtended(text, referencePrice = 0) {
    if (!text || typeof text !== 'string') return null;

    const candidates = [];
    const pushCandidate = (price, index, source) => {
        if (!Number.isFinite(price) || price < 1000 || price > 500000000) return;
        const start = Math.max(0, (index || 0) - 35);
        const end = Math.min(text.length, (index || 0) + 55);
        const ctxAfter = text.slice(index || 0, end).toLowerCase();
        const ctxBefore = text.slice(start, index || 0).toLowerCase();
        const isInstallment = /(?:\/|\bper\s+|\btiap\s+|\bsebulan\b)(?:\s*)(?:bln|bulan|month|minggu)\b/i.test(ctxAfter)
            || /\b(?:cicilan|angsuran|kredit|paylater|x\s*\d+\s*bln)\b/i.test(`${ctxBefore} ${ctxAfter}`);
        candidates.push({ price: Math.round(price), isInstallment, source });
    };

    // A. JSON-LD / Metadata terstruktur
    for (const m of text.matchAll(/"(?:price|lowPrice|highPrice|priceAmount|offered)"\s*:\s*"?(\d{4,9}(?:\.\d{1,2})?)"?/gi)) {
        const p = Math.round(parseFloat(m[1]));
        pushCandidate(p, m.index, 'json-ld');
    }

    // B. Singkatan jt / juta (mis. Rp 2,79jt, IDR 6.5 jt)
    for (const m of text.matchAll(/(?:Rp\.?|IDR)?[\s\u00a0]*(\d{1,3}(?:[.,]\d{1,3})?)\s*(?:jt|juta)\b/gi)) {
        const rawNum = m[1].replace(',', '.');
        const val = parseFloat(rawNum);
        if (!isNaN(val) && val > 0 && val < 500) {
            pushCandidate(Math.round(val * 1000000), m.index, 'unit-jt');
        }
    }

    // C. Singkatan rb / ribu (mis. Rp 950rb, Rp 320 ribu, Rp 1.250rb)
    for (const m of text.matchAll(/(?:Rp\.?|IDR)?[\s\u00a0]*(\d{1,4}(?:\.\d{3})*|\d{2,4}(?:,\d{1,2})?)\s*(?:rb|ribu)\b/gi)) {
        let numStr = m[1];
        let val;
        if (/^\d{1,3}(?:\.\d{3})+$/.test(numStr)) {
            val = parseInt(numStr.replace(/\./g, ''), 10);
        } else {
            val = parseFloat(numStr.replace(',', '.'));
        }
        if (!isNaN(val) && val > 0) {
            pushCandidate(Math.round(val * 1000), m.index, 'unit-rb');
        }
    }

    // D. Format Rupiah/IDR berpemisah ribuan (Rp 2.799.000 / IDR 2,799,000)
    for (const m of text.matchAll(/(?:Rp\.?|IDR)[\s\u00a0]*(\d{1,3}(?:[.,]\d{3})+)/gi)) {
        const digits = m[1].replace(/[^\d]/g, '');
        pushCandidate(parseInt(digits, 10), m.index, 'rupiah-formatted');
    }

    // E. Format Rupiah/IDR angka polos (Rp2799000 / IDR 950000)
    for (const m of text.matchAll(/(?:Rp\.?|IDR)[\s\u00a0]*(\d{4,9})\b/gi)) {
        pushCandidate(parseInt(m[1], 10), m.index, 'rupiah-raw');
    }

    if (candidates.length === 0) return null;

    const nonInstallment = candidates.filter(c => !c.isInstallment);
    const pool = nonInstallment.length > 0 ? nonInstallment : candidates;

    if (referencePrice && referencePrice > 0) {
        const floor = referencePrice >= 100000 ? referencePrice * 0.30 : referencePrice * 0.20;
        const plausible = pool.filter(c => c.price >= floor);
        if (plausible.length > 0) return plausible[0].price;
    }

    return pool[0].price;
}

/**
 * Trik 2: Stage-2 Exa POST https://api.exa.ai/contents untuk URL valid yang masih price === null.
 */
async function rescuePricesViaExaContents(candidates, referencePrice, apiKey, fetchFn) {
    const targets = candidates.filter(c => c.price === null && PdpUrlClassifier.classifyUrl(c.url).isPdp);
    if (targets.length === 0 || !apiKey) return { rescued: 0, attempted: 0 };

    const batch = targets.slice(0, 12);
    const urls = batch.map(c => c.url);

    try {
        const res = await fetchFn('https://api.exa.ai/contents', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                urls,
                text: { maxCharacters: 4500 },
                summary: {
                    query: 'Extract the exact product selling price in Indonesian Rupiah (IDR), shop name, and rating.'
                }
            })
        });

        if (!res || !res.ok) return { rescued: 0, attempted: batch.length };
        const data = await res.json();
        const rows = Array.isArray(data?.results) ? data.results : [];
        const byUrl = new Map(rows.map(r => [canonicalizeUrl(r.url || ''), r]));

        let rescued = 0;
        for (const cand of batch) {
            const match = byUrl.get(canonicalizeUrl(cand.url));
            if (!match) continue;
            const combined = `${match.summary || ''}\n${match.text || ''}`;
            const parsed = extractPriceExtended(combined, referencePrice);
            if (parsed && parsed >= 1000) {
                cand.price = parsed;
                cand.rescuedBy = 'exa-contents';
                rescued++;
            }
        }
        return { rescued, attempted: batch.length };
    } catch (_) {
        return { rescued: 0, attempted: batch.length };
    }
}

/**
 * Trik 3: Passive HTML <head> & JSON-LD Metadata Fetcher (Blibli, Lazada, Tokopedia, timeout <= 2500ms).
 * Kepatuhan ADR-08: hanya HTTP GET standar pasif, tanpa evasion/bypass anti-bot.
 */
async function fetchPassiveMetadataPrice(candidate, referencePrice, fetchFn, isDryRun) {
    const cls = PdpUrlClassifier.classifyUrl(candidate.url);
    if (!cls.isPdp || !['blibli', 'lazada', 'tokopedia'].includes(cls.marketplace)) {
        return null;
    }

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId = (!isDryRun && controller)
        ? setTimeout(() => { try { controller.abort(); } catch (_) { } }, PASSIVE_HTML_TIMEOUT_MS)
        : null;

    try {
        const res = await fetchFn(candidate.url, {
            method: 'GET',
            headers: {
                'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
                'Accept': 'text/html,application/xhtml+xml'
            },
            ...(controller ? { signal: controller.signal } : {})
        });

        if (!res || !res.ok) return null;
        const html = await res.text();
        if (!html || html.length < 50) return null;

        // 1. Cek og:price:amount / product:price:amount
        const metaPriceMatch = html.match(/<meta[^>]+(?:property|name)=["'](?:og:price:amount|product:price:amount)["'][^>]+content=["']([^"']+)["']/i)
            || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:price:amount|product:price:amount)["']/i);
        if (metaPriceMatch?.[1]) {
            const mp = extractPriceExtended(`Rp ${metaPriceMatch[1]}`, referencePrice);
            if (mp) return mp;
        }

        // 2. Cek al:ios:url (Lazada menyematkan double-encoded price=...)
        const iosMatch = html.match(/<meta[^>]+property=["']al:ios:url["'][^>]+content=["']([^"']+)["']/i);
        if (iosMatch?.[1]) {
            let decoded = iosMatch[1];
            try { decoded = decodeURIComponent(decodeURIComponent(decoded)); } catch (_) { }
            const pMatch = decoded.match(/[?&]price=(\d{4,9})/i);
            if (pMatch?.[1]) {
                const lp = parseInt(pMatch[1], 10);
                if (lp >= 1000) return lp;
            }
        }

        // 3. Cek script application/ld+json
        for (const ld of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
            const p = extractPriceExtended(ld[1], referencePrice);
            if (p) return p;
        }

        // 4. Cek offered price di state Blibli atau teks head
        const headSlice = html.slice(0, 60000);
        return extractPriceExtended(headSlice, referencePrice);
    } catch (_) {
        return null;
    } finally {
        if (timeoutId) clearTimeout(timeoutId);
    }
}

async function rescuePricesViaPassiveHtml(candidates, referencePrice, fetchFn, isDryRun) {
    const targets = candidates
        .filter(c => c.price === null && ['blibli', 'lazada', 'tokopedia'].includes(PdpUrlClassifier.classifyUrl(c.url).marketplace))
        .slice(0, 8);

    if (targets.length === 0) return { rescued: 0, attempted: 0 };

    const settled = await Promise.allSettled(
        targets.map(async (cand) => {
            const found = await fetchPassiveMetadataPrice(cand, referencePrice, fetchFn, isDryRun);
            if (found && found >= 1000) {
                cand.price = found;
                cand.rescuedBy = 'passive-html-meta';
                return true;
            }
            return false;
        })
    );

    const rescued = settled.filter(s => s.status === 'fulfilled' && s.value === true).length;
    return { rescued, attempted: targets.length };
}

// ============================================================================
// 3. DIAGNOSIS DROP-OFF & DEDUPLIKASI MERGE
// ============================================================================

function diagnoseCandidate(candidate, aiData, rawProduct) {
    const url = candidate?.url || '';
    const title = candidate?.title || '';
    const price = (typeof candidate?.price === 'number' && !isNaN(candidate.price) && candidate.price >= 100)
        ? candidate.price
        : null;

    const urlCheck = PdpUrlClassifier.classifyUrl(url);
    if (!urlCheck.isPdp) {
        return {
            passedPdp: false,
            passedGatekeeper: false,
            hasValidPrice: price !== null,
            marketplace: urlCheck.marketplace,
            dropStage: 'PdpUrlClassifier',
            dropReason: urlCheck.reason
        };
    }

    const gkPass = Gatekeeper.isCategoryMatch(title, aiData, rawProduct, price);
    if (gkPass) {
        return {
            passedPdp: true,
            passedGatekeeper: true,
            hasValidPrice: price !== null,
            marketplace: urlCheck.marketplace,
            dropStage: price === null ? 'PriceExtractionMissing' : 'PASSED',
            dropReason: price === null ? 'Harga IDR belum terbaca (price=null)' : 'LOLOS'
        };
    }

    const origTitle = (rawProduct?.title || '').toLowerCase();
    const candLower = title.toLowerCase();
    const origPrice = rawProduct?.price || 0;
    const isMattress = origTitle.includes('springbed') || origTitle.includes('spring bed') || origTitle.includes('kasur') || origTitle.includes('matras');
    const category = (aiData?.category || '').trim().toLowerCase();
    const isKasurCategory = category === 'kasur' || category.includes('kasur') || isMattress;
    const stripped = Gatekeeper.stripPromoPrefix(title);
    const headTokens = stripped.toLowerCase().replace(/[^\w\s]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 3);

    let layerReason = 'Gatekeeper Layer 1.5/2 (Banned term atau tidak memenuhi core_keywords)';
    if (isKasurCategory && /\b(sprei|seprei|seprai|bantal|guling|bed\s*cover|bedcover)\b/i.test(candLower)
        && !/\b(bonus|gratis|free|\+|plus|include|termasuk|dapat|hadiah)\b/i.test(candLower)) {
        layerReason = 'Gatekeeper Layer 0A (Strict Kasur Accessory Guard)';
    } else if (headTokens.some(t => Gatekeeper.ACCESSORY_HEAD_NOUNS.has(t))) {
        layerReason = `Gatekeeper Layer 0 (Head-Noun Lock: "${headTokens.join(' ')}")`;
    } else if (/\b(untuk|buat|khusus|pelindung|pengganti|sarung|cover|aksesoris)\s+(kasur|springbed|spring\s+bed|laptop|macbook|hp|smartphone|ram)\b/i.test(candLower)) {
        layerReason = 'Gatekeeper Layer 1 (Prepositional Guard)';
    } else if (price !== null && origPrice > 0) {
        const minRatio = origPrice >= 100000 ? 0.30 : 0.20;
        if (price < origPrice * minRatio) {
            layerReason = `Gatekeeper Layer 3 (Price Floor < ${Math.round(minRatio * 100)}%: Rp ${price})`;
        }
    }

    return {
        passedPdp: true,
        passedGatekeeper: false,
        hasValidPrice: price !== null,
        marketplace: urlCheck.marketplace,
        dropStage: 'Gatekeeper',
        dropReason: layerReason
    };
}

/**
 * Menggabungkan kandidat berdasarkan URL kanonikal; harga valid, shopName, dan rating saling melengkapi
 * agar temuan Magpie/HTML Rescue menimpa price === null dari Exa.
 */
function upsertCandidate(map, cand, origTitle = '') {
    if (!cand || !cand.url) return;
    const canon = canonicalizeUrl(cand.url);
    if (!canon) return;
    const similarity = Gatekeeper.computeTokenSimilarity(origTitle, cand.title || '');
    const normalizedPrice = (typeof cand.price === 'number' && !isNaN(cand.price) && cand.price >= 100) ? Math.round(cand.price) : null;

    const incoming = {
        ...cand,
        canonicalUrl: canon,
        price: normalizedPrice,
        similarity
    };

    const existing = map.get(canon);
    if (!existing) {
        map.set(canon, incoming);
        return;
    }

    const mergedPrice = (existing.price && existing.price >= 100)
        ? existing.price
        : incoming.price;

    const mergedTitle = (incoming.similarity > existing.similarity && incoming.title)
        ? incoming.title
        : (existing.title || incoming.title);

    map.set(canon, {
        ...existing,
        ...incoming,
        title: mergedTitle,
        price: mergedPrice,
        shopName: existing.shopName || incoming.shopName || null,
        rating: existing.rating || incoming.rating || null,
        similarity: Math.max(existing.similarity, incoming.similarity),
        rescuedBy: incoming.rescuedBy || existing.rescuedBy || null,
        provider: mergedPrice && !existing.price && incoming.price
            ? `${existing.provider}+${incoming.provider}`
            : existing.provider
    });
}

// ============================================================================
// 4. FEW-SHOT LLM NORMALIZATION DENGAN CACHE & THROTTLE 1200 MS
// ============================================================================

function buildFewShotUnderstandPrompt(product) {
    const specsSummary = product?.specifications
        ? JSON.stringify(product.specifications).substring(0, 400)
        : (product?.systemWarranty ? JSON.stringify(product.systemWarranty).substring(0, 200) : 'None');

    return `You are a precision Indonesian e-commerce product entity normalizer.
Follow "No evidence = no claim": extract ONLY verified facts present in the input.

Few-Shot Normalization Examples:
Example 1:
Input Title: "[PROMO COD] Novilla kasur IceMint dingin anti pinggiran ambles pereda nyeri punggung spons 90x200cm 24/30cm + Free Bantal"
Output:
{
  "clean_query": "Novilla IceMint Kasur 90x200",
  "brand": "Novilla",
  "model": "IceMint",
  "category": "Kasur Busa",
  "core_keywords": ["novilla", "icemint", "kasur"],
  "banned_terms": ["angin", "tiup", "pompa", "sprei", "cover"],
  "core_specs": ["90x200cm"]
}

Example 2:
Input Title: "OPPO A6c (4/64GB) (4/128GB) - Garansi Resmi OPPO Indonesia"
Output:
{
  "clean_query": "OPPO A6c 4GB 128GB",
  "brand": "OPPO",
  "model": "A6c",
  "category": "Smartphone",
  "core_keywords": ["oppo", "a6c"],
  "banned_terms": ["case", "casing", "tempered glass", "charger", "kabel"],
  "core_specs": ["4GB", "128GB"]
}

Example 3:
Input Title: "Seagate Harddisk Eksternal One Touch 2.5-Inch 4TB Space Gray Free Pouch"
Output:
{
  "clean_query": "Seagate One Touch 4TB",
  "brand": "Seagate",
  "model": "One Touch",
  "category": "Harddisk Eksternal",
  "core_keywords": ["seagate", "one touch", "4tb"],
  "banned_terms": ["pouch", "case", "kabel", "enclosure", "caddy"],
  "core_specs": ["4TB", "2.5-Inch"]
}

Now normalize the target product strictly into "Brand + Model + Spek Inti" (4 to 5 words MAXIMUM for clean_query).
CRITICAL: "core_keywords" MUST focus on exact brand and model tokens (not overly rigid Indonesian category words like "smartphone" or "harddisk" alone that sellers spell differently).
Remove ALL marketing filler, warranty slogans, and freebie/bonus clauses. NEVER use minus operators or quotes.

Target Input:
- Title: "${product?.title || ''}"
- Marketplace: "${product?.marketplace || product?.source || 'unknown'}"
- Specifications / Warranty: ${specsSummary}
- Description (excerpt): "${(product?.description || '').substring(0, 600)}"

Return ONLY valid JSON:
{
  "clean_query": "",
  "brand": null,
  "model": null,
  "category": "",
  "core_keywords": [],
  "banned_terms": [],
  "core_specs": []
}`;
}

function sanitizeNormalizedQuery(rawResult, maxWords = 5) {
    if (!rawResult || typeof rawResult !== 'object') return rawResult;
    let query = String(rawResult.clean_query || rawResult.search_query || '').trim();
    query = query
        .replace(/\s+(?:\+|bonus|gratis|free|hadiah)\b.*$/i, '')
        .replace(/(?:^|\s)-\w+/g, ' ')
        .replace(/["'“”]/g, ' ')
        .replace(/\b(?:promo|cod|free|gratis|murah|diskon|terlaris|asli|ori|original|bonus|hadiah|garansi|resmi)\b/gi, ' ')
        .replace(/[^\w\s-]/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    const words = query.split(' ').filter(Boolean);
    if (words.length > maxWords) query = words.slice(0, maxWords).join(' ');
    rawResult.clean_query = query;
    rawResult.search_query = query;
    if (!Array.isArray(rawResult.core_keywords)) rawResult.core_keywords = [];
    if (!Array.isArray(rawResult.banned_terms)) rawResult.banned_terms = [];
    if (!Array.isArray(rawResult.core_specs)) rawResult.core_specs = [];
    return rawResult;
}

class LlmSessionRunner {
    constructor({ keys, fetchFn, isDryRun }) {
        this.keys = keys;
        this.isDryRun = isDryRun;
        this.aiClient = new AIClient({ fetchFn, geminiModel: GEMINI_MODEL_V2 });
        this.cache = new Map();
        this.lastLlmAt = 0;
    }

    async _throttleIfNeeded() {
        if (this.isDryRun) return;
        const elapsed = Date.now() - this.lastLlmAt;
        if (this.lastLlmAt > 0 && elapsed < LLM_THROTTLE_MS) {
            await sleep(LLM_THROTTLE_MS - elapsed);
        }
        this.lastLlmAt = Date.now();
    }

    async normalize(product, mode = 'fewshot') {
        const cacheKey = `${product.sampleId}:${mode}`;
        if (this.cache.has(cacheKey)) {
            return { aiData: this.cache.get(cacheKey), cacheHit: true };
        }

        await this._throttleIfNeeded();

        let aiData;
        if (mode === 'baseline') {
            aiData = await this.aiClient.understandProduct(product, {
                groqKey: this.keys.groq,
                geminiKey: this.keys.gemini
            });
        } else {
            const prompt = buildFewShotUnderstandPrompt(product);
            const raw = await this.aiClient.requestWithFailover(prompt, {
                primary: 'groq',
                groqKey: this.keys.groq,
                geminiKey: this.keys.gemini
            });
            aiData = sanitizeNormalizedQuery(raw, 5);
        }

        this.cache.set(cacheKey, aiData);
        return { aiData, cacheHit: false };
    }
}

// ============================================================================
// 5. EXA & MAGPIE BUILDING BLOCKS (CONCURRENT INSTRUMENTATION)
// ============================================================================

function createInstrumentedFetch(baseFetch, telemetryBucket) {
    return async function instrumentedFetch(url, init = {}) {
        const urlStr = String(url);
        if (urlStr.includes('api.magpieiq.com')) {
            assertNonGatedEndpoint(urlStr);
            telemetryBucket.magpieCalls++;
            if (urlStr.includes('/product-search') || urlStr.includes('/submit')) {
                telemetryBucket.magpieCredits += 1;
            }
        } else if (urlStr.includes('api.exa.ai')) {
            telemetryBucket.exaCalls++;
        } else if (urlStr.includes('api.groq.com') || urlStr.includes('generativelanguage.googleapis.com')) {
            telemetryBucket.llmCalls++;
        }

        const res = await baseFetch(url, init);
        if (urlStr.includes('api.exa.ai') && typeof res?.clone === 'function') {
            try {
                const cloned = res.clone();
                const json = await cloned.json();
                if (typeof json?.costDollars?.total === 'number') {
                    telemetryBucket.exaCostUsd += json.costDollars.total;
                }
            } catch (_) { }
        }
        return res;
    };
}

function buildDeepOutputSchema() {
    // 7 properti total (<= 10), 1 tingkat nested object (<= 2)
    return {
        type: 'object',
        required: ['products'],
        properties: {
            products: {
                type: 'array',
                maxItems: 8,
                items: {
                    type: 'object',
                    required: ['title', 'url', 'marketplace'],
                    properties: {
                        title: { type: 'string' },
                        url: { type: 'string' },
                        priceIdr: { type: 'number' },
                        shopName: { type: 'string' },
                        rating: { type: 'number' },
                        marketplace: { type: 'string' }
                    }
                }
            }
        }
    };
}

async function runExaAutoWide(queryUsed, aiData, product, keys, fetchFn, { numResults = 5, useDomainObjective = true }) {
    const settled = await Promise.allSettled(
        MARKETPLACE_DOMAINS.map(async (domain) => {
            const specsHint = Array.isArray(aiData?.core_specs) && aiData.core_specs.length > 0
                ? ` (${aiData.core_specs.slice(0, 2).join(', ')})`
                : '';
            const objective = useDomainObjective
                ? `Locate direct Indonesian marketplace product detail pages (PDP) on ${domain} for "${queryUsed}"${specsHint} displaying an explicit Rupiah (Rp) selling price, shop name, and rating. Exclude search, /catalog/, /find/, /tag/, SIPLah, and accessory listings.`
                : `Find Indonesian e-commerce product detail pages (PDP) for "${queryUsed}"${specsHint} that include explicit Rupiah (Rp) price.`;

            const res = await fetchFn('https://api.exa.ai/search', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${keys.exa}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    query: queryUsed,
                    type: 'auto',
                    numResults,
                    includeDomains: [domain],
                    excludeDomains: EXCLUDED_JUNK_DOMAINS,
                    objective,
                    contents: {
                        highlights: true,
                        text: { maxCharacters: 1500 }
                    }
                })
            });
            if (!res.ok) {
                throw new Error(`Exa auto (${domain}) HTTP ${res.status}`);
            }
            const json = await res.json();
            return Array.isArray(json.results) ? json.results : [];
        })
    );

    const out = [];
    for (const s of settled) {
        if (s.status !== 'fulfilled') continue;
        for (const item of s.value) {
            if (!item?.url) continue;
            const combined = `${item.text || ''} ${Array.isArray(item.highlights) ? item.highlights.join(' ') : ''}`.trim();
            const price = (typeof item.price === 'number' && item.price >= 100)
                ? item.price
                : extractPriceExtended(combined, product.price || 0);
            out.push({
                title: item.title || '',
                url: item.url,
                price,
                provider: 'exa-auto'
            });
        }
    }
    return out;
}

async function runExaDeepLiteDomains(queryUsed, aiData, product, includeDomains, keys, fetchFn) {
    const qObj = QueryBuilder.buildQueries({
        brand: aiData.brand,
        model: aiData.model,
        category: aiData.category,
        keySpecs: aiData.core_specs,
        title: queryUsed
    });
    const additionalQueries = [qObj.tier1, qObj.tier2, ...(qObj.semanticVariants || [])]
        .filter(Boolean)
        .filter((v, i, a) => v.toLowerCase() !== queryUsed.toLowerCase() && a.indexOf(v) === i)
        .slice(0, 3);

    const excludeDomains = EXCLUDED_JUNK_DOMAINS.filter(ex => includeDomains.some(inc => ex.endsWith(inc)));

    const res = await fetchFn('https://api.exa.ai/search', {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${keys.exa}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            query: `${queryUsed} harga rupiah beli`,
            type: 'deep-lite',
            numResults: 8,
            includeDomains,
            ...(excludeDomains.length > 0 ? { excludeDomains } : {}),
            ...(additionalQueries.length > 0 ? { additionalQueries } : {}),
            systemPrompt: 'Extract Indonesian marketplace product detail pages (PDP) matching the target brand, model, and core specs. Return exact integer priceIdr, shopName, rating, and marketplace only when explicitly grounded in retrieved sources.',
            contents: {
                highlights: true,
                text: { maxCharacters: 1500 }
            },
            outputSchema: buildDeepOutputSchema()
        })
    });
    if (!res.ok) {
        throw new Error(`Exa deep-lite (${includeDomains.join(',')}) HTTP ${res.status}`);
    }
    const json = await res.json();
    const structured = Array.isArray(json?.output?.content?.products) ? json.output.content.products : [];
    const resultsByUrl = new Map((Array.isArray(json?.results) ? json.results : []).map(r => [r.url, r]));
    const groundingCount = Array.isArray(json?.output?.grounding) ? json.output.grounding.length : 0;

    return structured
        .filter(p => p?.url)
        .map(p => {
            const linked = resultsByUrl.get(p.url);
            const fallbackPrice = linked ? extractPriceExtended(linked.text || '', product.price || 0) : null;
            const price = (typeof p.priceIdr === 'number' && p.priceIdr >= 100) ? Math.round(p.priceIdr) : fallbackPrice;
            return {
                title: p.title || linked?.title || '',
                url: p.url,
                price,
                shopName: p.shopName || null,
                rating: p.rating || null,
                groundingCount,
                provider: 'exa-deep-lite'
            };
        });
}

async function runMagpieNonGatedRescue(queryUsed, candidateMap, aiData, product, keys, fetchFn, isDryRun, { runMarketSearch = true }) {
    const magpie = new MagpieProvider({
        apiKey: keys.magpie,
        fetchFn,
        maxPollMs: 8000,
        pollIntervalMs: isDryRun ? 10 : 1500
    });

    let magpieSearchAddedOrUpdated = 0;
    if (runMarketSearch && keys.magpie) {
        const searchSettled = await Promise.allSettled([
            magpie.searchLazada(queryUsed, keys.magpie, { fetchFn, skipStorage: true }),
            magpie.searchTokopedia(queryUsed, keys.magpie, { fetchFn, skipStorage: true })
        ]);
        for (const ms of searchSettled) {
            if (ms.status !== 'fulfilled' || !Array.isArray(ms.value)) continue;
            for (const mItem of ms.value) {
                if (!mItem?.url) continue;
                const numericPrice = typeof mItem.price === 'number'
                    ? mItem.price
                    : extractPriceExtended(String(mItem.price || ''), product.price || 0);
                const before = candidateMap.get(canonicalizeUrl(mItem.url));
                upsertCandidate(candidateMap, {
                    title: mItem.title || '',
                    url: mItem.url,
                    price: numericPrice,
                    shopName: mItem.shopName || null,
                    rating: mItem.rating || null,
                    rescuedBy: before && before.price === null && numericPrice ? 'magpie-search-merge' : null,
                    provider: 'magpie-search'
                }, product.title);
                if (!before || (before.price === null && numericPrice)) {
                    magpieSearchAddedOrUpdated++;
                }
            }
        }
    }

    // Hidrasi selektif Shopee get_pc untuk kandidat yang lolos PDP + Gatekeeper namun masih price === null
    let shopeeHydrated = 0;
    if (keys.magpie) {
        const shopeeTargets = Array.from(candidateMap.values())
            .filter(c => c.price === null
                && PdpUrlClassifier.isProductUrl(c.url, 'shopee')
                && Gatekeeper.isCategoryMatch(c.title, aiData, product, null))
            .slice(0, MAX_SHOPEE_HYDRATE);

        const hydratedSettled = await Promise.allSettled(
            shopeeTargets.map(async (cand) => {
                const detail = await magpie.hydrateShopeePdp(cand.url, { apiKey: keys.magpie, fetchFn, skipStorage: true });
                if (detail && detail.price && detail.price >= 100) {
                    cand.price = detail.price;
                    cand.shopName = detail.shopName || cand.shopName;
                    cand.rating = detail.rating || cand.rating;
                    cand.rescuedBy = 'magpie-shopee-get-pc';
                    return true;
                }
                return false;
            })
        );
        shopeeHydrated = hydratedSettled.filter(s => s.status === 'fulfilled' && s.value === true).length;
    }

    return { magpieSearchAddedOrUpdated, shopeeHydrated };
}

// ============================================================================
// 6. MOCK FETCH DETERMINISTIK UNTUK --dry-run V2 (7 PRODUK, RESEP C & E-H)
// ============================================================================

function createDryRunFetchV2() {
    const sampleSlug = (promptText) => {
        const target = promptText.split(/Target Input:|Input Product:/).pop() || promptText;
        if (target.includes('Novilla')) return { key: 'kasur', q: 'Novilla IceMint Kasur 90x200', brand: 'Novilla', model: 'IceMint', cat: 'Kasur Busa', kw: ['novilla', 'icemint', 'kasur'], banned: ['angin', 'tiup', 'sprei'], specs: ['90x200cm'], price: 940000 };
        if (target.includes('OPPO A6c')) return { key: 'oppo', q: 'OPPO A6c 4GB 128GB', brand: 'OPPO', model: 'A6c', cat: 'Smartphone', kw: ['oppo', 'a6c'], banned: ['case', 'casing', 'charger'], specs: ['4GB', '128GB'], price: 2749000 };
        if (target.includes('Seagate')) return { key: 'seagate', q: 'Seagate One Touch 4TB', brand: 'Seagate', model: 'One Touch', cat: 'Harddisk Eksternal', kw: ['seagate', 'one touch', '4tb'], banned: ['pouch', 'case', 'enclosure'], specs: ['4TB'], price: 2690000 };
        if (target.includes('Vivobook')) return { key: 'laptop', q: 'ASUS Vivobook 14 A1404ZA', brand: 'ASUS', model: 'A1404ZA', cat: 'Laptop', kw: ['asus', 'vivobook', 'a1404za'], banned: ['tas', 'sleeve', 'charger'], specs: ['i3-1215U', '8GB'], price: 6399000 };
        if (target.includes('Corsair')) return { key: 'ram', q: 'Corsair Vengeance SODIMM DDR4 8GB', brand: 'Corsair', model: 'Vengeance', cat: 'RAM Laptop SODIMM', kw: ['corsair', 'vengeance', '8gb'], banned: ['caddy', 'enclosure', 'longdimm'], specs: ['DDR4', '3200MHz'], price: 315000 };
        if (target.includes('WH-1000XM5')) return { key: 'audio', q: 'Sony WH-1000XM5 Wireless Headphones', brand: 'Sony', model: 'WH-1000XM5', cat: 'Headphone Wireless', kw: ['sony', 'wh-1000xm5'], banned: ['earpads', 'case', 'kabel'], specs: ['ANC', 'Wireless'], price: 4799000 };
        return { key: 'philips', q: 'Philips Air Fryer HD9252 90', brand: 'Philips', model: 'HD9252/90', cat: 'Air Fryer', kw: ['philips', 'hd9252'], banned: ['kertas', 'silikon', 'rak'], specs: ['4.1L', 'Digital'], price: 1149000 };
    };

    const metaFromQuery = (qLow) => {
        if (qLow.includes('novilla')) return { baseTitle: 'Novilla Kasur Busa IceMint 90x200cm', price: 940000, slug: 'novilla-kasur-icemint-90x200' };
        if (qLow.includes('oppo')) return { baseTitle: 'OPPO A6c 4GB 128GB Garansi Resmi', price: 2749000, slug: 'oppo-a6c-4gb-128gb' };
        if (qLow.includes('seagate')) return { baseTitle: 'Seagate One Touch 4TB Harddisk Eksternal', price: 2690000, slug: 'seagate-one-touch-4tb' };
        if (qLow.includes('asus') || qLow.includes('vivobook')) return { baseTitle: 'ASUS Vivobook 14 A1404ZA i3 8GB 512GB', price: 6399000, slug: 'asus-vivobook-14-a1404za' };
        if (qLow.includes('corsair')) return { baseTitle: 'Corsair Vengeance SODIMM DDR4 8GB 3200MHz', price: 315000, slug: 'corsair-vengeance-sodimm-8gb' };
        if (qLow.includes('sony')) return { baseTitle: 'Sony WH-1000XM5 Wireless Noise Cancelling', price: 4799000, slug: 'sony-wh-1000xm5' };
        return { baseTitle: 'Philips Air Fryer HD9252/90 Digital 4.1L', price: 1149000, slug: 'philips-air-fryer-hd9252' };
    };

    return async function dryRunFetch(url, init = {}) {
        const urlStr = String(url);
        const body = init?.body ? JSON.parse(init.body) : {};

        if (urlStr.includes('api.groq.com')) {
            const info = sampleSlug(body?.messages?.[0]?.content || '');
            return new Response(JSON.stringify({
                choices: [{
                    message: {
                        content: JSON.stringify({
                            clean_query: info.q,
                            brand: info.brand,
                            model: info.model,
                            category: info.cat,
                            core_keywords: info.kw,
                            banned_terms: info.banned,
                            core_specs: info.specs
                        })
                    }
                }]
            }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }

        if (urlStr.includes('api.exa.ai/search')) {
            const meta = metaFromQuery(String(body.query || '').toLowerCase());
            if (body.type === 'deep-lite') {
                const inc = Array.isArray(body.includeDomains) ? body.includeDomains : MARKETPLACE_DOMAINS;
                const products = [];
                if (inc.includes('tokopedia.com')) {
                    products.push({ title: `${meta.baseTitle} Official`, url: `https://www.tokopedia.com/official/${meta.slug}`, priceIdr: meta.price, shopName: 'Official Store', rating: 4.9, marketplace: 'tokopedia' });
                }
                if (inc.includes('blibli.com')) {
                    products.push({ title: `${meta.baseTitle} Garansi Resmi`, url: `https://www.blibli.com/p/${meta.slug}/ps--OFF-10001`, priceIdr: meta.price + 50000, shopName: 'Blibli Mall', rating: 5.0, marketplace: 'blibli' });
                }
                if (inc.includes('lazada.co.id')) {
                    products.push({ title: `${meta.baseTitle} Flagship`, url: `https://www.lazada.co.id/products/${meta.slug}-i8821244-s11223.html`, priceIdr: meta.price + 20000, shopName: 'LazMall', rating: 4.8, marketplace: 'lazada' });
                }
                if (inc.includes('shopee.co.id')) {
                    products.push({ title: `${meta.baseTitle} Mall`, url: `https://shopee.co.id/${meta.slug}-i.1165288551.24918260613`, priceIdr: meta.price + 10000, shopName: 'Shopee Mall', rating: 4.9, marketplace: 'shopee' });
                }
                return new Response(JSON.stringify({
                    requestId: 'dry-deep',
                    costDollars: { total: 0.012 },
                    results: products.map(p => ({ title: p.title, url: p.url, text: `${p.title} Rp ${p.priceIdr}` })),
                    output: { content: { products }, grounding: [{ field: 'products[0].priceIdr', citations: [{ url: products[0]?.url }], confidence: 'high' }] }
                }), { status: 200, headers: { 'Content-Type': 'application/json' } });
            }

            const dom = body.includeDomains?.[0] || 'tokopedia.com';
            const byDom = {
                'tokopedia.com': [
                    { title: `${meta.baseTitle} Termurah`, url: `https://www.tokopedia.com/tokojaya/${meta.slug}`, text: `Beli ${meta.baseTitle} hanya di Tokopedia.`, highlights: ['Garansi Resmi'] },
                    { title: `Cari ${meta.baseTitle}`, url: `https://www.tokopedia.com/find/${meta.slug}`, text: 'Pencarian' }
                ],
                'lazada.co.id': [
                    { title: `${meta.baseTitle} Original`, url: `https://www.lazada.co.id/products/${meta.slug}-i991122-s3344.html`, text: `Produk ${meta.baseTitle}`, highlights: ['LazMall'] },
                    { title: `Tag ${meta.baseTitle}`, url: `https://www.lazada.co.id/tag/${meta.slug}/`, text: 'Tag' }
                ],
                'blibli.com': [
                    { title: `${meta.baseTitle} Resmi`, url: `https://www.blibli.com/p/${meta.slug}/ps--RES-20001`, text: `Harga Rp ${(meta.price + 30000).toLocaleString('id-ID')}`, highlights: ['Blibli'] },
                    { title: `${meta.baseTitle} Tanpa Harga`, url: `https://www.blibli.com/p/${meta.slug}-promo/ps--RES-20002`, text: `Promo ${meta.baseTitle} Blibli`, highlights: ['Resmi'] }
                ],
                'shopee.co.id': [
                    { title: `${meta.baseTitle} Shopee Mall`, url: `https://shopee.co.id/${meta.slug}-i.1165288551.24918260613`, text: `${meta.baseTitle} gratis ongkir`, highlights: ['Mall'] }
                ]
            };
            return new Response(JSON.stringify({
                requestId: `dry-auto-${dom}`,
                costDollars: { total: 0.007 },
                results: byDom[dom] || []
            }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }

        if (urlStr.includes('api.exa.ai/contents')) {
            const urls = Array.isArray(body.urls) ? body.urls : [];
            const results = urls.map(u => {
                const m = metaFromQuery(u.toLowerCase());
                return {
                    url: u,
                    summary: `Harga jual produk ini adalah Rp ${(m.price / 1000000).toFixed(2).replace('.', ',')}jt (IDR ${m.price.toLocaleString('id-ID')}).`,
                    text: `${m.baseTitle} IDR ${m.price.toLocaleString('id-ID')}`
                };
            });
            return new Response(JSON.stringify({
                costDollars: { total: 0.004 },
                results
            }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }

        if (urlStr.includes('v1/lazada/product-search')) {
            const qParam = decodeURIComponent(body?.requests?.[0]?.url || '').toLowerCase();
            const m = metaFromQuery(qParam);
            return new Response(JSON.stringify({
                status: 'completed',
                upstream: { mods: { listItems: [{ name: `${m.baseTitle} LazMall`, productUrl: `https://www.lazada.co.id/products/${m.slug}-i991122-s3344.html`, price: String(m.price - 15000), ratingScore: '4.9', sellerName: 'LazMall Official' }] } }
            }), { status: 200 });
        }

        if (urlStr.includes('v1/tokopedia/search/bulk/submit')) {
            const qParam = encodeURIComponent(body?.requests?.[0]?.url || '');
            return new Response(JSON.stringify({ job_id: `dry-tokped:${qParam}`, status: 'QUEUED' }), { status: 200 });
        }
        if (urlStr.includes('v1/tokopedia/search/bulk/retrieve')) {
            const dec = decodeURIComponent(urlStr).toLowerCase();
            const m = metaFromQuery(dec);
            return new Response(JSON.stringify({
                status: 'COMPLETED',
                items: [{ name: `${m.baseTitle} Tokopedia`, url: `https://www.tokopedia.com/tokojaya/${m.slug}`, price: { number: m.price - 25000 }, ratingAverage: 4.9, shop: { name: 'Toko Jaya' } }]
            }), { status: 200 });
        }

        if (urlStr.includes('v1/shopee/get_pc/submit')) {
            const m = metaFromQuery(String(body.url || '').toLowerCase());
            return new Response(JSON.stringify({
                status: 'COMPLETED',
                data: { item: { name: m.baseTitle, price: m.price * 100000, item_rating: { rating_star: 4.9 }, shop_detailed: { name: 'Shopee Mall' } } }
            }), { status: 200 });
        }

        // Passive HTML <head> fetch mock
        if ((init?.method || 'GET').toUpperCase() === 'GET' && !urlStr.includes('api.')) {
            const m = metaFromQuery(urlStr.toLowerCase());
            const html = `<html><head><meta property="og:price:amount" content="${m.price + 12000}"><script type="application/ld+json">{"@type":"Product","offers":{"price":"${m.price + 12000}"}}</script></head></html>`;
            return new Response(html, { status: 200, headers: { 'Content-Type': 'text/html' } });
        }

        return new Response(JSON.stringify({ error: 'Unhandled dry-run URL' }), { status: 404 });
    };
}

// ============================================================================
// 7. EKSEKUTOR RESEP (C, E, F, G, H + A, B, D)
// ============================================================================

async function runRecipeForSample(recipeCode, product, llmRunner, keys, baseFetch, isDryRun) {
    const startMs = Date.now();
    const telemetry = {
        exaCalls: 0,
        exaCostUsd: 0,
        magpieCalls: 0,
        magpieCredits: 0,
        llmCalls: 0,
        priceNullInitial: 0,
        priceRescued: 0,
        rescueBreakdown: { exaContents: 0, passiveHtml: 0, magpieSearch: 0, magpieShopee: 0 }
    };

    const fetchFn = createInstrumentedFetch(baseFetch, telemetry);
    const prevLlmFetch = llmRunner.aiClient.fetchFn;
    llmRunner.aiClient.fetchFn = fetchFn;

    const normMode = recipeCode === 'A' ? 'baseline' : 'fewshot';
    const { aiData } = await llmRunner.normalize(product, normMode);
    llmRunner.aiClient.fetchFn = prevLlmFetch;

    const queryUsed = aiData.clean_query || QueryBuilder.buildQueries(product).tier1;
    const candidateMap = new Map();
    const ingestList = (list) => {
        for (const item of list) upsertCandidate(candidateMap, item, product.title);
    };

    if (recipeCode === 'A' || recipeCode === 'B') {
        const items = await runExaAutoWide(queryUsed, aiData, product, keys, fetchFn, {
            numResults: 5,
            useDomainObjective: recipeCode !== 'A'
        });
        ingestList(items);
    } else if (recipeCode === 'C') {
        const items = await runExaDeepLiteDomains(queryUsed, aiData, product, MARKETPLACE_DOMAINS, keys, fetchFn);
        ingestList(items);
    } else if (recipeCode === 'D') {
        const [exaItems] = await Promise.all([
            runExaAutoWide(queryUsed, aiData, product, keys, fetchFn, { numResults: 5, useDomainObjective: true })
        ]);
        ingestList(exaItems);
        const mRes = await runMagpieNonGatedRescue(queryUsed, candidateMap, aiData, product, keys, fetchFn, isDryRun, { runMarketSearch: true });
        telemetry.rescueBreakdown.magpieSearch += mRes.magpieSearchAddedOrUpdated;
        telemetry.rescueBreakdown.magpieShopee += mRes.shopeeHydrated;
    } else if (recipeCode === 'E') {
        const [group1, group2] = await Promise.allSettled([
            runExaDeepLiteDomains(queryUsed, aiData, product, ['tokopedia.com', 'blibli.com'], keys, fetchFn),
            runExaDeepLiteDomains(queryUsed, aiData, product, ['lazada.co.id', 'shopee.co.id'], keys, fetchFn)
        ]);
        if (group1.status === 'fulfilled') ingestList(group1.value);
        if (group2.status === 'fulfilled') ingestList(group2.value);
        if (group1.status === 'rejected' && group2.status === 'rejected') {
            throw group1.reason;
        }
    } else if (recipeCode === 'F') {
        const items = await runExaAutoWide(queryUsed, aiData, product, keys, fetchFn, { numResults: 10, useDomainObjective: true });
        ingestList(items);
        const gkVerified = Array.from(candidateMap.values()).filter(c => {
            const d = diagnoseCandidate(c, aiData, product);
            return d.passedPdp && d.passedGatekeeper;
        });
        telemetry.priceNullInitial = gkVerified.filter(c => c.price === null).length;
        const rescueRes = await rescuePricesViaExaContents(gkVerified, product.price || 0, keys.exa, fetchFn);
        telemetry.rescueBreakdown.exaContents = rescueRes.rescued;
    } else if (recipeCode === 'G') {
        // Wide auto 4x10 paralel dengan Magpie Lazada/Tokopedia
        const magpieProvider = new MagpieProvider({
            apiKey: keys.magpie,
            fetchFn,
            maxPollMs: 8000,
            pollIntervalMs: isDryRun ? 10 : 1500
        });
        const [exaAutoSettled, lazadaMagpieSettled, tokpedMagpieSettled] = await Promise.allSettled([
            runExaAutoWide(queryUsed, aiData, product, keys, fetchFn, { numResults: 10, useDomainObjective: true }),
            keys.magpie ? magpieProvider.searchLazada(queryUsed, keys.magpie, { fetchFn, skipStorage: true }) : Promise.resolve([]),
            keys.magpie ? magpieProvider.searchTokopedia(queryUsed, keys.magpie, { fetchFn, skipStorage: true }) : Promise.resolve([])
        ]);
        if (exaAutoSettled.status === 'fulfilled') ingestList(exaAutoSettled.value);

        const gkBeforeMagpie = Array.from(candidateMap.values()).filter(c => {
            const d = diagnoseCandidate(c, aiData, product);
            return d.passedPdp && d.passedGatekeeper;
        });
        telemetry.priceNullInitial = gkBeforeMagpie.filter(c => c.price === null).length;

        for (const ms of [lazadaMagpieSettled, tokpedMagpieSettled]) {
            if (ms.status !== 'fulfilled' || !Array.isArray(ms.value)) continue;
            for (const mItem of ms.value) {
                if (!mItem?.url) continue;
                const numericPrice = typeof mItem.price === 'number'
                    ? mItem.price
                    : extractPriceExtended(String(mItem.price || ''), product.price || 0);
                const existing = candidateMap.get(canonicalizeUrl(mItem.url));
                upsertCandidate(candidateMap, {
                    title: mItem.title || '',
                    url: mItem.url,
                    price: numericPrice,
                    shopName: mItem.shopName || null,
                    rating: mItem.rating || null,
                    rescuedBy: existing && existing.price === null && numericPrice ? 'magpie-search-merge' : null,
                    provider: 'magpie-search'
                }, product.title);
                if (existing && existing.price === null && numericPrice) {
                    telemetry.rescueBreakdown.magpieSearch++;
                }
            }
        }

        const gkTargets = Array.from(candidateMap.values()).filter(c => {
            const d = diagnoseCandidate(c, aiData, product);
            return d.passedPdp && d.passedGatekeeper && c.price === null;
        });

        const [htmlRes, shopeeHydrateRes] = await Promise.all([
            rescuePricesViaPassiveHtml(gkTargets, product.price || 0, fetchFn, isDryRun),
            runMagpieNonGatedRescue(queryUsed, candidateMap, aiData, product, keys, fetchFn, isDryRun, { runMarketSearch: false })
        ]);
        telemetry.rescueBreakdown.passiveHtml = htmlRes.rescued;
        telemetry.rescueBreakdown.magpieShopee = shopeeHydrateRes.shopeeHydrated;
    } else if (recipeCode === 'H') {
        // Full Cascade Union: jalankan Resep E (deep-lite x2) & jalur G (wide auto + Magpie search) paralel
        const magpieProvider = new MagpieProvider({
            apiKey: keys.magpie,
            fetchFn,
            maxPollMs: 8000,
            pollIntervalMs: isDryRun ? 10 : 1500
        });
        const [deep1, deep2, autoWide, lazadaM, tokpedM] = await Promise.allSettled([
            runExaDeepLiteDomains(queryUsed, aiData, product, ['tokopedia.com', 'blibli.com'], keys, fetchFn),
            runExaDeepLiteDomains(queryUsed, aiData, product, ['lazada.co.id', 'shopee.co.id'], keys, fetchFn),
            runExaAutoWide(queryUsed, aiData, product, keys, fetchFn, { numResults: 10, useDomainObjective: true }),
            keys.magpie ? magpieProvider.searchLazada(queryUsed, keys.magpie, { fetchFn, skipStorage: true }) : Promise.resolve([]),
            keys.magpie ? magpieProvider.searchTokopedia(queryUsed, keys.magpie, { fetchFn, skipStorage: true }) : Promise.resolve([])
        ]);

        for (const s of [deep1, deep2, autoWide]) {
            if (s.status === 'fulfilled') ingestList(s.value);
        }

        const gkPreRescue = Array.from(candidateMap.values()).filter(c => {
            const d = diagnoseCandidate(c, aiData, product);
            return d.passedPdp && d.passedGatekeeper;
        });
        telemetry.priceNullInitial = gkPreRescue.filter(c => c.price === null).length;

        for (const ms of [lazadaM, tokpedM]) {
            if (ms.status !== 'fulfilled' || !Array.isArray(ms.value)) continue;
            for (const mItem of ms.value) {
                if (!mItem?.url) continue;
                const numericPrice = typeof mItem.price === 'number'
                    ? mItem.price
                    : extractPriceExtended(String(mItem.price || ''), product.price || 0);
                const existing = candidateMap.get(canonicalizeUrl(mItem.url));
                upsertCandidate(candidateMap, {
                    title: mItem.title || '',
                    url: mItem.url,
                    price: numericPrice,
                    shopName: mItem.shopName || null,
                    rating: mItem.rating || null,
                    rescuedBy: existing && existing.price === null && numericPrice ? 'magpie-search-merge' : null,
                    provider: 'magpie-search'
                }, product.title);
                if (existing && existing.price === null && numericPrice) {
                    telemetry.rescueBreakdown.magpieSearch++;
                }
            }
        }

        const remainingNull = Array.from(candidateMap.values()).filter(c => {
            const d = diagnoseCandidate(c, aiData, product);
            return d.passedPdp && d.passedGatekeeper && c.price === null;
        });

        const [htmlRes, shopeeRes] = await Promise.all([
            rescuePricesViaPassiveHtml(remainingNull, product.price || 0, fetchFn, isDryRun),
            runMagpieNonGatedRescue(queryUsed, candidateMap, aiData, product, keys, fetchFn, isDryRun, { runMarketSearch: false })
        ]);
        telemetry.rescueBreakdown.passiveHtml = htmlRes.rescued;
        telemetry.rescueBreakdown.magpieShopee = shopeeRes.shopeeHydrated;
    }

    // Evaluasi akhir seluruh kandidat terurut berdasarkan harga valid & similarity
    const allMerged = Array.from(candidateMap.values()).sort((a, b) => {
        const aP = a.price ? 1 : 0;
        const bP = b.price ? 1 : 0;
        if (bP !== aP) return bP - aP;
        return (b.similarity || 0) - (a.similarity || 0);
    });

    const diagnosed = allMerged.map(c => ({ ...c, ...diagnoseCandidate(c, aiData, product) }));
    const passedFinal = diagnosed.filter(d => d.passedGatekeeper && d.hasValidPrice);

    const marketDist = { shopee: 0, tokopedia: 0, lazada: 0, blibli: 0 };
    for (const item of passedFinal) {
        if (marketDist[item.marketplace] !== undefined) marketDist[item.marketplace]++;
    }

    telemetry.priceRescued = telemetry.rescueBreakdown.exaContents
        + telemetry.rescueBreakdown.passiveHtml
        + telemetry.rescueBreakdown.magpieSearch
        + telemetry.rescueBreakdown.magpieShopee;

    const latencyMs = Date.now() - startMs;
    return {
        recipe: `Resep ${recipeCode}`,
        recipeCode,
        sampleId: product.sampleId,
        queryUsed,
        latencyMs,
        withinNfr02: latencyMs <= 15000,
        totalUrls: diagnosed.length,
        pdpPassed: diagnosed.filter(d => d.passedPdp).length,
        gatekeeperPassed: diagnosed.filter(d => d.passedGatekeeper).length,
        validPriceCount: diagnosed.filter(d => d.passedPdp && d.hasValidPrice).length,
        pricedAndPassed: passedFinal.length,
        priceNullInitial: telemetry.priceNullInitial,
        priceRescued: telemetry.priceRescued,
        marketDist,
        exaCostUsd: Number(telemetry.exaCostUsd.toFixed(4)),
        magpieCredits: telemetry.magpieCredits,
        llmCalls: telemetry.llmCalls,
        failed: false
    };
}

// ============================================================================
// 8. PARSER ARGUMEN CLI & MAIN RUNNER
// ============================================================================

function parseCliArgs(argv) {
    let recipes = [...DEFAULT_RECIPES];
    let sampleFilter = 'all';
    let isDryRun = false;

    for (const arg of argv) {
        if (arg === '--dry-run') {
            isDryRun = true;
        } else if (arg.startsWith('--recipes=')) {
            const raw = arg.slice('--recipes='.length);
            const parsed = raw.split(',').map(r => r.trim().toUpperCase().replace(/^RESEP\s+/, '')).filter(Boolean);
            if (parsed.length > 0) recipes = parsed;
        } else if (arg.startsWith('--samples=')) {
            sampleFilter = arg.slice('--samples='.length).trim() || 'all';
        }
    }
    return { recipes, sampleFilter, isDryRun };
}

async function main() {
    const { recipes, sampleFilter, isDryRun } = parseCliArgs(process.argv.slice(2));
    const keys = {
        exa: (process.env.EXA_API_KEY || '').trim(),
        magpie: (process.env.MAGPIE_API_KEY || '').trim(),
        groq: (process.env.GROQ_API_KEY || '').trim(),
        gemini: (process.env.GEMINI_API_KEY || '').trim()
    };

    if (!isDryRun) {
        const envMap = { exa: 'EXA_API_KEY', magpie: 'MAGPIE_API_KEY', groq: 'GROQ_API_KEY', gemini: 'GEMINI_API_KEY' };
        const missingEnv = Object.entries(keys).filter(([, v]) => !v).map(([k]) => envMap[k]);
        if (missingEnv.length > 0) {
            console.error(`Environment variables belum lengkap: ${missingEnv.join(', ')}`);
            console.error('Jalankan benchmark live dengan perintah:');
            console.error(`  EXA_API_KEY=... MAGPIE_API_KEY=... GROQ_API_KEY=... GEMINI_API_KEY=... node scripts/benchmark-search-recipes.js --recipes=${recipes.join(',')} --samples=${sampleFilter}`);
            console.error('Atau verifikasi offline:');
            console.error(`  node scripts/benchmark-search-recipes.js --recipes=${recipes.join(',')} --samples=${sampleFilter} --dry-run`);
            process.exit(2);
        }
    } else {
        keys.exa = 'dry-run-exa';
        keys.magpie = 'dry-run-magpie';
        keys.groq = 'dry-run-groq';
        keys.gemini = 'dry-run-gemini';
    }

    const baseFetch = isDryRun ? createDryRunFetchV2() : globalThis.fetch;
    const samples = loadBenchmarkSamples(sampleFilter);
    if (samples.length === 0) {
        console.error(`Tidak ada sampel cocok untuk filter --samples=${sampleFilter}`);
        process.exit(1);
    }

    const llmRunner = new LlmSessionRunner({ keys, fetchFn: baseFetch, isDryRun });
    const allResults = [];

    console.log(`=== Iterative Search Benchmark Lab V2 (${isDryRun ? 'DRY-RUN MOCK' : 'LIVE API'}) ===`);
    console.log(`Resep: ${recipes.join(', ')} | Sampel (${samples.length}): ${samples.map(s => s.sampleId).join(', ')}\n`);

    for (const product of samples) {
        console.log(`--- [${product.sampleId}] "${product.title}" (Ref: Rp ${product.price}) ---`);
        for (const code of recipes) {
            try {
                const r = await runRecipeForSample(code, product, llmRunner, keys, baseFetch, isDryRun);
                allResults.push(r);
                const dist = `S:${r.marketDist.shopee} T:${r.marketDist.tokopedia} L:${r.marketDist.lazada} B:${r.marketDist.blibli}`;
                console.log(
                    `[${r.recipe}] q="${r.queryUsed}" | URL=${r.totalUrls} PDP=${r.pdpPassed} GK=${r.gatekeeperPassed} GK+Harga=${r.pricedAndPassed} | Rescue=${r.priceRescued}/${r.priceNullInitial} | Dist(${dist}) | ${r.latencyMs}ms | Exa=$${r.exaCostUsd} Magpie=${r.magpieCredits}cr`
                );
            } catch (err) {
                console.error(`[Resep ${code}] ERROR (${product.sampleId}): ${err.message}`);
                allResults.push({
                    recipe: `Resep ${code}`,
                    recipeCode: code,
                    sampleId: product.sampleId,
                    queryUsed: '-',
                    latencyMs: 0,
                    withinNfr02: false,
                    totalUrls: 0,
                    pdpPassed: 0,
                    gatekeeperPassed: 0,
                    validPriceCount: 0,
                    pricedAndPassed: 0,
                    priceNullInitial: 0,
                    priceRescued: 0,
                    marketDist: { shopee: 0, tokopedia: 0, lazada: 0, blibli: 0 },
                    exaCostUsd: 0,
                    magpieCredits: 0,
                    llmCalls: 0,
                    failed: true
                });
            }
        }
        console.log('');
    }

    const summary = recipes.map(code => {
        const rows = allResults.filter(x => x.recipeCode === code);
        const okRows = rows.filter(x => !x.failed);
        const sum = (arr, k) => arr.reduce((acc, it) => acc + (Number(it[k]) || 0), 0);
        const sumDist = (m) => okRows.reduce((acc, it) => acc + (it.marketDist?.[m] || 0), 0);
        const nullInit = sum(okRows, 'priceNullInitial');
        const rescued = sum(okRows, 'priceRescued');
        const rescueRatePct = nullInit > 0 ? `${Math.round((rescued / nullInit) * 100)}% (${rescued}/${nullInit})` : `${rescued}/0`;
        const avgLatencyMs = okRows.length ? Math.round(sum(okRows, 'latencyMs') / okRows.length) : 0;

        return {
            recipe: `Resep ${code}`,
            okSamples: `${okRows.length}/${rows.length}`,
            gkPricedTotal: sum(okRows, 'pricedAndPassed'),
            rescueRate: rescueRatePct,
            marketplaceDist: `S:${sumDist('shopee')} T:${sumDist('tokopedia')} L:${sumDist('lazada')} B:${sumDist('blibli')}`,
            avgLatencyMs,
            within15s: okRows.length > 0 && okRows.every(r => r.withinNfr02),
            totalExaUsd: Number(sum(okRows, 'exaCostUsd').toFixed(4)),
            totalMagpieCr: sum(okRows, 'magpieCredits')
        };
    });

    console.log('=== TABEL KOMPARASI ITERATIF V2 (AGREGAT) ===');
    console.table(summary);
}

if (require.main === module) {
    main().catch(err => {
        console.error('Benchmark V2 fatal error:', err.message);
        process.exit(1);
    });
}

module.exports = {
    loadBenchmarkSamples,
    extractPriceExtended,
    rescuePricesViaExaContents,
    fetchPassiveMetadataPrice,
    rescuePricesViaPassiveHtml,
    diagnoseCandidate,
    buildFewShotUnderstandPrompt,
    parseCliArgs,
    runRecipeForSample
};
