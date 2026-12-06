/**
 * extension/shared/variant-review-analyzer.js
 *
 * Modul deterministik (0 panggilan API) untuk menganalisis ulasan multi-bintang
 * berdasarkan varian produk, memetakan klaster keluhan (pain points), serta
 * menyusun ringkasan kelemahan kompetitor untuk Mode Penjual.
 *
 * Pola modul: IIFE UMD-Lite (ADR-02).
 */

(function (root) {
    'use strict';

    const PAIN_POINT_RULES = [
        {
            category: 'tidak_sesuai_spek',
            label: 'Varian / Spesifikasi Tidak Sesuai',
            patterns: [
                'tidak sesuai', 'gak sesuai', 'nggak sesuai', 'beda', 'salah kirim',
                'salah varian', 'salah warna', 'salah ukuran', 'bukan asli', 'kw', 'mismatch', 'kurang lengkap'
            ]
        },
        {
            category: 'cacat_fisik',
            label: 'Cacat Fisik / Barang Rusak',
            patterns: [
                'rusak', 'pecah', 'penyok', 'retak', 'patah', 'lecet', 'robek',
                'cacat', 'bocor', 'mati total', 'tidak nyala', 'ga nyala', 'error', 'bermasalah'
            ]
        },
        {
            category: 'kemasan_pengiriman',
            label: 'Kemasan Tipis / Kendala Pengiriman',
            patterns: [
                'packing', 'kemasan', 'bubble wrap', 'kardus rusak', 'lama kirim',
                'pengiriman lama', 'telat', 'kurir', 'dus penyok', 'hanya plastik'
            ]
        },
        {
            category: 'kualitas_bahan',
            label: 'Kualitas Material / Performa Di Bawah Ekspektasi',
            patterns: [
                'tipis', 'ringkih', 'panas', 'lemot', 'berisik', 'bau', 'ambles',
                'cepat rusak', 'kurang bagus', 'mengecewakan', 'jelek', 'kurang kuat', 'tidak awet'
            ]
        },
        {
            category: 'layanan_garansi',
            label: 'Respon Penjual / Klaim Garansi Sulit',
            patterns: [
                'slow respon', 'tidak dibalas', 'chat tidak dijawab', 'susah klaim',
                'garansi tidak', 'tidak bertanggung jawab', 'retur ditolak', 'komplain'
            ]
        }
    ];

    function normalizeVariantName(rawVariant) {
        if (!rawVariant || typeof rawVariant !== 'string') return 'Varian Umum';
        const cleaned = rawVariant
            .replace(/^(?:variasi|variation|variant|varian)\s*:\s*/i, '')
            .replace(/\s+/g, ' ')
            .trim();
        if (!cleaned || cleaned.length < 1) return 'Varian Umum';
        return cleaned.slice(0, 64);
    }

    function extractVariantFromReviewText(rawText) {
        if (!rawText || typeof rawText !== 'string') return null;
        const m = rawText.match(/(?:variasi|variation|variant)\s*:\s*([^\n|•]+)/i);
        if (m && m[1]) {
            const val = m[1].trim();
            if (val.length >= 1) return normalizeVariantName(val);
        }
        return null;
    }

    function classifyPainPoints(text) {
        const lower = String(text || '').toLowerCase();
        if (!lower) return [];
        const matched = [];
        for (const rule of PAIN_POINT_RULES) {
            if (rule.patterns.some((kw) => lower.includes(kw))) {
                matched.push({ category: rule.category, label: rule.label });
            }
        }
        return matched;
    }

    function normalizeRating(rev) {
        const direct = Number(rev?.starRating ?? rev?.rating);
        if (Number.isFinite(direct) && direct >= 1 && direct <= 5) return Math.round(direct);
        if (rev?.starBucket === '1_star') return 1;
        if (rev?.starBucket === '2_star') return 2;
        return 5;
    }

    /**
     * Menganalisis daftar ulasan menjadi laporan per varian dan klaster keluhan.
     * @param {Array<object>} reviews
     * @returns {object} VariantPainPointReport
     */
    function analyzeReviewsByVariant(reviews) {
        const list = Array.isArray(reviews) ? reviews : [];
        const variantBuckets = new Map();
        const globalPainMap = new Map();
        let lowStarTotal = 0;

        for (let i = 0; i < list.length; i++) {
            const rev = list[i];
            if (!rev || typeof rev !== 'object') continue;
            const text = String(rev.text || '').trim();
            if (!text) continue;

            const starRating = normalizeRating(rev);
            const starBucket = rev.starBucket || (starRating <= 2 ? `${starRating}_star` : 'all');
            const isLowStar = starRating <= 2 || starBucket === '1_star' || starBucket === '2_star';
            if (isLowStar) lowStarTotal += 1;

            const variantName = normalizeVariantName(
                rev.variant || extractVariantFromReviewText(text) || 'Varian Umum'
            );
            const variantKey = variantName.toLowerCase();

            if (!variantBuckets.has(variantKey)) {
                variantBuckets.set(variantKey, {
                    variantName,
                    totalCount: 0,
                    lowStarCount: 0,
                    ratingSum: 0,
                    painMap: new Map(),
                    lowStarSamples: []
                });
            }

            const bucket = variantBuckets.get(variantKey);
            bucket.totalCount += 1;
            bucket.ratingSum += starRating;

            const ref = {
                cmtId: rev.cmtId || null,
                index: rev.index !== undefined ? rev.index : i,
                starRating,
                starBucket,
                textSnippet: text.slice(0, 90)
            };

            if (isLowStar) {
                bucket.lowStarCount += 1;
                if (bucket.lowStarSamples.length < 4) {
                    bucket.lowStarSamples.push(ref);
                }
            }

            const pains = classifyPainPoints(text);
            const shouldRecordPain = isLowStar || starRating <= 3;
            if (shouldRecordPain) {
                const effectivePains = pains.length > 0
                    ? pains
                    : (isLowStar ? [{ category: 'keluhan_umum', label: 'Keluhan Umum Pembeli' }] : []);

                for (const p of effectivePains) {
                    if (!bucket.painMap.has(p.category)) {
                        bucket.painMap.set(p.category, {
                            category: p.category,
                            label: p.label,
                            count: 0,
                            sampleRefs: []
                        });
                    }
                    const pEntry = bucket.painMap.get(p.category);
                    pEntry.count += 1;
                    if (pEntry.sampleRefs.length < 3) pEntry.sampleRefs.push(ref);

                    if (!globalPainMap.has(p.category)) {
                        globalPainMap.set(p.category, {
                            category: p.category,
                            label: p.label,
                            count: 0,
                            affectedVariants: new Set(),
                            sampleRefs: []
                        });
                    }
                    const gEntry = globalPainMap.get(p.category);
                    gEntry.count += 1;
                    gEntry.affectedVariants.add(variantName);
                    if (gEntry.sampleRefs.length < 4) gEntry.sampleRefs.push(ref);
                }
            }
        }

        const variants = Array.from(variantBuckets.values())
            .map((b) => {
                const topPainPoints = Array.from(b.painMap.values())
                    .sort((a, c) => c.count - a.count)
                    .slice(0, 4);
                return {
                    variantName: b.variantName,
                    totalCount: b.totalCount,
                    lowStarCount: b.lowStarCount,
                    lowStarRatePct: b.totalCount > 0 ? Math.round((b.lowStarCount / b.totalCount) * 100) : 0,
                    avgRating: b.totalCount > 0 ? Math.round((b.ratingSum / b.totalCount) * 10) / 10 : 0,
                    topPainPoints,
                    lowStarSamples: b.lowStarSamples
                };
            })
            .sort((a, b) => (b.lowStarCount - a.lowStarCount) || (b.totalCount - a.totalCount));

        const competitorWeaknesses = Array.from(globalPainMap.values())
            .map((g) => ({
                category: g.category,
                label: g.label,
                count: g.count,
                affectedVariants: Array.from(g.affectedVariants),
                sampleRefs: g.sampleRefs
            }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 5);

        return {
            totalReviews: list.length,
            lowStarTotal,
            variants,
            competitorWeaknesses
        };
    }

    function buildCompetitorWeaknessSummary(analysis) {
        if (!analysis || !Array.isArray(analysis.competitorWeaknesses) || analysis.competitorWeaknesses.length === 0) {
            return {
                hasWeaknesses: false,
                headline: 'Belum ditemukan pola keluhan bintang 1-2 yang dominan pada sampel ulasan.',
                items: []
            };
        }
        const top = analysis.competitorWeaknesses[0];
        return {
            hasWeaknesses: true,
            headline: `Keluhan paling sering: ${top.label} (${top.count} sebutan pada sampel bintang rendah).`,
            items: analysis.competitorWeaknesses
        };
    }

    const api = {
        PAIN_POINT_RULES,
        normalizeVariantName,
        extractVariantFromReviewText,
        classifyPainPoints,
        analyzeReviewsByVariant,
        buildCompetitorWeaknessSummary
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
    const _win = typeof window !== 'undefined' ? window : root;
    if (_win) {
        _win.VariantReviewAnalyzer = api;
    }
})(typeof globalThis !== 'undefined' ? globalThis : this);
