/**
 * test/dual-llm-client.test.js
 *
 * Unit test suite untuk Dual-LLM AIClient (Groq + Gemini Bidirectional Failover)
 * dan Exa Deep-Lite Warranty Grounding (CR-20261204 / ADR-19):
 * 1. understandProduct() dan summarizeReviews() memanggil Groq sebagai primary, failover ke Gemini.
 * 2. evaluateDeals() memanggil Gemini sebagai primary (gemini-2.5-flash), failover ke Groq, lalu fallback deterministik.
 * 3. ExaProvider.verifyWarranty() memakai type: "deep-lite", mematuhi batas outputSchema (<= 10 props, <= 2 nesting, items pada array), dan mengembalikan output.grounding.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert');
const { AIClient } = require('../extension/shared/ai-client.js');
const { ExaProvider } = require('../extension/shared/providers/exa-provider.js');

describe('Dual-LLM AIClient (Groq + Gemini) & Exa Deep-Lite Warranty', () => {
    it('understandProduct harus memanggil Groq terlebih dahulu dan failover ke Gemini saat Groq 429', async () => {
        const calls = [];
        const mockFetch = async (url) => {
            calls.push(url);
            if (url.includes('api.groq.com')) {
                return { ok: false, status: 429, statusText: 'Too Many Requests', text: async () => 'rate limit' };
            }
            if (url.includes('generativelanguage.googleapis.com')) {
                return {
                    ok: true,
                    json: async () => ({
                        candidates: [
                            {
                                content: {
                                    parts: [
                                        {
                                            text: JSON.stringify({
                                                clean_query: 'ASUS Vivobook 14 A1404ZA',
                                                brand: 'ASUS',
                                                category: 'Laptop',
                                                core_keywords: ['laptop', 'vivobook'],
                                                banned_terms: ['tas', 'sleeve'],
                                                core_specs: ['i3-1215U', '8GB']
                                            })
                                        }
                                    ]
                                }
                            }
                        ]
                    })
                };
            }
            throw new Error(`Unexpected URL: ${url}`);
        };

        const ai = new AIClient({ fetchFn: mockFetch });
        const result = await ai.understandProduct(
            { title: 'ASUS Vivobook 14 A1404ZA i3 8GB', description: 'Laptop resmi' },
            { groqKey: 'test-groq-key', geminiKey: 'test-gemini-key' }
        );

        assert.strictEqual(calls.length, 2);
        assert.ok(calls[0].includes('api.groq.com'));
        assert.ok(calls[1].includes('generativelanguage.googleapis.com'));
        assert.strictEqual(result.clean_query, 'ASUS Vivobook 14 A1404ZA');
        assert.strictEqual(result.brand, 'ASUS');
    });

    it('evaluateDeals harus memanggil Gemini (responseMimeType application/json) dan failover ke Groq jika Gemini gagal', async () => {
        const calls = [];
        let capturedGeminiBody = null;

        const mockFetch = async (url, init) => {
            calls.push(url);
            if (url.includes('generativelanguage.googleapis.com')) {
                capturedGeminiBody = JSON.parse(init.body);
                return { ok: false, status: 503, statusText: 'Service Unavailable', text: async () => 'unavailable' };
            }
            if (url.includes('api.groq.com')) {
                return {
                    ok: true,
                    json: async () => ({
                        choices: [
                            {
                                message: {
                                    content: JSON.stringify({
                                        best_value: {
                                            title: 'ASUS Vivobook 14 A1404ZA',
                                            url: 'https://www.tokopedia.com/asus/vivobook-14',
                                            price: 6300000,
                                            spec_status: 'EXACT',
                                            reason: 'Garansi resmi dua tahun dan harga kompetitif'
                                        },
                                        cheapest: null,
                                        others: []
                                    })
                                }
                            }
                        ]
                    })
                };
            }
            throw new Error(`Unexpected URL: ${url}`);
        };

        const ai = new AIClient({ fetchFn: mockFetch });
        const evalRes = await ai.evaluateDeals(
            { title: 'ASUS Vivobook 14', price: 6500000 },
            [{ title: 'ASUS Vivobook 14 A1404ZA', url: 'https://www.tokopedia.com/asus/vivobook-14', price: 6300000 }],
            { category: 'Laptop' },
            { geminiKey: 'test-gemini-key', groqKey: 'test-groq-key' }
        );

        assert.strictEqual(calls.length, 2);
        assert.ok(calls[0].includes('generativelanguage.googleapis.com'));
        assert.strictEqual(capturedGeminiBody.generationConfig.responseMimeType, 'application/json');
        assert.ok(calls[1].includes('api.groq.com'));
        assert.strictEqual(evalRes.best_value.price, 6300000);
    });

    it('evaluateDeals harus jatuh ke fallback deterministik saat Gemini dan Groq sama-sama offline/kosong', async () => {
        const ai = new AIClient({
            fetchFn: async () => ({ ok: false, status: 503, statusText: 'Down', text: async () => 'down' })
        });

        const res = await ai.evaluateDeals(
            { title: 'ASUS Vivobook 14', price: 6500000 },
            [
                { title: 'Vivobook 14 A', url: 'https://tokopedia.com/a/1', price: 6200000, imageUrl: 'https://img.test/1.jpg' },
                { title: 'Vivobook 14 B', url: 'https://lazada.co.id/products/b-i1-s2.html', price: 6100000 }
            ],
            null,
            { groqKey: 'k1', geminiKey: 'k2' }
        );

        assert.strictEqual(res.fallbackUsed, 'deterministic');
        assert.ok(res.best_value);
        assert.strictEqual(res.cheapest.price, 6100000);
    });

    it('ExaProvider.verifyWarranty harus memakai type deep-lite dengan outputSchema valid (<=10 props) dan grounding', async () => {
        let capturedPayload = null;
        let capturedAuth = null;

        const exa = new ExaProvider({
            apiKey: 'test-exa-key',
            fetchFn: async (url, init) => {
                capturedAuth = init.headers.Authorization;
                capturedPayload = JSON.parse(init.body);
                return {
                    ok: true,
                    json: async () => ({
                        requestId: 'req-deep-1',
                        results: [{ title: 'ASUS Indonesia Warranty', url: 'https://www.asus.com/id/support/warranty' }],
                        output: {
                            content: {
                                brand: 'ASUS',
                                hasOfficialWarranty: true,
                                warrantyPeriod: '2 Tahun Resmi',
                                warrantyType: 'Garansi Resmi ASUS Indonesia',
                                claimRequirements: ['Invoice pembelian', 'Kartu garansi'],
                                summary: 'Dilindungi garansi resmi ASUS Indonesia 2 tahun.'
                            },
                            grounding: [
                                {
                                    field: 'warrantyPeriod',
                                    citations: [{ title: 'ASUS Indonesia Warranty', url: 'https://www.asus.com/id/support/warranty' }],
                                    confidence: 'high'
                                }
                            ]
                        }
                    })
                };
            }
        });

        const res = await exa.verifyWarranty({ brand: 'ASUS', model: 'Vivobook 14 A1404ZA', title: 'Laptop ASUS' });
        assert.strictEqual(capturedAuth, 'Bearer test-exa-key');
        assert.strictEqual(capturedPayload.type, 'deep-lite');

        const schemaProps = Object.keys(capturedPayload.outputSchema.properties || {});
        assert.ok(schemaProps.length <= 10, `Total properti outputSchema wajib <= 10 (aktual: ${schemaProps.length})`);
        assert.ok(capturedPayload.outputSchema.properties.claimRequirements.items, 'Array wajib mendefinisikan items');

        assert.strictEqual(res.content.hasOfficialWarranty, true);
        assert.strictEqual(res.grounding.length, 1);
        assert.strictEqual(res.grounding[0].field, 'warrantyPeriod');
    });

    it('ExaProvider.searchDeep harus memakai type deep-lite dengan outputSchema <= 10 properti dan mengekstrak priceIdr/shopName/rating', async () => {
        let capturedBody = null;
        const exa = new ExaProvider({
            apiKey: 'test-exa-key',
            fetchFn: async (url, init) => {
                capturedBody = JSON.parse(init.body);
                return {
                    ok: true,
                    json: async () => ({
                        results: [
                            {
                                title: 'ASUS Vivobook 14 A1404ZA',
                                url: 'https://www.tokopedia.com/asus-official/asus-vivobook-14-a1404za',
                                image: 'https://images.tokopedia.net/img/asus.jpg',
                                text: 'Laptop ASUS Vivobook 14 harga Rp 6.399.000'
                            }
                        ],
                        output: {
                            content: {
                                products: [
                                    {
                                        title: 'ASUS Vivobook 14 A1404ZA i3 8GB 512GB',
                                        url: 'https://www.tokopedia.com/asus-official/asus-vivobook-14-a1404za',
                                        priceIdr: 6399000,
                                        shopName: 'ASUS Official Store',
                                        rating: 4.9,
                                        marketplace: 'tokopedia'
                                    }
                                ]
                            },
                            grounding: [
                                { field: 'products[0].priceIdr', citations: [{ title: 'ASUS Official', url: 'https://www.tokopedia.com/asus-official/asus-vivobook-14-a1404za' }], confidence: 'high' }
                            ]
                        }
                    })
                };
            }
        });

        const res = await exa.searchDeep(
            { brand: 'ASUS', model: 'Vivobook 14 A1404ZA', category: 'laptop', title: 'ASUS Vivobook 14 A1404ZA' },
            { rawProduct: { title: 'ASUS Vivobook 14 A1404ZA', price: 6500000 } }
        );

        assert.strictEqual(capturedBody.type, 'deep-lite');
        const rootProps = Object.keys(capturedBody.outputSchema.properties || {});
        const itemProps = Object.keys(capturedBody.outputSchema.properties.products.items.properties || {});
        assert.ok(rootProps.length + itemProps.length <= 10, 'Total properti outputSchema harus <= 10');
        assert.strictEqual(res.length, 1);
        assert.strictEqual(res[0].price, 6399000);
        assert.strictEqual(res[0].shopName, 'ASUS Official Store');
        assert.strictEqual(res[0].rating, 4.9);
        assert.strictEqual(res[0].imageUrl, 'https://images.tokopedia.net/img/asus.jpg');
    });

    it('understandProduct harus mengirim specifications dan membersihkan klausa bonus dari clean_query', async () => {
        let capturedPrompt = null;
        const ai = new AIClient({
            fetchFn: async (url, init) => {
                capturedPrompt = JSON.parse(init.body).messages[0].content;
                return {
                    ok: true,
                    json: async () => ({
                        choices: [{
                            message: {
                                content: JSON.stringify({
                                    clean_query: 'Central Kasur Springbed Deluxe 160x200 Bonus 2 Bantal',
                                    brand: 'Central',
                                    model: 'Deluxe',
                                    category: 'Kasur Springbed',
                                    core_keywords: ['kasur', 'springbed'],
                                    banned_terms: ['angin', 'tiup'],
                                    core_specs: ['160x200']
                                })
                            }
                        }]
                    })
                };
            }
        });

        const res = await ai.understandProduct(
            { title: 'PROMO COD Kasur Springbed Central Deluxe 160x200 Bonus 2 Bantal', specifications: { Ukuran: '160x200' } },
            { groqKey: 'test-groq-key' }
        );

        assert.ok(capturedPrompt.includes('No evidence = no claim'));
        assert.ok(capturedPrompt.includes('160x200'));
        assert.strictEqual(res.clean_query.toLowerCase().includes('bantal'), false);
        assert.strictEqual(res.model, 'Deluxe');
    });

    it('AIClient harus memakai gemini-3.5-flash-lite sebagai default Gemini dan fallback ke gemini-2.5-flash saat HTTP 404', async () => {
        const calledUrls = [];
        const ai = new AIClient({
            fetchFn: async (url) => {
                calledUrls.push(url);
                if (url.includes('gemini-3.5-flash-lite')) {
                    return { ok: false, status: 404, statusText: 'Not Found', text: async () => 'model not found' };
                }
                if (url.includes('gemini-2.5-flash')) {
                    return {
                        ok: true,
                        json: async () => ({
                            candidates: [{ content: { parts: [{ text: JSON.stringify({ best_value: null, cheapest: null, others: [] }) }] } }]
                        })
                    };
                }
                throw new Error(`Unexpected URL: ${url}`);
            }
        });

        assert.strictEqual(ai.geminiModel, 'gemini-3.5-flash-lite');
        const out = await ai.requestGeminiJson('test prompt', 'test-gemini-key');
        assert.strictEqual(calledUrls.length, 2);
        assert.ok(calledUrls[0].includes('gemini-3.5-flash-lite'));
        assert.ok(calledUrls[1].includes('gemini-2.5-flash'));
        assert.deepStrictEqual(out.others, []);
    });

    it('ExaProvider.extractPriceExtended dan searchDeep(partitioned) harus mendukung rb/jt, excludeDomains, dan partisi x2', async () => {
        const capturedPayloads = [];
        const exa = new ExaProvider({
            apiKey: 'test-exa-key',
            fetchFn: async (url, init) => {
                const body = JSON.parse(init.body);
                capturedPayloads.push(body);
                const isFirst = body.includeDomains.includes('tokopedia.com');
                return {
                    ok: true,
                    json: async () => ({
                        results: [],
                        output: {
                            content: {
                                products: isFirst
                                    ? [{ title: 'ASUS Vivobook 14 A1404ZA', url: 'https://www.tokopedia.com/asus/vivobook-14', priceIdr: 6399000, marketplace: 'tokopedia' }]
                                    : [{ title: 'ASUS Vivobook 14 Lazada', url: 'https://www.lazada.co.id/products/vivobook-14-i1-s2.html', priceIdr: 6450000, marketplace: 'lazada' }]
                            },
                            grounding: []
                        }
                    })
                };
            }
        });

        assert.strictEqual(exa.extractPriceExtended('Harga Rp 2,79jt cash', 2799000), 2790000);
        assert.strictEqual(exa.extractPriceExtended('Mulai Rp 950rb', 950000), 950000);
        assert.strictEqual(exa.extractPriceExtended('{"offered":"2799000"}', 2799000), 2799000);
        assert.strictEqual(exa.extractPriceExtended('Cicilan Rp 250.000/bln atau Rp 2.799.000', 2799000), 2799000);

        const res = await exa.searchDeep(
            { brand: 'ASUS', model: 'A1404ZA', category: 'Laptop', title: 'ASUS Vivobook 14 A1404ZA' },
            { partitioned: true, rawProduct: { title: 'ASUS Vivobook 14 A1404ZA', price: 6499000 } }
        );

        assert.strictEqual(capturedPayloads.length, 2);
        assert.deepStrictEqual(capturedPayloads[0].includeDomains, ['tokopedia.com', 'blibli.com']);
        assert.ok(capturedPayloads[0].excludeDomains.includes('siplah.blibli.com'));
        assert.deepStrictEqual(capturedPayloads[1].includeDomains, ['lazada.co.id', 'shopee.co.id']);
        assert.ok(capturedPayloads[1].excludeDomains.includes('sv.shopee.co.id'));
        assert.strictEqual(res.length, 2);
    });
});
