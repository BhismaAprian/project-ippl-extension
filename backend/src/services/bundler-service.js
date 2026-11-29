/**
 * backend/src/services/bundler-service.js (Task T6.4)
 *
 * Layanan AI Conversational Bundler (FR-28 & FR-31):
 * - Menggunakan Groq API (openai/gpt-oss-120b, response_format json_object,
 *   fallback llama-3.1-70b-versatile) serta fallback deterministik lokal.
 * - Fase 1 (Dynamic Slot-Filling): maksimal 2 pertanyaan singkat + quickChips.
 * - Fase 2 (Bundle Synthesis): memecah kebutuhan ke CanonicalProductIdentity[],
 *   mencari kandidat riil via DiscoveryRouter, menyaring aksesoris nyasar via
 *   Gatekeeper UMD-Lite eksisting, menyusun kombinasi dalam batas budget_limit,
 *   dan menyimpan ke tabel bundles & bundle_items.
 */

const axios = require('axios');
const { isCategoryMatch } = require('../../../extension/shared/gatekeeper.js');

const GROQ_ENDPOINT = process.env.GROQ_API_ENDPOINT || 'https://api.groq.com/openai/v1/chat/completions';
const PRIMARY_GROQ_MODEL = 'openai/gpt-oss-120b';
const FALLBACK_GROQ_MODEL = 'llama-3.1-70b-versatile';

/**
 * Memanggil Groq Chat Completions API dengan json_object mode dan model fallback.
 * @param {string} systemPrompt
 * @param {string} userPrompt
 * @param {object} [options={}]
 */
async function callGroqJson(systemPrompt, userPrompt, options = {}) {
    const apiKey = (options.groqApiKey ?? process.env.GROQ_API_KEY ?? '').trim();
    if (!apiKey) {
        return null;
    }

    const httpPost = options.httpPost || ((url, body, cfg) => axios.post(url, body, cfg));
    const modelToUse = options.model || PRIMARY_GROQ_MODEL;

    try {
        const res = await httpPost(
            GROQ_ENDPOINT,
            {
                model: modelToUse,
                messages: [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: userPrompt }
                ],
                response_format: { type: 'json_object' },
                temperature: 0.15
            },
            {
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${apiKey}`
                },
                timeout: options.timeoutMs || 20000
            }
        );

        const content = res?.data?.choices?.[0]?.message?.content;
        if (!content) return null;
        return typeof content === 'string' ? JSON.parse(content) : content;
    } catch (err) {
        const status = err?.response?.status;
        if (status === 404 && modelToUse !== FALLBACK_GROQ_MODEL) {
            return callGroqJson(systemPrompt, userPrompt, {
                ...options,
                model: FALLBACK_GROQ_MODEL
            });
        }
        console.warn(`[BundlerService] Groq request gagal (${err.message}), menggunakan fallback deterministik.`);
        return null;
    }
}

/**
 * Mengekstrak angka anggaran dari pesan pengguna jika disebutkan (mis. "budget 5 juta", "maks 3jt").
 * @param {string} text
 * @returns {number|null}
 */
function parseBudgetFromText(text) {
    if (!text || typeof text !== 'string') return null;
    const lower = text.toLowerCase();

    const jtMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(?:jt|juta)\b/);
    if (jtMatch) {
        const val = parseFloat(jtMatch[1].replace(',', '.'));
        if (!isNaN(val) && val > 0) return Math.round(val * 1000000);
    }

    const rbMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(?:rb|ribu|k)\b/);
    if (rbMatch) {
        const val = parseFloat(rbMatch[1].replace(',', '.'));
        if (!isNaN(val) && val > 0) return Math.round(val * 1000);
    }

    const rpMatch = lower.match(/rp\s*([\d.]+)/);
    if (rpMatch) {
        const val = parseInt(rpMatch[1].replace(/\./g, ''), 10);
        if (!isNaN(val) && val >= 10000) return val;
    }

    return null;
}

/**
 * Fallback deterministik untuk merencanakan slot-filling atau dekomposisi CanonicalProductIdentity
 * ketika Groq API tidak dikonfigurasi atau gagal merespons.
 */
function deterministicPlan(messages = [], context = {}) {
    const combinedText = messages.map(m => m.content || '').join(' ').trim();
    const lower = combinedText.toLowerCase();
    const detectedBudget = context.budget_limit || parseBudgetFromText(combinedText);

    const hasSpecificDomain = /(kamar|kasur|tidur|laptop|pc|kerja|gaming|skincare|wajah|ram|ssd|dapur|meja)/.test(lower);
    const hasScopeOrPreference = /(paket|bundle|set|satuan|minimalis|kulit|berminyak|kering|ddr4|ddr5|queen|king|160x200|180x200|untuk)/.test(lower);

    if (!detectedBudget || !hasSpecificDomain || (!hasScopeOrPreference && messages.length <= 1)) {
        const questions = [];
        const chips = new Set();

        if (!hasSpecificDomain) {
            questions.push('Kategori kebutuhan apa yang ingin dirakit? (misal: perlengkapan kamar tidur, setup laptop kerja, atau rutinitas skincare)');
            chips.add('Setup Kerja & Laptop');
            chips.add('Perlengkapan Kamar Tidur');
            chips.add('Paket Skincare Harian');
        }
        if (!detectedBudget && questions.length < 2) {
            questions.push('Berapa batas anggaran total maksimal yang Anda siapkan?');
            chips.add('Budget Rp 500rb');
            chips.add('Budget Rp 2 juta');
            chips.add('Budget Rp 5 juta');
        }
        if (questions.length < 2 && !hasScopeOrPreference) {
            questions.push('Apakah Anda ingin paket lengkap multi-item atau satu item utama saja?');
            chips.add('Paket Lengkap Multi-Item');
            chips.add('Item Utama Saja');
        }

        return {
            mode: 'CLARIFICATION',
            questions: questions.slice(0, 2),
            quickChips: Array.from(chips).slice(0, 5),
            budget_limit: detectedBudget || null
        };
    }

    // Dekomposisi ke CanonicalProductIdentity berdasarkan domain terdeteksi
    const items = [];
    if (/(kasur|kamar|tidur)/.test(lower)) {
        items.push({
            roleLabel: 'Kasur Utama',
            identity: {
                brand: '',
                model: 'Kasur Springbed',
                category: 'kasur',
                specifications: { size: lower.includes('180') ? '180x200' : '160x200' },
                coreKeywords: ['kasur', 'springbed'],
                bannedTerms: ['angin', 'tiup', 'pompa', 'inflatable'],
                searchQueries: {
                    tier1: `kasur springbed ${lower.includes('180') ? '180x200' : '160x200'}`,
                    tier2: 'kasur springbed'
                }
            },
            referencePrice: Math.round(detectedBudget * 0.75),
            budgetShare: 0.8
        });
        if (lower.includes('paket') || lower.includes('set') || lower.includes('kamar')) {
            items.push({
                roleLabel: 'Bantal Tidur',
                identity: {
                    brand: '',
                    model: 'Bantal Hotel Microfiber',
                    category: 'general',
                    specifications: {},
                    coreKeywords: ['bantal'],
                    bannedTerms: ['sarung'],
                    searchQueries: {
                        tier1: 'bantal tidur microfiber',
                        tier2: 'bantal tidur'
                    }
                },
                referencePrice: Math.round(detectedBudget * 0.15),
                budgetShare: 0.2
            });
        }
    } else if (/(skincare|wajah|kulit)/.test(lower)) {
        items.push({
            roleLabel: 'Facial Wash',
            identity: {
                brand: '',
                model: 'Facial Wash Gentle',
                category: 'skincare',
                specifications: {},
                coreKeywords: ['facial', 'wash'],
                bannedTerms: ['spons', 'bandana'],
                searchQueries: { tier1: 'facial wash gentle cleanser', tier2: 'facial wash' }
            },
            referencePrice: Math.round(detectedBudget * 0.3),
            budgetShare: 0.35
        });
        items.push({
            roleLabel: 'Moisturizer',
            identity: {
                brand: '',
                model: 'Moisturizer Ceramide',
                category: 'skincare',
                specifications: {},
                coreKeywords: ['moisturizer'],
                bannedTerms: ['spatula', 'jar kosong'],
                searchQueries: { tier1: 'moisturizer ceramide gel', tier2: 'moisturizer wajah' }
            },
            referencePrice: Math.round(detectedBudget * 0.4),
            budgetShare: 0.65
        });
    } else {
        // Setup Laptop / Kerja / Umum
        items.push({
            roleLabel: 'Perangkat Utama',
            identity: {
                brand: '',
                model: 'Laptop Kerja SSD',
                category: 'laptop',
                specifications: { ram: '8GB' },
                coreKeywords: ['laptop'],
                bannedTerms: ['tas', 'sleeve', 'charger', 'stand', 'cooler'],
                searchQueries: { tier1: 'laptop ram 8gb ssd', tier2: 'laptop kerja' }
            },
            referencePrice: Math.round(detectedBudget * 0.85),
            budgetShare: 0.88
        });
        if (lower.includes('paket') || lower.includes('setup') || lower.includes('kerja')) {
            items.push({
                roleLabel: 'Mouse Wireless',
                identity: {
                    brand: 'Logitech',
                    model: 'Mouse Wireless Silent',
                    category: 'aksesoris',
                    specifications: {},
                    coreKeywords: ['mouse'],
                    bannedTerms: ['mousepad', 'baterai'],
                    searchQueries: { tier1: 'mouse wireless logitech', tier2: 'mouse wireless' }
                },
                referencePrice: Math.round(detectedBudget * 0.1),
                budgetShare: 0.12
            });
        }
    }

    return {
        mode: 'BUNDLE_SYNTHESIS',
        bundleTitle: `Rekomendasi Paket (${detectedBudget ? `Maks Rp ${detectedBudget.toLocaleString('id-ID')}` : 'Hemat'})`,
        budget_limit: detectedBudget,
        items
    };
}

/**
 * Menyaring kandidat hasil DiscoveryRouter menggunakan aturan Gatekeeper v2 (ADR-13).
 */
function filterCandidatesWithGatekeeper(candidates, itemPlan) {
    const id = itemPlan.identity || {};
    const rawProduct = {
        title: id.searchQueries?.tier1 || `${id.brand || ''} ${id.model || ''}`.trim() || itemPlan.roleLabel,
        price: itemPlan.referencePrice || 0
    };
    const aiData = {
        category: id.category || 'general',
        core_keywords: id.coreKeywords || [],
        banned_terms: id.bannedTerms || []
    };

    return (candidates || []).filter((cand) => {
        if (!cand || !cand.title || !cand.url) return false;
        if (typeof cand.price !== 'number' || cand.price < 100) return false;
        return isCategoryMatch(cand.title, aiData, rawProduct, cand.price);
    });
}

/**
 * Memilih kombinasi item terbaik lintas marketplace agar total harga <= budget_limit (jika ada).
 */
function selectBudgetOptimalCombination(slotsWithCandidates, budgetLimit) {
    const chosen = [];
    let runningTotal = 0;

    for (const slot of slotsWithCandidates) {
        const sorted = [...slot.candidates].sort((a, b) => a.price - b.price);
        if (sorted.length === 0) continue;

        let pick = null;
        if (typeof budgetLimit === 'number' && budgetLimit > 0) {
            const maxAllowedForSlot = Math.max(0, budgetLimit - runningTotal);
            const affordable = sorted.filter(c => c.price <= maxAllowedForSlot);
            if (affordable.length > 0) {
                // Pilih yang paling bernilai (rating tertinggi di bawah batas alokasi, atau terhemat)
                pick = affordable.sort((a, b) => (b.rating || 0) - (a.rating || 0) || a.price - b.price)[0];
            } else {
                pick = sorted[0];
            }
        } else {
            pick = sorted[0];
        }

        runningTotal += pick.price;
        chosen.push({
            roleLabel: slot.roleLabel,
            candidate: pick,
            rationale: `Terpilih dari ${pick.source} (Rp ${pick.price.toLocaleString('id-ID')}) sesuai kriteria ${slot.roleLabel}.`
        });
    }

    // Jika total melebihi budgetLimit, coba substitusi item dengan kandidat lebih murah
    if (typeof budgetLimit === 'number' && budgetLimit > 0 && runningTotal > budgetLimit) {
        for (let i = 0; i < chosen.length && runningTotal > budgetLimit; i++) {
            const slot = slotsWithCandidates[i];
            const cheapest = [...slot.candidates].sort((a, b) => a.price - b.price)[0];
            if (cheapest && cheapest.price < chosen[i].candidate.price) {
                runningTotal -= (chosen[i].candidate.price - cheapest.price);
                chosen[i] = {
                    roleLabel: slot.roleLabel,
                    candidate: cheapest,
                    rationale: `Disesuaikan agar tetap masuk anggaran (Rp ${cheapest.price.toLocaleString('id-ID')}).`
                };
            }
        }
    }

    return { chosen, totalPrice: runningTotal };
}

class BundlerService {
    /**
     * @param {object} deps
     * @param {object} deps.discoveryRouter
     * @param {object} deps.repo
     * @param {Function} [deps.groqCaller]
     */
    constructor({ discoveryRouter, repo, groqCaller = callGroqJson }) {
        this.discoveryRouter = discoveryRouter;
        this.repo = repo;
        this.groqCaller = groqCaller;
    }

    /**
     * Menjalankan alur percakapan Bundler (Klarifikasi atau Rakitan Paket).
     */
    async processChat({ userId, messages = [], context = {} }) {
        const systemPrompt = `Anda adalah AI Conversational Bundler untuk marketplace Indonesia (Shopee, Tokopedia, Lazada, Blibli).
Kembalikan JSON dengan salah satu mode:
1. Jika informasi kategori, preferensi/spek, cakupan satuan vs bundle, atau budget_limit belum lengkap:
{
  "mode": "CLARIFICATION",
  "questions": ["maksimal 2 pertanyaan singkat Bahasa Indonesia"],
  "quickChips": ["opsi klik cepat 1", "opsi 2", "opsi 3"]
}
2. Jika informasi sudah cukup:
{
  "mode": "BUNDLE_SYNTHESIS",
  "bundleTitle": "Judul Paket",
  "budget_limit": 5000000,
  "items": [
    {
      "roleLabel": "Peran Produk",
      "referencePrice": 3500000,
      "identity": {
        "brand": "",
        "model": "",
        "category": "kasur|laptop|ram|smartphone|skincare|fashion|furnitur|general",
        "specifications": {},
        "coreKeywords": ["kata kunci"],
        "bannedTerms": ["aksesoris terlarang"],
        "searchQueries": { "tier1": "kueri utama", "tier2": "kueri fallback" }
      }
    }
  ]
}`;

        const userPrompt = JSON.stringify({ messages, context });
        const aiPlan = await this.groqCaller(systemPrompt, userPrompt);
        const plan = (aiPlan && (aiPlan.mode === 'CLARIFICATION' || aiPlan.mode === 'BUNDLE_SYNTHESIS'))
            ? aiPlan
            : deterministicPlan(messages, context);

        if (plan.mode === 'CLARIFICATION') {
            return {
                mode: 'CLARIFICATION',
                questions: Array.isArray(plan.questions) ? plan.questions.slice(0, 2) : [],
                quickChips: Array.isArray(plan.quickChips) ? plan.quickChips.slice(0, 6) : [],
                bundle: null
            };
        }

        const budgetLimit = typeof plan.budget_limit === 'number'
            ? plan.budget_limit
            : (context.budget_limit || parseBudgetFromText(messages.map(m => m.content || '').join(' ')) || null);

        const slotResults = [];
        for (const itemPlan of (plan.items || [])) {
            const query = itemPlan.identity?.searchQueries?.tier1
                || itemPlan.identity?.model
                || itemPlan.roleLabel;

            const discovery = await this.discoveryRouter.searchAcrossMarketplaces(query);
            let filtered = filterCandidatesWithGatekeeper(discovery.candidates, itemPlan);

            // Coba tier2 jika tier1 tidak menghasilkan kandidat lolos Gatekeeper
            if (filtered.length === 0 && itemPlan.identity?.searchQueries?.tier2) {
                const fallbackDiscovery = await this.discoveryRouter.searchAcrossMarketplaces(
                    itemPlan.identity.searchQueries.tier2
                );
                filtered = filterCandidatesWithGatekeeper(fallbackDiscovery.candidates, itemPlan);
            }

            slotResults.push({
                roleLabel: itemPlan.roleLabel || 'Produk Utama',
                candidates: filtered
            });
        }

        const { chosen, totalPrice } = selectBudgetOptimalCombination(slotResults, budgetLimit);

        const bundleItems = chosen.map(({ roleLabel, candidate, rationale }) => ({
            marketplace: candidate.source || candidate.marketplace || 'tokopedia',
            product_url: candidate.url,
            title: candidate.title,
            price: candidate.price,
            image_url: candidate.imageUrl || null,
            role_label: roleLabel,
            selected_variant: candidate.selectedVariant || null,
            ai_rationale: rationale,
            cart_prep_status: 'PENDING'
        }));

        const savedBundle = await this.repo.saveBundle({
            user_id: userId,
            title: plan.bundleTitle || 'Paket Rekomendasi Belanja',
            prompt_context: messages.map(m => m.content).join(' | ').slice(0, 500),
            budget_limit: budgetLimit,
            items: bundleItems,
            status: 'DRAFT'
        });

        return {
            mode: 'BUNDLE_SYNTHESIS',
            questions: [],
            quickChips: [],
            withinBudget: budgetLimit ? totalPrice <= budgetLimit : true,
            bundle: savedBundle
        };
    }

    /**
     * Mengubah status bundle menjadi READY_FOR_CHECKOUT untuk memicu Assistive Cart Handoff.
     * Zero Auto-Checkout: tidak pernah mengeksekusi transaksi atau checkout otomatis.
     */
    async prepareCart(userId, bundleId) {
        const updated = await this.repo.updateBundleStatus(userId, bundleId, 'READY_FOR_CHECKOUT');
        if (!updated) {
            throw new Error('Bundle tidak ditemukan atau Anda tidak memiliki akses.');
        }
        return updated;
    }
}

module.exports = {
    PRIMARY_GROQ_MODEL,
    FALLBACK_GROQ_MODEL,
    callGroqJson,
    parseBudgetFromText,
    deterministicPlan,
    filterCandidatesWithGatekeeper,
    selectBudgetOptimalCombination,
    BundlerService
};
