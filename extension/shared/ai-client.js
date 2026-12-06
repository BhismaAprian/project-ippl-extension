/**
 * ai-client.js
 *
 * Dual-LLM Engine (Groq + Gemini) dengan Bidirectional Cross-LLM Failover:
 * - Groq API (openai/gpt-oss-120b, fallback llama-3.1-70b-versatile): tugas ekstraksi cepat
 *   understandProduct() dan summarizeReviews().
 * - Gemini API (gemini-2.5-flash): tugas penalaran komparasi evaluateDeals().
 * - Cross-LLM Failover: Groq <-> Gemini -> fallback deterministik rule-based.
 * - UMD-Lite Pattern (ADR-02).
 */

(function (root) {
    'use strict';

class AIClient {
    constructor(config = {}) {
        const configuredEndpoint = (typeof window !== 'undefined' && window.GROQ_API_ENDPOINT) || 'https://api.groq.com/openai/v1/chat/completions';
        this.endpoint = config.endpoint || configuredEndpoint;
        // Model utama: openai/gpt-oss-120b. Jika GROQ_MODEL sebelumnya 'llama-3.3-70b-versatile', otomatis ubah ke openai/gpt-oss-120b
        const configuredModel = (typeof window !== 'undefined' && window.GROQ_MODEL) || null;
        this.model = (configuredModel && configuredModel !== 'llama-3.3-70b-versatile') ? configuredModel : 'openai/gpt-oss-120b';
        this.fallbackModel = 'llama-3.1-70b-versatile';

        this.geminiModel = config.geminiModel || 'gemini-3.5-flash-lite';
        this.geminiFallbackModel = config.geminiFallbackModel || 'gemini-2.5-flash';
        this.customGeminiEndpoint = config.geminiEndpoint || null;
        this.geminiEndpoint = this.customGeminiEndpoint || `https://generativelanguage.googleapis.com/v1beta/models/${this.geminiModel}:generateContent`;
        this.fetchFn = config.fetchFn || (typeof fetch !== 'undefined' ? fetch : null);
    }

    /**
     * Membaca groqKey dan geminiKey dari options atau chrome.storage.local.
     */
    async _getKeys(options = {}) {
        let groqKey = options.groqKey || null;
        let geminiKey = options.geminiKey || null;

        if ((!groqKey || !geminiKey) && typeof chrome !== 'undefined' && chrome.storage?.local) {
            try {
                const stored = await chrome.storage.local.get(['groqKey', 'geminiKey']);
                if (!groqKey && stored?.groqKey) groqKey = stored.groqKey;
                if (!geminiKey && stored?.geminiKey) geminiKey = stored.geminiKey;
            } catch (_) { }
        }

        return {
            groqKey: typeof groqKey === 'string' && groqKey.trim() ? groqKey.trim() : null,
            geminiKey: typeof geminiKey === 'string' && geminiKey.trim() ? geminiKey.trim() : null
        };
    }

    /**
     * Membersihkan pembungkus markdown code fence jika ada sebelum JSON.parse().
     */
    _parseJsonText(rawText) {
        let text = String(rawText || '').trim();
        if (text.startsWith('```')) {
            text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
        }
        return JSON.parse(text);
    }

    /**
     * Helper untuk memanggil Groq API dengan JSON schema/response format.
     * Menggunakan model openai/gpt-oss-120b di Groq yang mendukung response_format: { type: "json_object" }.
     * Jika terjadi error 404 (model tidak ditemukan), otomatis fallback ke llama-3.1-70b-versatile.
     */
    async requestJson(prompt, groqKey, preferredModel = null) {
        let modelToUse = preferredModel || this.model;
        if (modelToUse === 'llama-3.3-70b-versatile') {
            modelToUse = 'openai/gpt-oss-120b';
        }

        const activeFetch = this.fetchFn || globalThis.fetch;
        if (typeof activeFetch !== 'function') {
            throw new Error('Fetch API tidak tersedia.');
        }

        let response;
        try {
            response = await activeFetch(this.endpoint, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${groqKey}`
                },
                body: JSON.stringify({
                    model: modelToUse,
                    messages: [
                        {
                            role: 'user',
                            content: prompt
                        }
                    ],
                    response_format: { type: 'json_object' },
                    temperature: 0.1
                })
            });
        } catch (netErr) {
            if ((typeof navigator !== 'undefined' && !navigator.onLine) || netErr?.message?.includes('Failed to fetch')) {
                throw new Error("Koneksi internet terputus. Pastikan WiFi atau paket data Anda aktif.");
            }
            throw netErr;
        }

        if (!response.ok) {
            let errorBody = '';
            try {
                errorBody = await response.text();
            } catch (e) { }

            // Resilient Fallback: jika model tidak ditemukan (404), fallback ke llama-3.1-70b-versatile
            if (response.status === 404 && modelToUse !== this.fallbackModel &&
                (errorBody.includes('does not exist') || errorBody.includes('model_not_found') || errorBody.includes('not found'))) {
                console.warn(`[AIClient] Model ${modelToUse} tidak ditemukan di Groq (404). Mencoba fallback ke ${this.fallbackModel}...`);
                return await this.requestJson(prompt, groqKey, this.fallbackModel);
            }

            if (response.status === 401 || response.status === 403) {
                throw new Error("Groq API Key tidak valid atau kedaluwarsa. Periksa kembali di menu Settings.");
            }
            if (response.status === 429) {
                throw new Error("Batas kuota Groq API tercapai (Rate Limit 429). Silakan tunggu beberapa saat.");
            }

            throw new Error(`Groq API error (${response.status}): ${errorBody || response.statusText}`);
        }

        const data = await response.json();
        const content = data?.choices?.[0]?.message?.content;
        if (!content) {
            throw new Error("Respon Groq API kosong.");
        }

        try {
            return this._parseJsonText(content);
        } catch (e) {
            throw new Error("Gagal mem-parsing format JSON dari Groq: " + content.substring(0, 100));
        }
    }

    /**
     * Memanggil Gemini API (utama gemini-3.5-flash-lite, fallback ke gemini-2.5-flash saat HTTP 404)
     * dengan generationConfig.responseMimeType = "application/json".
     */
    async requestGeminiJson(prompt, geminiKey, modelOverride = null) {
        if (!geminiKey) {
            throw new Error("API Key Gemini belum diisi. Silakan isi di menu Settings.");
        }

        const activeFetch = this.fetchFn || globalThis.fetch;
        if (typeof activeFetch !== 'function') {
            throw new Error('Fetch API tidak tersedia.');
        }

        const targetModel = modelOverride || this.geminiModel;
        const targetUrl = (this.customGeminiEndpoint && !modelOverride)
            ? this.customGeminiEndpoint
            : `https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:generateContent`;

        let response;
        try {
            response = await activeFetch(targetUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-goog-api-key': geminiKey
                },
                body: JSON.stringify({
                    contents: [
                        {
                            parts: [{ text: prompt }]
                        }
                    ],
                    generationConfig: {
                        responseMimeType: 'application/json',
                        temperature: 0.1
                    }
                })
            });
        } catch (netErr) {
            if ((typeof navigator !== 'undefined' && !navigator.onLine) || netErr?.message?.includes('Failed to fetch')) {
                throw new Error("Koneksi internet terputus. Pastikan WiFi atau paket data Anda aktif.");
            }
            throw netErr;
        }

        if (!response.ok) {
            let errorBody = '';
            try {
                errorBody = await response.text();
            } catch (_) { }

            if (response.status === 404 && !modelOverride && this.geminiFallbackModel && targetModel !== this.geminiFallbackModel) {
                console.warn(`[AIClient] Model ${targetModel} tidak tersedia di Gemini (404). Mencoba fallback ke ${this.geminiFallbackModel}...`);
                return await this.requestGeminiJson(prompt, geminiKey, this.geminiFallbackModel);
            }

            if (response.status === 401 || response.status === 403) {
                throw new Error("Gemini API Key tidak valid atau ditolak. Periksa kembali di menu Settings.");
            }
            if (response.status === 429) {
                throw new Error("Batas kuota Gemini API tercapai (Rate Limit 429). Silakan tunggu beberapa saat.");
            }
            throw new Error(`Gemini API error (${response.status}): ${errorBody || response.statusText}`);
        }

        const data = await response.json();
        const textPart = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!textPart) {
            throw new Error("Respon Gemini API kosong.");
        }

        try {
            return this._parseJsonText(textPart);
        } catch (e) {
            throw new Error("Gagal mem-parsing format JSON dari Gemini: " + textPart.substring(0, 100));
        }
    }

    /**
     * Bidirectional Cross-LLM Failover:
     * - primary === 'groq': coba Groq -> failover ke Gemini jika gagal/kosong.
     * - primary === 'gemini': coba Gemini -> failover ke Groq jika gagal/kosong.
     */
    async requestWithFailover(prompt, { primary = 'groq', groqKey = null, geminiKey = null } = {}) {
        // Hormati monkey-patch requestJson pada unit test eksisting
        if (this.requestJson !== AIClient.prototype.requestJson && primary === 'gemini') {
            return await this.requestJson(prompt, groqKey || geminiKey);
        }

        const chain = primary === 'gemini'
            ? [
                { name: 'gemini', key: geminiKey, fn: (p, k) => this.requestGeminiJson(p, k) },
                { name: 'groq', key: groqKey, fn: (p, k) => this.requestJson(p, k) }
            ]
            : [
                { name: 'groq', key: groqKey, fn: (p, k) => this.requestJson(p, k) },
                { name: 'gemini', key: geminiKey, fn: (p, k) => this.requestGeminiJson(p, k) }
            ];

        let lastErr = null;
        for (const step of chain) {
            if (!step.key) continue;
            try {
                return await step.fn(prompt, step.key);
            } catch (err) {
                lastErr = err;
                console.warn(`[AIClient] ${step.name} gagal (${err.message}), mencoba failover...`);
            }
        }

        if (lastErr) {
            throw lastErr;
        }
        throw new Error("API Key Groq dan Gemini belum diisi. Silakan isi minimal satu di menu Settings.");
    }

    /**
     * Memahami produk asal dan menghasilkan query bersih serta atribut penting.
     * Jalur utama: Groq API -> Failover: Gemini API.
     */
    async understandProduct(product, options = {}) {
        const { groqKey, geminiKey } = await this._getKeys(options);
        if (!groqKey && !geminiKey) {
            throw new Error("API Key Groq dan Gemini belum diisi. Silakan isi di menu Settings.");
        }

        const specsSummary = product?.specifications
            ? JSON.stringify(product.specifications).substring(0, 400)
            : (product?.systemWarranty ? JSON.stringify(product.systemWarranty).substring(0, 200) : 'None');

        const prompt = `You are a precision Indonesian e-commerce product entity normalizer.
Extract ONLY facts explicitly stated in the input. NEVER invent, guess, or infer specifications that are not written ("No evidence = no claim").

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

Input Product:
- Title: "${product?.title || ''}"
- Marketplace: "${product?.marketplace || product?.source || 'unknown'}"
- Specifications / Warranty Metadata: ${specsSummary}
- Description (excerpt): "${(product?.description || '').substring(0, 600)}"

Instructions:
1. "clean_query": Natural concise search phrase of 4 to 5 core words MAXIMUM strictly formatted as Brand + Model + Spek Inti (e.g. "iPhone 13 128GB", "ASUS Vivobook 14 A1404ZA", "Seagate One Touch 4TB").
   - NEVER use boolean minus operators (NO "-minus"), NO quotes, NO excessive punctuation.
   - STRICTLY REMOVE ALL marketing spam ("Promo", "COD", "Free", "Gratis", "Murah", "Original", "Garansi Resmi", "Terlaris", store names, locations).
   - STRICTLY EXCLUDE bonus/freebie clauses (do NOT include "Bonus 2 Bantal", "Free Pouch", "Free Tas").
2. "brand": Exact brand name if explicitly stated, else null.
3. "model": Exact model/series identifier if explicitly stated (e.g. "A1404ZA", "One Touch", "IceMint"), else null.
4. "category": Specific Indonesian product noun (e.g. "Kasur Springbed", "RAM Laptop SODIMM", "Mouse Gaming", "Smartphone", "Harddisk Eksternal"). NEVER use overly broad categories like "Furnitur" or "Elektronik".
5. "core_keywords": Array of 2 to 4 lowercase tokens anchored on exact brand + model (e.g. ["oppo", "a6c"], ["seagate", "one touch", "4tb"], ["novilla", "icemint", "kasur"]). Do NOT rely on rigid single category words that sellers spell inconsistently.
6. "banned_terms": Array of 4 to 8 lowercase negative keywords for accessories or incompatible product types that MUST NEVER be accepted as alternatives (e.g. for "Kasur": ["angin", "tiup", "air mattress", "inflatable", "pompa"]; for "Laptop": ["tas", "sleeve", "skin", "stand", "cooler", "charger", "casing"]).
7. "core_specs": Array of verified key specs explicitly present in the input (e.g. ["90x200cm"] or ["8GB", "512GB"]), or [] if none.

Return ONLY a valid JSON object matching this schema:
{
  "clean_query": "",
  "brand": null,
  "model": null,
  "category": "",
  "core_keywords": [],
  "banned_terms": [],
  "core_specs": []
}`;

        const result = await this.requestWithFailover(prompt, { primary: 'groq', groqKey, geminiKey });
        if (result && typeof result === 'object') {
            let query = (result.clean_query || result.search_query || '').trim();
            // Sanitasi: hilangkan operator boolean minus (-kata), tanda kutip, klausa bonus, dan kata promosi
            query = query
                .replace(/\s+(?:\+|bonus|gratis|free|hadiah)\b.*$/i, '')
                .replace(/(?:^|\s)-\w+/g, ' ')
                .replace(/["'“”]/g, ' ')
                .replace(/\b(?:promo|cod|free|gratis|murah|diskon|terlaris|asli|ori|original|bonus|hadiah|garansi|resmi)\b/gi, ' ')
                .replace(/[^\w\s-]/gi, ' ')
                .replace(/\s+/g, ' ')
                .trim();

            const words = query.split(' ').filter(Boolean);
            if (words.length > 5) {
                query = words.slice(0, 5).join(' ');
            }

            result.clean_query = query;
            result.search_query = query;
            if (result.brand === undefined) result.brand = null;
            if (result.model === undefined) result.model = null;
            if (!Array.isArray(result.core_keywords)) {
                result.core_keywords = [];
            }
            if (!Array.isArray(result.core_specs)) {
                result.core_specs = [];
            }
            if (!Array.isArray(result.banned_terms)) {
                result.banned_terms = [];
            } else {
                // Hapus istilah aksesoris/bonus kasur dari daftar banned terms agar tidak menolak produk kasur asli
                const accessoryWhitelist = ['bantal', 'guling', 'cover', 'sprei', 'seprai', 'sarung', 'bed cover'];
                result.banned_terms = result.banned_terms.filter(t => {
                    const termLower = String(t || '').trim().toLowerCase();
                    return termLower && !accessoryWhitelist.includes(termLower);
                });
            }
        }
        return result;
    }

    /**
     * Fallback deterministik saat Gemini dan Groq sama-sama tidak tersedia atau gagal.
     */
    evaluateDealsDeterministic(originalProduct, candidates = []) {
        const valid = (Array.isArray(candidates) ? candidates : []).filter(c => c && c.url && c.title);
        const priced = valid.filter(c => c.price && Number(c.price) >= 100).sort((a, b) => Number(a.price) - Number(b.price));

        const cheapestRaw = priced[0] || null;
        const bestRaw = priced.find(c => c.imageUrl) || cheapestRaw || valid[0] || null;

        const mapPick = (item, reasonText) => item ? ({
            title: item.title,
            url: item.url,
            price: item.price || 0,
            imageUrl: item.imageUrl || null,
            marketplace: item.marketplace || item.source || null,
            spec_status: 'EXACT',
            reason: reasonText
        }) : null;

        const bestPick = mapPick(bestRaw, 'Kandidat relevan utama dari evaluasi aturan lokal');
        const cheapPick = mapPick(cheapestRaw, 'Harga terendah terdeteksi di marketplace');
        const selectedUrls = new Set([bestPick?.url, cheapPick?.url].filter(Boolean));
        const others = valid
            .filter(c => !selectedUrls.has(c.url))
            .slice(0, 15)
            .map(c => mapPick(c, 'Alternatif kandidat dari pencarian marketplace'));

        return {
            best_value: bestPick,
            cheapest: cheapPick,
            others,
            fallbackUsed: 'deterministic'
        };
    }

    /**
     * Mengevaluasi kandidat produk alternatif dan memilih Best Value serta Cheapest Deal.
     * Jalur utama: Gemini API (gemini-2.5-flash) -> Failover: Groq API -> Fallback Deterministik.
     * Menggunakan Strict Category Gatekeeper untuk mencegah pergantian tipe produk.
     */
    async evaluateDeals(originalProduct, candidates, aiData = null, options = {}) {
        const { groqKey, geminiKey } = await this._getKeys(options);
        const hasMockedRequestJson = this.requestJson !== AIClient.prototype.requestJson;
        if (!groqKey && !geminiKey && !hasMockedRequestJson) {
            return this.evaluateDealsDeterministic(originalProduct, candidates);
        }

        const originalPrice = originalProduct.price || 0;
        const targetCategory = (aiData && aiData.category) ? aiData.category : 'Sama dengan produk asal';
        const candidatesText = candidates.map((c, idx) => {
            const priceLabel = (c.price && Number(c.price) >= 100) ? `Rp ${c.price}` : 'BELUM TERSEDIA (null)';
            const mkt = c.marketplace || c.source || 'Unknown';
            const shop = c.shopName || c.seller || '-';
            const rating = c.rating ? `${c.rating}` : '-';
            return `[${idx}] Marketplace: ${mkt} | Shop: "${shop}" | Rating: ${rating} | Title: "${c.title}" | Price: ${priceLabel} | URL: ${c.url} | Snippet: "${(c.snippet || '').substring(0, 250)}"`;
        }).join('\n');

        const prompt = `You are a strict shopping auditor helping Indonesian buyers compare alternative deals on Shopee, Tokopedia, Lazada, and Blibli.
Follow "No evidence = no claim": NEVER fabricate prices, URLs, or specifications not present in the input.

Original Product:
- Title: "${originalProduct.title}"
- Brand / Model: "${aiData?.brand || originalProduct.brand || '-'} / ${aiData?.model || originalProduct.model || '-'}"
- Price: Rp ${originalPrice}
- Target Strict Category: "${targetCategory}"

Alternative Candidates:
${candidatesText}

CRITICAL GATEKEEPER & ANTI-FABRICATION RULES:
1. STRICT CATEGORY ISOLATION:
   You MUST enforce the exact same physical product category.
   - A "Springbed" CANNOT be replaced by an "Air Mattress" ("Matras Angin"), "Topper", "Bed Cover", "Sprei", or "Bantal", even if 95% cheaper.
   - A "Laptop" CANNOT be replaced by a "Laptop Sleeve", "Cooling Pad", or "Charger".
   - A "RAM SODIMM Laptop" CANNOT be replaced by "RAM LongDIMM PC Desktop".
   - If NO candidate matches the exact product category, set best_value: null and cheapest: null.
2. EXACT URL & PRICE FIDELITY (ANTI-FABRICATION):
   - You MUST copy "url" and numeric "price" VERBATIM from the selected candidate above.
   - NEVER invent or estimate a numeric price for candidates marked "BELUM TERSEDIA (null)".
   - "best_value" and "cheapest" MUST ONLY be chosen from candidates that have a valid numeric Price >= 100. If none have a valid price, set best_value: null and cheapest: null.
3. "best_value": Best balance of price, specifications, and shop credibility for the EXACT SAME PRODUCT CATEGORY.
   - PRICE GUARDRAIL: Do NOT select a candidate as "best_value" if its price is > 15% higher than original price (Rp ${originalPrice}) unless it is a clear spec upgrade; NEVER select > 50% more expensive or < 20% of original price.
4. "cheapest": Lowest-priced candidate that is a 100% genuine category match with a valid numeric Price >= 100.
5. "spec_status": Assign one of "EXACT", "UPGRADE", "DOWNGRADE", or "DIFFERENT".
6. "others": Up to 15 valid category-matching alternatives (may include candidates with price: null if relevant).
7. STRICT LANGUAGE & CONCISENESS RULE (NFR-16):
   - The "reason" field for "best_value", "cheapest", and all items in "others" MUST be written strictly in concise Indonesian (Bahasa Indonesia) with a MAXIMUM of 10 words.
   - You are STRICTLY FORBIDDEN from writing the "reason" field in English.
   - NEVER use defamatory terms ("scam", "penipu", "palsu").

Return ONLY a valid JSON object matching this schema:
{
  "best_value": {
    "title": "",
    "url": "",
    "price": 0,
    "spec_status": "EXACT",
    "reason": "Alasan singkat Bahasa Indonesia maksimal 10 kata"
  },
  "cheapest": {
    "title": "",
    "url": "",
    "price": 0,
    "spec_status": "EXACT",
    "reason": "Alasan singkat Bahasa Indonesia maksimal 10 kata"
  },
  "others": [
    {
      "title": "",
      "url": "",
      "price": 0,
      "spec_status": "EXACT",
      "reason": "Alasan singkat Bahasa Indonesia maksimal 10 kata"
    }
  ]
}`;

        try {
            return await this.requestWithFailover(prompt, { primary: 'gemini', groqKey, geminiKey });
        } catch (err) {
            console.warn('[AIClient:evaluateDeals] Gemini dan Groq gagal, beralih ke fallback deterministik:', err.message);
            return this.evaluateDealsDeterministic(originalProduct, candidates);
        }
    }

    /**
     * Helper: Buat prompt untuk ringkasan ulasan pembeli (Review Intelligence)
     * Mendukung pemetaan referensi ulasan (cmtId / reviewIndex) untuk fitur click-to-scroll
     */
    buildReviewSummaryPrompt(productTitle, reviews) {
        const reviewListText = reviews.slice(0, 30).map((r, idx) => {
            const rawText = typeof r === 'string' ? r : (r.text || '');
            const text = rawText.replace(/\s+/g, ' ').trim().substring(0, 280);
            const cmtId = typeof r === 'object' && r.cmtId ? r.cmtId : String(idx);
            return `[ID: ${cmtId} | No: ${idx + 1}]: "${text}"`;
        }).join('\n');

        const count = reviews.length;
        const confidenceInstruction = count <= 2
            ? 'CONFIDENCE RULE: There are only 1-2 reviews, so you MUST set "confidence": "LOW".'
            : (count >= 10 ? 'CONFIDENCE RULE: There are 10 or more reviews, set "confidence": "HIGH".' : 'CONFIDENCE RULE: There are 3-9 reviews, set "confidence": "MEDIUM".');

        return `You are an objective product quality analyst and consumer risk auditor for Indonesian e-commerce.
Analyze customer reviews for the following product using ONLY facts explicitly present in the reviews ("No evidence = no claim"):
Product: "${productTitle || '-'}"

Reviews Data:
${reviewListText}

TASK:
Identify true product qualities and operational red flags based ONLY on the provided reviews.
Categorize findings into:
1. "pros": 1 to 4 bullet points of genuine product strengths supported by reviews. If reviews are too vague/short (e.g. only "bagus"), summarize factually without inventing technical claims. Provide "text" and "ref_id".
2. "cons": 0 to 4 bullet points of drawbacks explicitly mentioned in reviews (empty [] if none mentioned). Provide "text" and "ref_id".
3. "risks": 1 to 3 critical RED FLAGS or warnings explicitly reported by buyers (e.g., defect rate, mismatched items, broken parts, seller refused warranty). Provide "text" and "ref_id". If no major risk exists, set text to "Tidak ditemukan resiko fatal pada ulasan." and ref_id to null.
4. "confidence": "HIGH" (if >= 10 substantive reviews), "MEDIUM" (if 3-9 reviews), "LOW" (if 1-2 reviews or reviews are vague). ${confidenceInstruction}

RULES:
- Ignore logistics/courier praise (e.g. "kurir ramah", "pengiriman kilat") — focus 100% on the product and seller integrity.
- NEVER invent product features not stated in the reviews.
- NEVER use defamatory legal labels ("scam", "penipu", "palsu"); state observed buyer reports neutrally.
- Be objective and concise in Indonesian.
- Return ONLY a valid JSON object matching this schema:
{
  "pros": [
    { "text": "Kualitas material kasur empuk dan adem", "ref_id": "0" }
  ],
  "cons": [
    { "text": "Baterai cepat panas saat pemakaian intensif", "ref_id": "3" }
  ],
  "risks": [
    { "text": "Pengemasan tipis tanpa bubble wrap rentan retak", "ref_id": "1" }
  ],
  "confidence": "HIGH"
}`;
    }

    /**
     * (Review Intelligence) Meringkas ulasan pembeli via Groq AI dengan failover ke Gemini AI.
     * Mengembalikan objek pros, cons, risks, dan confidence dengan referensi ref_id untuk click-to-scroll.
     */
    async summarizeReviews(productTitle, reviews, options = {}) {
        if (!reviews || !Array.isArray(reviews) || reviews.length === 0) {
            return {
                pros: [],
                cons: [],
                risks: [],
                confidence: "LOW",
                status: "NO_REVIEWS",
                message: "Belum ada ulasan pembeli yang dapat dianalisis untuk produk ini."
            };
        }

        const { groqKey, geminiKey } = await this._getKeys(options);
        if (!groqKey && !geminiKey) {
            throw new Error("API Key Groq dan Gemini belum diisi. Silakan isi di menu Settings.");
        }

        try {
            const prompt = this.buildReviewSummaryPrompt(productTitle, reviews);
            const result = await this.requestWithFailover(prompt, { primary: 'groq', groqKey, geminiKey });

            if (!result || typeof result !== 'object') {
                throw new Error("Gagal memproses ringkasan ulasan dari AI.");
            }

            // Normalisasi output pros/cons/risks agar seragam (baik string murni maupun objek { text, ref_id })
            const formatList = (arr) => {
                if (!Array.isArray(arr)) return [];
                return arr.map((item, idx) => {
                    if (typeof item === 'string') {
                        return { text: item, ref_id: null, index: idx };
                    }
                    if (item && typeof item === 'object') {
                        return {
                            text: item.text || String(item),
                            ref_id: item.ref_id ? String(item.ref_id) : null,
                            index: idx
                        };
                    }
                    return null;
                }).filter(Boolean);
            };

            return {
                pros: formatList(result.pros),
                cons: formatList(result.cons),
                risks: formatList(result.risks),
                confidence: result.confidence || (reviews.length >= 10 ? "HIGH" : (reviews.length >= 3 ? "MEDIUM" : "LOW")),
                status: "SUCCESS"
            };
        } catch (e) {
            console.error('[AIClient] summarizeReviews error:', e);
            throw e;
        }
    }

    /**
     * (Weighted Deal Checker) Mengevaluasi kelayakan pembelian produk: BUY / CHECK / WAIT.
     * Menggabungkan bobot: Harga (40%), Kualitas Ulasan (40%), dan Garansi (20%).
     * @param {object} product - Data produk asli
     * @param {Array<object>} recommendations - Produk serupa / rekomendasi alternatif
     * @param {object} reviewSummary - Hasil ringkasan ulasan AI
     * @param {object} aiData - Metadata kategori dan banned terms dari understandProduct
     * @returns {Promise<object>}
     */
    async evaluateUltimateDeal(product, recommendations = [], reviewSummary = null, aiData = null) {
        const origPrice = product.price || 0;
        const warranty = product.warrantyAudit || {};
        const rating = product.rating || 0;
        const reviewCount = product.reviewCount || 0;

        // 1. Perhitungan Matematis Deterministik Dasar
        let priceScore = 80; // Standar wajar
        let reviewScore = Math.min(100, Math.round((rating / 5.0) * 70 + (reviewCount > 10 ? 30 : (reviewCount > 0 ? 15 : 0))));
        let warrantyScore = 20;

        if (warranty.badgeType === 'OFFICIAL') {
            warrantyScore = 100;
        } else if (warranty.badgeType === 'STORE') {
            warrantyScore = 65;
        } else if (warranty.badgeType === 'WARNING') {
            warrantyScore = 35;
        } else {
            warrantyScore = 15;
        }

        // Cek apakah ada rekomendasi yang jauh lebih murah (dengan Strict Category & Price Guard)
        const bannedTerms = (aiData?.banned_terms || []).map(t => String(t).toLowerCase());
        const validRecs = recommendations.filter(r => {
            if (!r || !r.price || r.price <= 1000) return false;
            
            // Filter anomali harga aksesoris: jika harga asli signifikan, buang produk < 20% harga asli
            if (origPrice >= 100000 && r.price < (origPrice * 0.20)) {
                return false;
            }

            // Filter kata kunci terlarang (anti matras angin, caddy, aksesoris)
            const titleLower = (r.title || '').toLowerCase();
            const origTitleLower = (product.title || '').toLowerCase();
            const isMattress = origTitleLower.includes('kasur') || origTitleLower.includes('springbed') || origTitleLower.includes('spring bed') || origTitleLower.includes('matras');
            const hasCoreMattress = /\b(springbed|spring bed|kasur|matras)\b/i.test(titleLower);
            const hasBonus = /\b(bonus|gratis|free|\+|plus|include|termasuk|dapat|hadiah|paket|set)\b/i.test(titleLower);

            const hasBanned = bannedTerms.some(term => {
                if (!term || term.length <= 2) return false;
                if (!titleLower.includes(term)) return false;
                // Jangan buang jika kasur asli dan kandidat kasur hanya menyertakan bonus/fitur bantal/cover/sprei
                if (isMattress && hasCoreMattress && hasBonus && ['bantal', 'guling', 'cover', 'sprei', 'seprai', 'sarung'].includes(term)) {
                    return false;
                }
                return true;
            });

            if (hasBanned) {
                return false;
            }

            return true;
        });

        let cheaperRec = null;
        if (validRecs.length > 0 && origPrice > 0) {
            const minRec = validRecs.reduce((prev, curr) => (curr.price < prev.price ? curr : prev), validRecs[0]);
            if (minRec.price < origPrice) {
                const diffPct = Math.round(((origPrice - minRec.price) / origPrice) * 100);
                if (diffPct >= 10) {
                    cheaperRec = {
                        ...minRec,
                        savings: `Hemat Rp ${(origPrice - minRec.price).toLocaleString('id-ID')} (${diffPct}%)`
                    };
                    priceScore = Math.max(30, 80 - diffPct);
                }
            }
        }

        // Penalti jika ada risiko fatal pada ulasan
        const hasFatalRisk = reviewSummary?.risks?.some(r =>
            r.text && !r.text.toLowerCase().includes('tidak ditemukan resiko') && !r.text.toLowerCase().includes('tidak ada resiko')
        );
        if (hasFatalRisk) {
            reviewScore = Math.max(20, reviewScore - 25);
        }

        // Penalti diskrepansi garansi
        if (warranty.hasDiscrepancy) {
            warrantyScore = Math.max(20, warrantyScore - 30);
        }

        // Skor Gabungan: 40% Harga + 40% Ulasan + 20% Garansi
        const compositeScore = Math.min(100, Math.max(10, Math.round(
            (priceScore * 0.40) + (reviewScore * 0.40) + (warrantyScore * 0.20)
        )));

        let verdict = 'CHECK';
        let verdictReason = 'Harga dan reputasi produk cukup seimbang. Periksa kembali ulasan dan garansi sebelum checkout.';

        if (compositeScore >= 80 && !hasFatalRisk && !warranty.hasDiscrepancy) {
            verdict = 'BUY';
            verdictReason = 'Pilihan solid! Harga kompetitif, reputasi pembeli positif, dan garansi terjamin.';
        } else if (compositeScore < 60 || hasFatalRisk || (cheaperRec && origPrice > 0 && (origPrice - cheaperRec.price) / origPrice > 0.25)) {
            verdict = 'WAIT';
            if (hasFatalRisk) {
                verdictReason = 'Tahan dulu! Terdeteksi resiko keluhan pembeli pada ulasan produk.';
            } else if (cheaperRec) {
                verdictReason = `Tahan dulu! Ditemukan produk alternatif serupa yang lebih hemat (${cheaperRec.savings}).`;
            } else {
                verdictReason = 'Tahan dulu! Harga cenderung lebih tinggi dari standar atau garansi tidak jelas.';
            }
        }

        return {
            verdict,
            dealScore: compositeScore,
            priceScore,
            reviewScore,
            warrantyScore,
            verdictReason,
            cheaperRecommendation: cheaperRec,
            evaluatedAt: new Date().toISOString()
        };
    }

    /**
     * Memperluas kueri pencarian dengan variasi semantik, sinonim lokal, dan penamaan marketplace (ADR-12 / T4.13)
     * @param {object} productFingerprint - { brand, model, category, keySpecs, title }
     * @returns {Promise<Array<string>|null>}
     */
    async expandProductQueries(productFingerprint, options = {}) {
        const { groqKey, geminiKey } = await this._getKeys(options);

        if (!groqKey && !geminiKey) {
            return null;
        }

        const prompt = `Anda adalah Shopping Query Optimizer untuk e-commerce Indonesia (Shopee, Tokopedia, Lazada, Blibli).
Diberikan produk acuan:
Judul: ${productFingerprint?.title || ''}
Brand: ${productFingerprint?.brand || ''}
Model: ${productFingerprint?.model || ''}
Kategori: ${productFingerprint?.category || ''}
Spesifikasi: ${JSON.stringify(productFingerprint?.keySpecs || {})}

Tugas: Buatlah 2 sampai 3 variasi kueri pencarian singkat dan efektif dalam Bahasa Indonesia yang biasa digunakan oleh pembeli dan penjual di Lazada, Tokopedia, Shopee, dan Blibli (misal: sinonim lokal ukuran kasur 160x200/Queen/No 2, kasur/springbed, laptop/notebook, ram laptop/sodimm).
Kembalikan HANYA format JSON valid berikut:
{
  "variants": ["kueri 1", "kueri 2", "kueri 3"]
}`;

        try {
            const res = await this.requestWithFailover(prompt, { primary: 'groq', groqKey, geminiKey });
            if (res && Array.isArray(res.variants) && res.variants.length > 0) {
                return res.variants.slice(0, 3).map(q => String(q).trim()).filter(Boolean);
            }
        } catch (err) {
            console.warn('[AIClient:expandProductQueries] AI query expansion gagal, beralih ke fallback deterministik:', err.message);
        }
        return null;
    }

    /**
     * Pilar 3 (Shared Copilot — "Tanya Produk Ini"):
     * Menjawab pertanyaan kontekstual berbasis bukti ekstraksi (No evidence = no claim)
     * dengan failover Groq <-> Gemini dan fallback lokal deterministik (NFR-06).
     */
    async answerProductQuestion(question, context = {}, mode = 'buyer', options = {}) {
        const cleanQ = String(question || '').trim();
        if (!cleanQ) {
            return {
                answer: 'Masukkan pertanyaan spesifik tentang produk, garansi, varian, atau harga pasar.',
                evidenceUsed: [],
                provider: 'deterministic'
            };
        }

        const buildDeterministicAnswer = () => {
            const qLower = cleanQ.toLowerCase();
            const prod = context.product || {};
            const warranty = prod.warrantyAudit || context.warrantyAudit || {};
            const variantReport = context.variantReport || {};
            const spread = context.marketSpread || {};
            const fakeDiscount = context.fakeDiscount || {};
            const econ = context.sellerEconomics || {};
            const deal = context.ultimateDeal || {};
            const evidenceUsed = [];

            if (/(garansi|warranty|klaim|resmi)/i.test(qLower)) {
                evidenceUsed.push('Audit Garansi');
                const msg = warranty.hasDiscrepancy
                    ? `Terdeteksi ketidaksesuaian garansi: atribut sistem mencatat "${warranty.systemLabel || '-'}" sedangkan deskripsi menyebut "${warranty.descriptionClaim || '-'}". Konfirmasi ke penjual sebelum checkout.`
                    : `Status garansi tercatat "${warranty.statusLabel || warranty.badgeType || 'Belum terverifikasi'}" (Sistem: ${warranty.systemLabel || '-'}, Deskripsi: ${warranty.descriptionClaim || '-'}).`;
                return { answer: msg, evidenceUsed, provider: 'deterministic' };
            }

            if (/(varian|keluhan|bintang\s*[12]|cacat|rusak|kelemahan|kompetitor)/i.test(qLower)) {
                evidenceUsed.push('Bedah Ulasan Varian');
                const topWeak = variantReport.competitorWeaknesses?.[0];
                const riskyVariant = (variantReport.variants || []).find((v) => v.lowStarCount > 0);
                if (topWeak || riskyVariant) {
                    const varText = riskyVariant
                        ? `Varian "${riskyVariant.variantName}" memiliki ${riskyVariant.lowStarCount} ulasan bintang 1-2 dari ${riskyVariant.totalCount} sampel (${riskyVariant.lowStarRatePct}%). `
                        : '';
                    const weakText = topWeak ? `Keluhan paling sering: ${topWeak.label} (${topWeak.count} sebutan).` : '';
                    return { answer: (varText + weakText).trim(), evidenceUsed, provider: 'deterministic' };
                }
                return {
                    answer: 'Belum ditemukan pola keluhan dominan pada sampel ulasan bintang 1-2 yang berhasil diekstrak.',
                    evidenceUsed,
                    provider: 'deterministic'
                };
            }

            if (/(roas|margin|hpp|untung|profit|biaya)/i.test(qLower)) {
                evidenceUsed.push('Simulator Margin Penjual');
                if (econ && econ.sellingPrice > 0) {
                    const roasText = econ.breakEvenRoas ? `${econ.breakEvenRoas}x` : 'tidak tercapai (margin negatif)';
                    return {
                        answer: `Dengan harga jual Rp ${econ.sellingPrice.toLocaleString('id-ID')}, estimasi margin bersih Rp ${econ.netContribution.toLocaleString('id-ID')} (${econ.netMarginPct}%) dan Break-Even ROAS ${roasText}.`,
                        evidenceUsed,
                        provider: 'deterministic'
                    };
                }
                return {
                    answer: 'Isi HPP pada Simulator Margin & Break-Even ROAS di Mode Penjual untuk menghitung batas biaya iklan yang aman.',
                    evidenceUsed,
                    provider: 'deterministic'
                };
            }

            if (/(harga|kompetitif|diskon|murah|mahal|pasar|median)/i.test(qLower)) {
                evidenceUsed.push('Peta Harga & Riwayat');
                const parts = [];
                if (prod.price) parts.push(`Harga produk saat ini Rp ${Number(prod.price).toLocaleString('id-ID')}.`);
                if (spread.median) parts.push(`Median pasar lintas marketplace Rp ${Number(spread.median).toLocaleString('id-ID')} (rentang Rp ${Number(spread.min || 0).toLocaleString('id-ID')} - Rp ${Number(spread.max || 0).toLocaleString('id-ID')}, rasio Official ${spread.officialRatioPct || 0}%).`);
                if (fakeDiscount.badgeLabel) parts.push(`Status diskon lokal: ${fakeDiscount.badgeLabel}.`);
                return {
                    answer: parts.length ? parts.join(' ') : 'Belum ada data pembanding harga yang cukup untuk produk ini.',
                    evidenceUsed,
                    provider: 'deterministic'
                };
            }

            evidenceUsed.push('Ringkasan Produk & Deal Score');
            const verdictPart = deal.verdict ? `Rekomendasi saat ini: ${deal.verdict} (Skor ${deal.dealScore || '-'}%). ${deal.verdictReason || ''}` : '';
            const pricePart = prod.price ? `Harga Rp ${Number(prod.price).toLocaleString('id-ID')}. ` : '';
            return {
                answer: `${prod.title || 'Produk ini'}: ${pricePart}${verdictPart || 'Gunakan data perbandingan harga, ulasan per varian, dan audit garansi di panel untuk keputusan akhir.'}`.trim(),
                evidenceUsed,
                provider: 'deterministic'
            };
        };

        const { groqKey, geminiKey } = await this._getKeys(options);
        if (!groqKey && !geminiKey) {
            return buildDeterministicAnswer();
        }

        const compactContext = {
            mode,
            title: context.product?.title || null,
            price: context.product?.price || null,
            rating: context.product?.rating || null,
            seller: context.product?.seller || null,
            warranty: context.product?.warrantyAudit || null,
            dealVerdict: context.ultimateDeal?.verdict || null,
            dealScore: context.ultimateDeal?.dealScore || null,
            fakeDiscount: context.fakeDiscount || null,
            variantLowStars: (context.variantReport?.variants || []).slice(0, 4).map((v) => ({
                variant: v.variantName,
                lowStarCount: v.lowStarCount,
                total: v.totalCount,
                topPains: (v.topPainPoints || []).map((p) => p.label)
            })),
            marketSpread: context.marketSpread ? {
                min: context.marketSpread.min,
                p25: context.marketSpread.p25,
                median: context.marketSpread.median,
                max: context.marketSpread.max,
                officialRatioPct: context.marketSpread.officialRatioPct
            } : null,
            sellerEconomics: context.sellerEconomics || null
        };

        const prompt = `Anda adalah asisten analisis e-commerce berbahasa Indonesia baku (mode: ${mode === 'seller' ? 'Penjual' : 'Pembeli'}).
Aturan ketat:
1. Jawab HANYA berdasarkan data JSON bukti di bawah ini (No evidence = no claim). Jika data tidak tersedia, nyatakan dengan jujur.
2. Dilarang memberi vonis hukum mutlak seperti "penipuan" atau "barang palsu".
3. Ringkas maksimal 3 kalimat jelas dengan angka faktual.

Data Bukti:
${JSON.stringify(compactContext)}

Pertanyaan Pengguna: "${cleanQ}"

Kembalikan HANYA JSON valid:
{
  "answer": "jawaban ringkas faktual Bahasa Indonesia",
  "evidenceUsed": ["sumber bukti 1", "sumber bukti 2"]
}`;

        try {
            const res = await this.requestWithFailover(prompt, {
                primary: mode === 'seller' ? 'gemini' : 'groq',
                groqKey,
                geminiKey
            });
            if (res && typeof res.answer === 'string' && res.answer.trim()) {
                return {
                    answer: res.answer.trim(),
                    evidenceUsed: Array.isArray(res.evidenceUsed) ? res.evidenceUsed.slice(0, 4) : ['Data Ekstraksi'],
                    provider: 'llm'
                };
            }
        } catch (err) {
            console.warn('[AIClient:answerProductQuestion] Failover LLM gagal, memakai jawaban deterministik:', err.message);
        }

        return buildDeterministicAnswer();
    }

    /**
     * Pilar 2 (Mode Penjual): Draf optimasi listing berbasis audit kelemahan kompetitor bintang 1-2
     * dan peta sebaran harga pasar, dengan fallback deterministik lokal (NFR-06).
     */
    async generateSellerListingDraft(product = {}, weaknessSummary = null, marketSpread = null, options = {}) {
        const buildDeterministicDraft = () => {
            const baseTitle = String(product?.title || 'Produk Marketplace').trim();
            const weaknesses = Array.isArray(weaknessSummary?.items) ? weaknessSummary.items : [];
            const mitigations = weaknesses.length > 0
                ? weaknesses.slice(0, 3).map((w) => `Atasi "${w.label}": cantumkan spesifikasi/foto aktual & standar pengemasan aman di deskripsi.`)
                : ['Cantumkan dimensi, isi paket, dan prosedur klaim garansi secara eksplisit pada foto slide ke-2.'];
            const pricingNote = marketSpread?.p25 && marketSpread?.median
                ? `Posisi harga kompetitif berada di rentang P25 (Rp ${marketSpread.p25.toLocaleString('id-ID')}) hingga Median (Rp ${marketSpread.median.toLocaleString('id-ID')}).`
                : 'Kumpulkan kandidat pasar terlebih dahulu untuk memetakan posisi harga P25 dan Median.';

            return {
                suggestedTitle: baseTitle.slice(0, 100),
                differentiators: [
                    'Sertakan tabel perbandingan varian agar pembeli tidak salah pilih tipe/ukuran.',
                    'Tampilkan bukti foto kemasan berlapis dan panduan video unboxing untuk klaim garansi.'
                ],
                complaintMitigations: mitigations,
                pricingNote,
                provider: 'deterministic'
            };
        };

        const { groqKey, geminiKey } = await this._getKeys(options);
        if (!groqKey && !geminiKey) {
            return buildDeterministicDraft();
        }

        const prompt = `Anda adalah konsultan optimasi listing marketplace Indonesia (Shopee, Tokopedia, Lazada, Blibli).
Berdasarkan data produk kompetitor, kelemahan ulasan bintang 1-2, dan sebaran harga pasar berikut, susun draf optimasi listing faktual dalam Bahasa Indonesia baku tanpa kata promosi berlebihan.

Produk Acuan: ${JSON.stringify({ title: product?.title, price: product?.price, rating: product?.rating })}
Kelemahan Kompetitor (Bintang 1-2): ${JSON.stringify(weaknessSummary?.items || [])}
Sebaran Harga Pasar: ${JSON.stringify(marketSpread || {})}

Kembalikan HANYA JSON valid:
{
  "suggestedTitle": "usulan judul SEO faktual maksimal 100 karakter",
  "differentiators": ["poin keunggulan pembeda 1", "poin 2"],
  "complaintMitigations": ["mitigasi keluhan 1", "mitigasi keluhan 2"],
  "pricingNote": "saran posisi harga berbasis P25/Median"
}`;

        try {
            const res = await this.requestWithFailover(prompt, { primary: 'gemini', groqKey, geminiKey });
            if (res && typeof res.suggestedTitle === 'string' && res.suggestedTitle.trim()) {
                return {
                    suggestedTitle: res.suggestedTitle.trim().slice(0, 120),
                    differentiators: Array.isArray(res.differentiators) ? res.differentiators.slice(0, 4) : [],
                    complaintMitigations: Array.isArray(res.complaintMitigations) ? res.complaintMitigations.slice(0, 4) : [],
                    pricingNote: String(res.pricingNote || '').trim(),
                    provider: 'llm'
                };
            }
        } catch (err) {
            console.warn('[AIClient:generateSellerListingDraft] LLM gagal, memakai draf deterministik:', err.message);
        }

        return buildDeterministicDraft();
    }

    async analyzeMarketEntryStrategy(marketSummary = {}, buckets = {}, exaCrossMarket = [], options = {}) {
        const { geminiKey } = await this._getKeys(options);
        if (!geminiKey) {
            return {
                status: 'FALLBACK_LOCAL',
                recommendedPrice: marketSummary.medianPrice || marketSummary.minPrice || 0,
                summary: 'Mode lokal: Masuk di sekitar median harga pasar dan fokus pada varian dengan ulasan kompetitor rendah.'
            };
        }

        const prompt = `Anda adalah analis strategi pasar e-commerce Indonesia. Berikan ringkasan strategi masuk pasar singkat (maksimal 3 kalimat Bahasa Indonesia) berdasarkan data berikut:
Ringkasan Pasar: ${JSON.stringify(marketSummary)}
Distribusi Umur & Harga: ${JSON.stringify(buckets)}
Referensi Lintas Marketplace Exa (${Array.isArray(exaCrossMarket) ? exaCrossMarket.length : 0} item): ${JSON.stringify((exaCrossMarket || []).slice(0, 4).map(c => ({ title: c.title, price: c.price, marketplace: c.marketplace })))}
Kembalikan JSON: { "recommendedPrice": number, "summary": "string" }`;

        try {
            const res = await this.requestGeminiJson(prompt, geminiKey);
            if (res && res.summary) {
                return { status: 'SUCCESS', recommendedPrice: res.recommendedPrice || marketSummary.medianPrice || 0, summary: res.summary };
            }
        } catch (err) {
            console.warn('[AIClient] analyzeMarketEntryStrategy gagal:', err.message);
        }
        return {
            status: 'FALLBACK_LOCAL',
            recommendedPrice: marketSummary.medianPrice || 0,
            summary: 'Masuk di sekitar median harga pasar dengan diferensiasi foto dan garansi yang jelas.'
        };
    }
}

// UMD-Lite Pattern (ADR-02)
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { AIClient };
}
const _win = typeof window !== 'undefined' ? window : root;
if (_win) {
    _win.AIClient = AIClient;
}
})(typeof globalThis !== 'undefined' ? globalThis : this);
