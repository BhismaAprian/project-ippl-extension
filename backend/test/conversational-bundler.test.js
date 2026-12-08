/**
 * backend/test/conversational-bundler.test.js (Task T6.4)
 *
 * Menguji:
 * 1. Dynamic Slot-Filling (maksimal 2 pertanyaan singkat + quickChips)
 * 2. Bundle Synthesis dengan penyaringan Gatekeeper (menolak aksesoris nyasar seperti sprei/tas)
 * 3. Pemilihan kombinasi terbaik dalam batas budget_limit
 * 4. Transisi status DRAFT -> READY_FOR_CHECKOUT via POST /api/bundles/:id/prepare-cart
 */

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert');
const { InMemoryStore, createDataRepository } = require('../src/lib/supabase.js');
const { createApp } = require('../src/server.js');
const { filterCandidatesWithGatekeeper } = require('../src/services/bundler-service.js');

describe('Task T6.4 — AI Conversational Bundler & Assistive Cart Test Suite', () => {
    it('Gatekeeper harus menolak aksesoris nyasar (sprei, tas) saat menyaring kandidat bundler', () => {
        const candidates = [
            {
                source: 'tokopedia',
                title: 'Promo Murah Sprei Kasur Springbed 160x200',
                price: 150000,
                url: 'https://www.tokopedia.com/a/sprei'
            },
            {
                source: 'lazada',
                title: 'Kasur Springbed Central Deluxe 160x200',
                price: 3100000,
                url: 'https://www.lazada.co.id/p/kasur-central.html'
            }
        ];

        const filtered = filterCandidatesWithGatekeeper(candidates, {
            roleLabel: 'Kasur Utama',
            referencePrice: 3500000,
            identity: {
                category: 'kasur',
                coreKeywords: ['kasur', 'springbed'],
                bannedTerms: ['angin', 'tiup', 'pompa'],
                searchQueries: { tier1: 'Kasur Springbed 160x200' }
            }
        });

        assert.strictEqual(filtered.length, 1);
        assert.strictEqual(filtered[0].title, 'Kasur Springbed Central Deluxe 160x200');
    });

    describe('Assistant Chat & Prepare-Cart Endpoints', () => {
        let server = null;
        let baseUrl = '';
        const store = new InMemoryStore();
        const repo = createDataRepository({ memoryStore: store });

        const mockDiscoveryRouter = {
            searchAcrossMarketplaces: async (query) => {
                const q = query.toLowerCase();
                if (q.includes('kasur')) {
                    return {
                        candidates: [
                            {
                                source: 'tokopedia',
                                title: 'Sprei Kasur Springbed 160x200 Polos',
                                price: 140000,
                                rating: 4.9,
                                url: 'https://www.tokopedia.com/toko/sprei-polos',
                                imageUrl: 'https://img.example.com/sprei.jpg'
                            },
                            {
                                source: 'tokopedia',
                                title: 'Kasur Springbed Comforta 160x200',
                                price: 3200000,
                                rating: 4.8,
                                url: 'https://www.tokopedia.com/toko/kasur-comforta',
                                imageUrl: 'https://img.example.com/kasur1.jpg'
                            },
                            {
                                source: 'blibli',
                                title: 'Kasur Springbed InTheBox 160x200',
                                price: 2900000,
                                rating: 4.9,
                                url: 'https://www.blibli.com/p/kasur-inthebox/1',
                                imageUrl: 'https://img.example.com/kasur2.jpg'
                            }
                        ]
                    };
                }
                if (q.includes('bantal')) {
                    return {
                        candidates: [
                            {
                                source: 'lazada',
                                title: 'Bantal Tidur Microfiber Hotel Empuk',
                                price: 120000,
                                rating: 4.8,
                                url: 'https://www.lazada.co.id/products/bantal-hotel.html',
                                imageUrl: 'https://img.example.com/bantal.jpg'
                            }
                        ]
                    };
                }
                return { candidates: [] };
            }
        };

        before(async () => {
            const app = createApp({
                repo,
                discoveryRouter: mockDiscoveryRouter,
                verifyToken: async (token) => (token === 'valid-jwt' ? { id: 'user-bundle-1', email: 'b@example.com' } : null),
                groqCaller: async (_sys, userPrompt) => {
                    const parsed = JSON.parse(userPrompt);
                    const lastMsg = parsed.messages[parsed.messages.length - 1]?.content || '';
                    if (!lastMsg.toLowerCase().includes('juta')) {
                        return {
                            mode: 'CLARIFICATION',
                            questions: [
                                'Berapa anggaran total maksimal Anda?',
                                'Apakah ukuran kasur yang dicari 160x200?'
                            ],
                            quickChips: ['Budget 3,5 Juta', 'Ukuran 160x200']
                        };
                    }
                    return {
                        mode: 'BUNDLE_SYNTHESIS',
                        bundleTitle: 'Paket Kamar Tidur Nyaman',
                        budget_limit: 3500000,
                        items: [
                            {
                                roleLabel: 'Kasur Utama',
                                referencePrice: 3000000,
                                identity: {
                                    category: 'kasur',
                                    coreKeywords: ['kasur', 'springbed'],
                                    bannedTerms: ['angin', 'tiup'],
                                    searchQueries: { tier1: 'kasur springbed 160x200' }
                                }
                            },
                            {
                                roleLabel: 'Bantal Tidur',
                                referencePrice: 150000,
                                identity: {
                                    category: 'general',
                                    coreKeywords: ['bantal'],
                                    bannedTerms: ['sarung'],
                                    searchQueries: { tier1: 'bantal tidur microfiber' }
                                }
                            }
                        ]
                    };
                }
            });

            await new Promise((resolve) => {
                server = app.listen(0, '127.0.0.1', () => {
                    baseUrl = `http://127.0.0.1:${server.address().port}`;
                    resolve();
                });
            });
        });

        after(async () => {
            if (server) await new Promise((resolve) => server.close(resolve));
        });

        it('Fase Klarifikasi harus mengembalikan maksimal 2 pertanyaan dan quickChips', async () => {
            const res = await fetch(`${baseUrl}/api/assistant/chat`, {
                method: 'POST',
                headers: {
                    'Authorization': 'Bearer valid-jwt',
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    messages: [{ role: 'user', content: 'Mau beli kasur dong' }]
                })
            });

            assert.strictEqual(res.status, 200);
            const data = await res.json();
            assert.strictEqual(data.mode, 'CLARIFICATION');
            assert.ok(data.questions.length >= 1 && data.questions.length <= 2);
            assert.ok(Array.isArray(data.quickChips) && data.quickChips.length >= 1);
        });

        it('Fase Synthesis harus menyusun bundle <= budget_limit tanpa sprei nyasar dan mendukung prepare-cart', async () => {
            const chatRes = await fetch(`${baseUrl}/api/assistant/chat`, {
                method: 'POST',
                headers: {
                    'Authorization': 'Bearer valid-jwt',
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    messages: [
                        { role: 'user', content: 'Mau beli paket kasur dan bantal 160x200 budget 3,5 juta' }
                    ]
                })
            });

            assert.strictEqual(chatRes.status, 200);
            const chatData = await chatRes.json();
            assert.strictEqual(chatData.mode, 'BUNDLE_SYNTHESIS');
            assert.ok(chatData.bundle.id);
            assert.strictEqual(chatData.bundle.status, 'DRAFT');
            assert.strictEqual(chatData.bundle.items.length, 2);
            assert.ok(chatData.bundle.total_estimated_price <= 3500000, 'Total paket wajib <= 3.500.000');
            assert.ok(!chatData.bundle.items.some(i => i.title.toLowerCase().includes('sprei')), 'Sprei nyasar wajib ditolak');

            const prepRes = await fetch(`${baseUrl}/api/bundles/${chatData.bundle.id}/prepare-cart`, {
                method: 'POST',
                headers: { 'Authorization': 'Bearer valid-jwt' }
            });
            assert.strictEqual(prepRes.status, 200);
            const prepData = await prepRes.json();
            assert.strictEqual(prepData.bundle.status, 'READY_FOR_CHECKOUT');
        });
    });
});
