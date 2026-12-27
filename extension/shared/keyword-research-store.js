/**
 * extension/shared/keyword-research-store.js
 *
 * Penyimpanan lokal, analitik Market Size, Skor Peluang (0-100), engine 2 diagram batang (8-10 batang),
 * filter klik-batang, pengecualian produk (excludedIds), ekspor CSV 16 kolom, & generator Prompt AI.
 * Menggunakan chrome.storage.local ('si_keyword_research_v1' & 'si_seller_keyword_research_v1').
 * Pola UMD-Lite IIFE (ADR-02), Zero PII & Zero Login (NFR-15).
 */

(function (root) {
    'use strict';

    const STORAGE_KEY = 'si_keyword_research_v1';
    const SELLER_STORAGE_KEY = 'si_seller_keyword_research_v1';
    const HISTORY_STORAGE_KEY = 'si_keyword_history_v1';
    const MAX_SESSIONS = 25;
    const MAX_ITEMS_PER_SESSION = 400;
    const MAX_SNAPSHOTS_PER_KEY = 20;
    const MAX_HISTORY_TOP_ITEMS = 30;
    const DEDUP_WINDOW_MS = 5 * 60 * 1000;

    const CSV_COLUMNS = [
        'keyword',
        'nama',
        'toko',
        'lokasi',
        'harga',
        'harga_coret',
        'terjual_30_hari',
        'total_terjual',
        'total_dibulatkan',
        'omzet_30_hari',
        'rata_rata_omzet_per_bulan',
        'rating',
        'jumlah_ulasan',
        'umur_listing_bulan',
        'tanggal_tayang',
        'link'
    ];

    function normalizeKeyword(keyword) {
        return String(keyword || '').replace(/\s+/g, ' ').trim();
    }

    function buildSessionId(marketplace, keyword) {
        const mkt = String(marketplace || 'shopee').trim().toLowerCase() || 'shopee';
        const kw = normalizeKeyword(keyword).toLowerCase() || 'pencarian';
        return `${mkt}::${kw}`;
    }

    function parseSoldNumber(soldRaw) {
        if (typeof soldRaw === 'number' && Number.isFinite(soldRaw)) {
            return Math.max(0, Math.round(soldRaw));
        }
        const s = String(soldRaw || '').toLowerCase().replace(/\s+/g, ' ').trim();
        if (!s) return 0;

        const m = s.match(/(?:terjual|dibeli|sold)?\s*[:.]?\s*([\d.,]+)\s*(rb|k|jt|m)?\+?/i);
        if (!m || !m[1]) return 0;
        const unit = (m[2] || '').toLowerCase();
        let cleaned = String(m[1]).trim();
        if (unit) {
            if (cleaned.includes(',') && cleaned.includes('.')) {
                cleaned = cleaned.replace(/,/g, '');
            } else if (cleaned.includes(',')) {
                cleaned = cleaned.replace(',', '.');
            } else if (/^\d+\.\d{3}$/.test(cleaned)) {
                cleaned = cleaned.replace(/\./g, '');
            }
            const num = parseFloat(cleaned);
            if (!Number.isFinite(num) || num < 0) return 0;
            let mult = 1;
            if (unit === 'rb' || unit === 'k') mult = 1000;
            else if (unit === 'jt' || unit === 'm') mult = 1000000;
            return Math.max(0, Math.round(num * mult));
        }

        const digits = cleaned.replace(/[^\d]/g, '');
        if (!digits) return 0;
        const val = parseInt(digits, 10);
        return Number.isFinite(val) && val > 0 ? val : 0;
    }

    /**
     * Memperkirakan umur listing dalam bulan.
     * Prioritas 1: `listingAgeMonths` aktual dari `ctime` Shopee (`ageDataSource: 'exact_ctime'`).
     * Prioritas 2: Tabel heuristik terpadu yang identik dengan `web/src/lib/market-analytics.ts`.
     */
    function estimateListingAgeMonths(item) {
        const explicit = Number(item?.listingAgeMonths);
        if (Number.isFinite(explicit) && explicit > 0) {
            return parseFloat(explicit.toFixed(1));
        }
        const sold = parseSoldNumber(item?.soldCount ?? item?.sold);
        if (sold >= 10000) return 24;
        if (sold >= 3500) return 18;
        if (sold >= 1500) return 14;
        if (sold >= 700) return 10;
        if (sold >= 300) return 7;
        if (sold >= 120) return 4.5;
        if (sold >= 50) return 3;
        if (sold >= 20) return 2;
        return 1;
    }

    function computeListedDateIso(ageMonths, nowMs = Date.now()) {
        const msBack = Math.round((Number(ageMonths) || 1) * 30 * 24 * 60 * 60 * 1000);
        const dt = new Date(nowMs - msBack);
        return dt.toISOString().slice(0, 10);
    }

    function computeMonthlySold(item) {
        const explicit = Number(item?.monthlySoldEst);
        if (Number.isFinite(explicit) && explicit >= 0) {
            return Math.round(explicit);
        }
        const soldTotal = parseSoldNumber(item?.soldCount ?? item?.sold);
        if (soldTotal <= 0) return 0;
        const ageM = Math.max(1, estimateListingAgeMonths(item));
        return Math.max(1, Math.round(soldTotal / ageM));
    }

    function getActiveItems(items = [], excludedIds = []) {
        const list = Array.isArray(items) ? items : [];
        const exSet = new Set(Array.isArray(excludedIds) ? excludedIds : []);
        if (exSet.size === 0) return list;
        return list.filter((it) => it && it.url && !exSet.has(it.url));
    }

    function normalizeItem(rawItem, marketplace, nowMs = Date.now()) {
        if (!rawItem || !rawItem.url) return null;
        const price = Number(rawItem.price);
        if (!Number.isFinite(price) || price < 100) return null;

        const normPrice = Math.round(price);
        const pMin = Number(rawItem.priceMin);
        const pMax = Number(rawItem.priceMax);
        const origP = Number(rawItem.originalPrice);
        const ratingNum = Number(rawItem.rating);
        const soldTotal = parseSoldNumber(rawItem.soldCount ?? rawItem.sold);
        const ageMonths = estimateListingAgeMonths({ ...rawItem, soldCount: soldTotal });
        const monthlySoldEst = computeMonthlySold({ ...rawItem, soldCount: soldTotal, listingAgeMonths: ageMonths });
        const monthlyRevenueEst = normPrice * monthlySoldEst;
        const revCountRaw = Number(rawItem.reviewCount);
        const reviewCount = Number.isFinite(revCountRaw) && revCountRaw >= 0
            ? Math.round(revCountRaw)
            : (soldTotal > 0 ? Math.max(1, Math.round(soldTotal * 0.35)) : 0);
        const likesRaw = Number(rawItem.likesCount);
        const likesCount = Number.isFinite(likesRaw) && likesRaw >= 0 ? Math.round(likesRaw) : 0;
        const soldText = rawItem.soldText || (typeof rawItem.sold === 'string' ? rawItem.sold : null);
        const soldDataSource = rawItem.soldDataSource === 'exact_json' ? 'exact_json' : 'dom_estimated';
        const ageDataSource = rawItem.ageDataSource === 'exact_ctime' ? 'exact_ctime' : 'estimated_tier';
        const soldRounded = soldDataSource === 'exact_json'
            ? false
            : Boolean(rawItem.soldRounded || /\+|rb|k|jt/i.test(String(soldText || rawItem.sold || '')));

        return {
            url: String(rawItem.url).trim(),
            title: String(rawItem.title || 'Produk').trim(),
            price: normPrice,
            priceMin: Number.isFinite(pMin) && pMin >= 100 ? Math.round(pMin) : normPrice,
            priceMax: Number.isFinite(pMax) && pMax >= 100 ? Math.round(pMax) : normPrice,
            hasPriceRange: Boolean(rawItem.hasPriceRange && Number.isFinite(pMin) && Number.isFinite(pMax) && pMax > pMin),
            originalPrice: Number.isFinite(origP) && origP > normPrice ? Math.round(origP) : null,
            rating: Number.isFinite(ratingNum) && ratingNum > 0 && ratingNum <= 5 ? parseFloat(ratingNum.toFixed(1)) : null,
            reviewCount,
            likesCount,
            soldCount: soldTotal,
            soldText: soldText || null,
            soldRounded,
            soldDataSource,
            ageDataSource,
            sold: rawItem.sold || (soldTotal > 0 ? `${soldTotal} terjual` : null),
            monthlySoldEst,
            monthlyRevenueEst,
            listingAgeMonths: ageMonths,
            listedDate: rawItem.listedDate || computeListedDateIso(ageMonths, nowMs),
            location: rawItem.location || null,
            shopName: rawItem.shopName || null,
            isOfficial: Boolean(rawItem.isOfficial),
            imageUrl: rawItem.imageUrl || '',
            marketplace: rawItem.marketplace || marketplace || 'shopee'
        };
    }

    function computeMarketSummary(items = [], excludedIds = []) {
        const list = getActiveItems(items, excludedIds);
        const prices = list
            .map((it) => Number(it?.price))
            .filter((p) => Number.isFinite(p) && p >= 100)
            .sort((a, b) => a - b);

        const totalProducts = list.length;
        const minPrice = prices.length > 0 ? prices[0] : 0;
        const maxPrice = prices.length > 0 ? prices[prices.length - 1] : 0;
        let medianPrice = 0;
        if (prices.length > 0) {
            const mid = Math.floor(prices.length / 2);
            medianPrice = prices.length % 2 === 0
                ? Math.round((prices[mid - 1] + prices[mid]) / 2)
                : prices[mid];
        }

        const officialCount = list.filter((it) => Boolean(it?.isOfficial)).length;
        const officialRatioPct = totalProducts > 0 ? Math.round((officialCount / totalProducts) * 100) : 0;

        const ratings = list
            .map((it) => Number(it?.rating))
            .filter((r) => Number.isFinite(r) && r > 0 && r <= 5);
        const avgRating = ratings.length > 0
            ? parseFloat((ratings.reduce((acc, r) => acc + r, 0) / ratings.length).toFixed(1))
            : null;

        return {
            totalProducts,
            minPrice,
            maxPrice,
            medianPrice,
            officialCount,
            officialRatioPct,
            avgRating
        };
    }

    /**
     * Menghitung Skor Peluang Pasar (0-100), 4 Sub-Kartu Indikator, & 6 Kotak Ringkasan.
     * Otomatis mengecualikan produk yang terdaftar di excludedIds.
     */
    function computeMarketOpportunity(items = [], excludedIds = []) {
        const allList = Array.isArray(items) ? items : [];
        const list = getActiveItems(allList, excludedIds);
        const base = computeMarketSummary(list);
        const total = list.length;
        const excludedCount = Math.max(0, allList.length - total);

        if (total === 0) {
            return {
                score: 0,
                categoryLabel: 'Belum Ada Data',
                activeCount: 0,
                excludedCount,
                subCards: [],
                summary6: {
                    totalProducts: 0,
                    minPrice: 0,
                    maxPrice: 0,
                    medianPrice: 0,
                    marketSizeEst30d: 0,
                    avgRevenueEst30d: 0,
                    monthlySoldEst: 0,
                    ageRangeLabel: '-'
                }
            };
        }

        let marketSizeEst30d = 0;
        let monthlySoldEst = 0;
        const shopRevenue = new Map();
        let newListingCount = 0;
        let newListingRev = 0;
        const agesMonths = [];

        for (const it of list) {
            const price = Number(it?.price) || 0;
            const ageM = estimateListingAgeMonths(it);
            agesMonths.push(ageM);

            const mUnits = computeMonthlySold(it);
            const rev30d = price * mUnits;
            monthlySoldEst += mUnits;
            marketSizeEst30d += rev30d;

            const shopKey = String(it?.shopName || it?.url || 'unknown').toLowerCase();
            shopRevenue.set(shopKey, (shopRevenue.get(shopKey) || 0) + rev30d);

            const soldTotal = parseSoldNumber(it?.soldCount ?? it?.sold);
            if (ageM <= 6 || soldTotal <= 50) {
                newListingCount += 1;
                newListingRev += rev30d;
            }
        }

        const avgRevenueEst30d = Math.round(marketSizeEst30d / total);
        const top3Rev = Array.from(shopRevenue.values())
            .sort((a, b) => b - a)
            .slice(0, 3)
            .reduce((acc, v) => acc + v, 0);
        const top3SharePct = marketSizeEst30d > 0 ? Math.min(100, Math.round((top3Rev / marketSizeEst30d) * 100)) : 50;
        const newListingPct = marketSizeEst30d > 0
            ? Math.round((newListingRev / marketSizeEst30d) * 100)
            : Math.round((newListingCount / total) * 100);

        const prices = list.map((it) => Number(it?.price) || 0).filter((p) => p >= 100).sort((a, b) => a - b);
        const p25 = prices.length > 0 ? prices[Math.floor(prices.length * 0.25)] : 0;
        const p75 = prices.length > 0 ? prices[Math.min(prices.length - 1, Math.floor(prices.length * 0.75))] : 0;
        const spreadRatio = base.medianPrice > 0 ? (p75 - p25) / base.medianPrice : 0;
        const spreadPctOfMedian = base.medianPrice > 0 ? Math.round(spreadRatio * 100) : 0;

        // 4 Sub-skor (0-100)
        const marketSizeScore = Math.min(100, Math.round((marketSizeEst30d / 250000000) * 100));
        const concentrationScore = Math.max(0, 100 - top3SharePct);
        const newListingScore = Math.min(100, Math.round(newListingPct * 1.4));
        const priceSpreadScore = Math.min(100, Math.round(spreadRatio * 85));

        const score = Math.round((marketSizeScore + concentrationScore + newListingScore + priceSpreadScore) / 4);
        let categoryLabel = 'Berat';
        let zoneKey = 'berat';
        let statusText = 'Persaingan berat';
        if (score >= 75) {
            categoryLabel = 'Peluang Besar';
            zoneKey = 'besar';
            statusText = 'Peluang besar';
        } else if (score >= 55) {
            categoryLabel = 'Layak';
            zoneKey = 'layak';
            statusText = 'Layak dicoba';
        } else if (score >= 35) {
            categoryLabel = 'Perlu Strategi';
            zoneKey = 'strategi';
            statusText = 'Perlu strategi';
        }

        const verdictParts = [];
        verdictParts.push(marketSizeEst30d >= 160000000 ? 'Pasarnya besar' : 'Ukuran pasar masih terbatas');
        verdictParts.push(top3SharePct <= 50 ? 'tidak dimonopoli' : 'dikuasai toko besar');
        verdictParts.push(newListingPct >= 18 ? 'dan toko baru masih bisa tembus.' : 'sehingga toko baru butuh penawaran berbeda.');
        const verdictSummary = `${verdictParts[0]}, ${verdictParts[1]}, ${verdictParts[2]}`;

        const fmtCompactRpVal = (val) => {
            if (!val || val <= 0) return 'Rp 0';
            if (val >= 1000000000) return `Rp ${(val / 1000000000).toFixed(1).replace(/\.0$/, '').replace('.', ',')} miliar`;
            if (val >= 1000000) return `Rp ${Math.round(val / 1000000).toLocaleString('id-ID')} juta`;
            if (val >= 1000) return `Rp ${Math.round(val / 1000).toLocaleString('id-ID')} rb`;
            return `Rp ${Math.round(val).toLocaleString('id-ID')}`;
        };
        const fmtBandShort = (low, high) => {
            if (!low || !high) return '-';
            if (high >= 1000000) {
                return `${fmtCompactRpVal(low)} - ${fmtCompactRpVal(high)}`;
            }
            const l = Math.round(low / 1000);
            const h = Math.round(high / 1000);
            return `Rp ${l}-${h} rb`;
        };

        const statusOf = (val) => (val >= 65 ? 'green' : (val >= 40 ? 'yellow' : 'red'));
        const minAge = Math.min(...agesMonths);
        const maxAge = Math.max(...agesMonths);

        return {
            score,
            categoryLabel,
            zoneKey,
            statusText,
            verdictSummary,
            activeCount: total,
            excludedCount,
            subCards: [
                {
                    id: 'market_size',
                    label: 'Besar Pasar',
                    sublabel: 'omzet pasar 30 hari terakhir',
                    benchmarkHint: 'Makin besar makin baik · Bagus jika >= Rp 160 juta',
                    valueText: fmtCompactRpVal(marketSizeEst30d),
                    valueShort: fmtCompactRpVal(marketSizeEst30d),
                    score: marketSizeScore,
                    barPct: Math.max(8, marketSizeScore),
                    status: statusOf(marketSizeScore)
                },
                {
                    id: 'concentration',
                    label: 'Tingkat Monopoli',
                    sublabel: 'omzet dipegang 3 toko teratas',
                    benchmarkHint: 'Makin kecil makin baik · Bagus jika <= 50%',
                    valueText: `${top3SharePct}%`,
                    valueShort: `${top3SharePct}%`,
                    score: concentrationScore,
                    barPct: Math.max(8, Math.min(100, top3SharePct)),
                    status: top3SharePct <= 50 ? 'green' : (top3SharePct <= 70 ? 'yellow' : 'red')
                },
                {
                    id: 'new_listing',
                    label: 'Peluang Toko Baru',
                    sublabel: 'omzet dipegang listing di bawah 6 bulan',
                    benchmarkHint: 'Makin besar makin baik · Bagus jika >= 18%',
                    valueText: `${newListingPct}%`,
                    valueShort: `${newListingPct}%`,
                    score: newListingScore,
                    barPct: Math.max(8, Math.min(100, Math.round((newListingPct / 40) * 100))),
                    status: newListingPct >= 18 ? 'green' : (newListingPct >= 10 ? 'yellow' : 'red')
                },
                {
                    id: 'price_spread',
                    label: 'Sebaran Harga Laku',
                    sublabel: `rentang harga paling banyak laku (${spreadPctOfMedian}% tengah)`,
                    benchmarkHint: 'Makin lebar makin baik · Bagus jika >= 68% harga tengah',
                    valueText: fmtBandShort(p25, p75),
                    valueShort: fmtBandShort(p25, p75),
                    score: priceSpreadScore,
                    barPct: Math.max(8, priceSpreadScore),
                    status: spreadPctOfMedian >= 68 ? 'green' : (spreadPctOfMedian >= 40 ? 'yellow' : 'red')
                }
            ],
            summary6: {
                totalProducts: total,
                minPrice: base.minPrice,
                maxPrice: base.maxPrice,
                medianPrice: base.medianPrice,
                marketSizeEst30d,
                avgRevenueEst30d,
                monthlySoldEst,
                ageRangeLabel: `${minAge}-${maxAge} bln`
            }
        };
    }

    function pickMetricValue(bucketItems, metricKey) {
        let rev30d = 0;
        let totalSold = 0;
        let monthlySold = 0;
        for (const it of bucketItems) {
            const price = Number(it?.price) || 0;
            const sold = parseSoldNumber(it?.soldCount ?? it?.sold);
            const mUnits = computeMonthlySold(it);
            totalSold += sold;
            monthlySold += mUnits;
            rev30d += price * mUnits;
        }
        if (metricKey === 'competitor_count') return bucketItems.length;
        if (metricKey === 'total_sold') return totalSold;
        if (metricKey === 'monthly_sold') return monthlySold;
        return rev30d;
    }

    /**
     * Engine Diagram 1 (8 Batang): Distribusi berdasarkan Umur Listing
     */
    function buildListingAgeBuckets(items = [], metricKey = 'revenue_30d', excludedIds = []) {
        const active = getActiveItems(items, excludedIds);
        const defs = [
            { label: '0–1 bln', min: 0, max: 1 },
            { label: '1–2 bln', min: 1.01, max: 2 },
            { label: '2–3 bln', min: 2.01, max: 3 },
            { label: '3–6 bln', min: 3.01, max: 6 },
            { label: '6–9 bln', min: 6.01, max: 9 },
            { label: '9–12 bln', min: 9.01, max: 12 },
            { label: '12–18 bln', min: 12.01, max: 18 },
            { label: '> 18 bln', min: 18.01, max: null }
        ];
        const buckets = defs.map((d) => ({ ...d, items: [] }));

        for (const it of active) {
            const ageM = estimateListingAgeMonths(it);
            const target = buckets.find((b) => ageM >= b.min && (b.max === null || ageM <= b.max)) || buckets[buckets.length - 1];
            target.items.push(it);
        }

        return buckets.map((b) => ({
            axis: 'age',
            label: b.label,
            min: b.min,
            max: b.max,
            count: b.items.length,
            value: pickMetricValue(b.items, metricKey)
        }));
    }

    /**
     * Engine Diagram 2 (8-10 Batang): Distribusi berdasarkan Rentang Harga
     */
    function buildPriceRangeBuckets(items = [], metricKey = 'revenue_30d', excludedIds = [], bucketCount = 8) {
        const active = getActiveItems(items, excludedIds).filter((it) => Number(it?.price) >= 100);
        const count = Math.min(10, Math.max(8, Number(bucketCount) || 8));
        if (active.length === 0) return [];

        const prices = active.map((it) => Number(it.price));
        const minP = Math.min(...prices);
        const maxP = Math.max(...prices);
        const step = Math.max(1000, Math.ceil((maxP - minP + 1) / count));
        const fmtShort = (v) => (v >= 1000000
            ? `${(v / 1000000).toFixed(v >= 10000000 ? 1 : 2).replace(/\.0+$/, '').replace(/(\.\d*[1-9])0+$/, '$1')}jt`
            : `${Math.round(v / 1000)}rb`);

        const groups = Array.from({ length: count }, (_, idx) => {
            const low = minP + idx * step;
            const high = idx === count - 1 ? Math.max(maxP, low) : (minP + (idx + 1) * step - 1);
            return {
                axis: 'price',
                label: `${fmtShort(low)}–${fmtShort(high)}`,
                min: low,
                max: idx === count - 1 ? Math.max(maxP, high) : high,
                items: []
            };
        });

        for (const it of active) {
            const p = Number(it.price);
            const idx = Math.min(count - 1, Math.max(0, Math.floor((p - minP) / step)));
            groups[idx].items.push(it);
        }

        return groups.map((g) => ({
            axis: 'price',
            label: g.label,
            min: g.min,
            max: g.max,
            count: g.items.length,
            value: pickMetricValue(g.items, metricKey)
        }));
    }

    function filterItemsByRange(items = [], activeRangeFilter = null) {
        const list = Array.isArray(items) ? items : [];
        if (!activeRangeFilter || !activeRangeFilter.axis) return list;
        const min = Number(activeRangeFilter.min);
        const max = activeRangeFilter.max === null || activeRangeFilter.max === undefined ? null : Number(activeRangeFilter.max);
        return list.filter((it) => {
            if (!it) return false;
            const val = activeRangeFilter.axis === 'age'
                ? estimateListingAgeMonths(it)
                : (Number(it.price) || 0);
            if (Number.isFinite(min) && val < min) return false;
            if (max !== null && Number.isFinite(max) && val > max) return false;
            return true;
        });
    }

    function sortAndFilterItems(items = [], opts = {}) {
        let out = Array.isArray(items) ? [...items] : [];
        const filterBy = opts.filterBy || 'all';
        if (filterBy === 'trending') {
            out = out.filter((it) => computeMonthlySold(it) >= 20 && estimateListingAgeMonths(it) <= 6);
        } else if (filterBy === 'has_monthly_sales') {
            out = out.filter((it) => computeMonthlySold(it) >= 1);
        } else if (filterBy === 'rev_gte_10m') {
            out = out.filter((it) => ((Number(it.price) || 0) * computeMonthlySold(it)) >= 10000000);
        } else if (filterBy === 'rating_gte_45') {
            out = out.filter((it) => (Number(it.rating) || 0) >= 4.5);
        } else if (filterBy === 'has_reviews') {
            out = out.filter((it) => (Number(it.reviewCount) || 0) > 0 || (Number(it.rating) || 0) > 0);
        } else if (filterBy === 'new_listing') {
            out = out.filter((it) => estimateListingAgeMonths(it) < 6);
        }

        if (opts.activeRangeFilter) {
            out = filterItemsByRange(out, opts.activeRangeFilter);
        }

        const sortBy = opts.sortBy || 'avg_monthly_revenue';
        out.sort((a, b) => {
            const revA = (Number(a.price) || 0) * computeMonthlySold(a);
            const revB = (Number(b.price) || 0) * computeMonthlySold(b);
            if (sortBy === 'cheapest') return (Number(a.price) || 0) - (Number(b.price) || 0);
            if (sortBy === 'highest_rating') return (Number(b.rating) || 0) - (Number(a.rating) || 0);
            if (sortBy === 'monthly_sold') return computeMonthlySold(b) - computeMonthlySold(a);
            return revB - revA;
        });
        return out;
    }

    function escapeCsvCell(val) {
        if (val === null || val === undefined) return '';
        const str = String(val);
        if (/[",\n\r]/.test(str)) {
            return '"' + str.replace(/"/g, '""') + '"';
        }
        return str;
    }

    /**
     * Ekspor CSV 16 Kolom UTF-8 (RFC 4180) sesuai spesifikasi CR-20261207-v1-2-0-inpage
     */
    function buildMarketCsv(session = {}, options = {}) {
        const keyword = session.keyword || '';
        const excludedIds = options.includeExcluded ? [] : (session.excludedIds || []);
        const activeItems = getActiveItems(session.items || [], excludedIds);
        const lines = [CSV_COLUMNS.join(',')];

        for (const raw of activeItems) {
            const it = normalizeItem(raw, session.marketplace || 'shopee') || raw;
            const monthlySold = computeMonthlySold(it);
            const totalSold = parseSoldNumber(it.soldCount ?? it.sold);
            const rev30d = (Number(it.price) || 0) * monthlySold;
            const ageM = estimateListingAgeMonths(it);
            const avgRevPerMonth = ageM > 0 ? Math.round(((Number(it.price) || 0) * totalSold) / ageM) : rev30d;

            const row = [
                keyword,
                it.title || '',
                it.shopName || '',
                it.location || '',
                it.price || 0,
                it.originalPrice || '',
                monthlySold,
                totalSold,
                it.soldRounded ? 'true' : 'false',
                rev30d,
                avgRevPerMonth,
                it.rating ?? '',
                it.reviewCount ?? 0,
                ageM,
                it.listedDate || '',
                it.url || ''
            ];
            lines.push(row.map(escapeCsvCell).join(','));
        }
        return '\uFEFF' + lines.join('\n');
    }

    /**
     * Generator Prompt Analisis Pasar AI (siap tempel ke Gemini / ChatGPT / Claude)
     */
    function buildAiMarketPrompt(session = {}) {
        const keyword = session.keyword || 'Produk';
        const marketplace = String(session.marketplace || 'Shopee').toUpperCase();
        const excludedIds = session.excludedIds || [];
        const activeItems = getActiveItems(session.items || [], excludedIds);
        const opp = computeMarketOpportunity(activeItems);
        const s6 = opp.summary6;
        const ageBuckets = buildListingAgeBuckets(activeItems, 'revenue_30d');
        const priceBuckets = buildPriceRangeBuckets(activeItems, 'revenue_30d');
        const top15 = sortAndFilterItems(activeItems, { sortBy: 'avg_monthly_revenue' }).slice(0, 15);
        const fmtRp = (v) => `Rp ${Math.round(Number(v) || 0).toLocaleString('id-ID')}`;

        const topLines = top15.map((it, idx) => {
            const mSold = computeMonthlySold(it);
            const rev = (Number(it.price) || 0) * mSold;
            return `${idx + 1}. ${it.title} | Toko: ${it.shopName || '-'} | Harga: ${fmtRp(it.price)} | Terjual/bln: ~${mSold} | Omzet/bln: ~${fmtRp(rev)} | Rating: ${it.rating || '-'} | Umur: ${estimateListingAgeMonths(it)} bln`;
        }).join('\n');

        const ageSummary = ageBuckets.filter((b) => b.count > 0).map((b) => `${b.label}: ${b.count} produk (~${fmtRp(b.value)})`).join('; ');
        const priceSummary = priceBuckets.filter((b) => b.count > 0).map((b) => `${b.label}: ${b.count} produk (~${fmtRp(b.value)})`).join('; ');

        return [
            `Analisis riset pasar e-commerce (${marketplace}) untuk kata kunci "${keyword}":`,
            '',
            `1. SKOR PELUANG PASAR: ${opp.score}/100 (${opp.categoryLabel})`,
            ...opp.subCards.map((sc) => `   - ${sc.label}: ${sc.valueText} (skor ${sc.score}/100)`),
            '',
            '2. RINGKASAN 6 METRIK PASAR:',
            `   - Produk dianalisis: ${s6.totalProducts} (dikecualikan: ${opp.excludedCount})`,
            `   - Rentang harga: ${fmtRp(s6.minPrice)} - ${fmtRp(s6.maxPrice)} (Median: ${fmtRp(s6.medianPrice)})`,
            `   - Market size (est. 30 hari): ~${fmtRp(s6.marketSizeEst30d)}`,
            `   - Rata-rata omzet/bln (est.): ~${fmtRp(s6.avgRevenueEst30d)}`,
            `   - Terjual/bln (pasar): ~${s6.monthlySoldEst.toLocaleString('id-ID')} pcs`,
            `   - Umur listing: ${s6.ageRangeLabel}`,
            '',
            `3. DISTRIBUSI UMUR LISTING: ${ageSummary || '-'}`,
            `4. DISTRIBUSI RENTANG HARGA: ${priceSummary || '-'}`,
            '',
            `5. TOP ${top15.length} PRODUK TERATAS:`,
            topLines || '(Belum ada produk)',
            '',
            'Berikan rekomendasi taktis: (a) titik harga masuk paling realistis, (b) celah varian atau diferensiasi untuk mengalahkan pemain lama, dan (c) risiko persaingan yang harus diantisipasi.'
        ].join('\n');
    }

    function resolveStorage(deps = {}) {
        if (deps.storage) return deps.storage;
        if (typeof chrome !== 'undefined' && chrome.storage?.local) return chrome.storage.local;
        return null;
    }

    async function readAllSessions(deps = {}) {
        const storage = resolveStorage(deps);
        if (!storage) return {};
        try {
            const res = await storage.get([STORAGE_KEY]);
            const map = res?.[STORAGE_KEY];
            return (map && typeof map === 'object' && !Array.isArray(map)) ? { ...map } : {};
        } catch (_) {
            return {};
        }
    }

    async function writeAllSessions(map, deps = {}) {
        const storage = resolveStorage(deps);
        if (!storage) return false;
        const entries = Object.values(map || {})
            .filter((s) => s && s.id)
            .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
            .slice(0, MAX_SESSIONS);
        const trimmed = {};
        for (const s of entries) {
            trimmed[s.id] = s;
        }
        try {
            await storage.set({ [STORAGE_KEY]: trimmed });
            return true;
        } catch (_) {
            return false;
        }
    }

    async function upsertKeywordBatch({ marketplace = 'shopee', keyword = '', pageUrl = '', items = [], excludedIds = null, replace = false } = {}, deps = {}) {
        const cleanKw = normalizeKeyword(keyword);
        if (!cleanKw) return null;
        const id = buildSessionId(marketplace, cleanKw);
        const map = await readAllSessions(deps);
        const existing = (!replace && map[id]) ? map[id] : null;
        const nowMs = deps.nowMs || Date.now();

        const mergedByUrl = new Map();
        if (existing && Array.isArray(existing.items)) {
            for (const it of existing.items) {
                if (it && it.url) mergedByUrl.set(it.url, it);
            }
        }
        for (const raw of (Array.isArray(items) ? items : [])) {
            const norm = normalizeItem(raw, marketplace, nowMs);
            if (!norm) continue;
            mergedByUrl.set(norm.url, norm);
        }

        const mergedItems = Array.from(mergedByUrl.values()).slice(0, MAX_ITEMS_PER_SESSION);
        const finalExcluded = Array.isArray(excludedIds)
            ? excludedIds
            : (Array.isArray(existing?.excludedIds) ? existing.excludedIds : []);

        const session = {
            id,
            keyword: cleanKw,
            marketplace: String(marketplace || 'shopee').toLowerCase(),
            url: pageUrl || existing?.url || '',
            updatedAt: new Date(nowMs).toISOString(),
            items: mergedItems,
            excludedIds: finalExcluded,
            summary: computeMarketSummary(mergedItems, finalExcluded)
        };
        map[id] = session;
        await writeAllSessions(map, deps);
        return session;
    }

    async function toggleExcludedProduct(sessionId, productUrl, deps = {}) {
        if (!sessionId || !productUrl) return null;
        const map = await readAllSessions(deps);
        const existing = map[sessionId];
        if (!existing) return null;

        const exSet = new Set(Array.isArray(existing.excludedIds) ? existing.excludedIds : []);
        if (exSet.has(productUrl)) exSet.delete(productUrl);
        else exSet.add(productUrl);

        const nextExcluded = Array.from(exSet);
        const updated = {
            ...existing,
            excludedIds: nextExcluded,
            updatedAt: new Date(deps.nowMs || Date.now()).toISOString(),
            summary: computeMarketSummary(existing.items || [], nextExcluded)
        };
        map[sessionId] = updated;
        await writeAllSessions(map, deps);

        const sellerSnap = await getSellerResearchSnapshot(sessionId, deps);
        if (sellerSnap) {
            const opp = computeMarketOpportunity(updated.items || [], nextExcluded);
            await saveSellerResearchSnapshot({
                ...sellerSnap,
                excludedIds: nextExcluded,
                opportunityScore: opp,
                marketSummary: opp.summary6,
                ageBuckets: buildListingAgeBuckets(updated.items || [], 'revenue_30d', nextExcluded),
                priceBuckets: buildPriceRangeBuckets(updated.items || [], 'revenue_30d', nextExcluded)
            }, deps);
        }
        return updated;
    }

    async function getRecentKeywords(limit = 12, deps = {}) {
        const map = await readAllSessions(deps);
        return Object.values(map)
            .filter((s) => s && s.id && s.keyword)
            .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
            .slice(0, Math.max(1, Number(limit) || 12));
    }

    async function getKeywordSession(id, deps = {}) {
        if (!id) return null;
        const map = await readAllSessions(deps);
        return map[id] || null;
    }

    async function resetKeywordSession(id, deps = {}) {
        if (!id) return null;
        const map = await readAllSessions(deps);
        const existing = map[id];
        if (!existing) return null;
        const resetSession = {
            ...existing,
            updatedAt: new Date(deps.nowMs || Date.now()).toISOString(),
            items: [],
            excludedIds: [],
            summary: computeMarketSummary([])
        };
        map[id] = resetSession;
        await writeAllSessions(map, deps);
        return resetSession;
    }

    async function deleteKeywordSession(id, deps = {}) {
        if (!id) return false;
        const map = await readAllSessions(deps);
        if (!(id in map)) return false;
        delete map[id];
        await writeAllSessions(map, deps);
        return true;
    }

    async function saveSellerResearchSnapshot(snapshot, deps = {}) {
        const storage = resolveStorage(deps);
        if (!storage || !snapshot || !snapshot.id) return false;
        try {
            const res = await storage.get([SELLER_STORAGE_KEY]);
            const map = (res?.[SELLER_STORAGE_KEY] && typeof res[SELLER_STORAGE_KEY] === 'object') ? { ...res[SELLER_STORAGE_KEY] } : {};
            map[snapshot.id] = { ...snapshot, updatedAt: new Date(deps.nowMs || Date.now()).toISOString() };
            await storage.set({ [SELLER_STORAGE_KEY]: map });
            return true;
        } catch (_) {
            return false;
        }
    }

    async function getSellerResearchSnapshot(id, deps = {}) {
        const storage = resolveStorage(deps);
        if (!storage || !id) return null;
        try {
            const res = await storage.get([SELLER_STORAGE_KEY]);
            return res?.[SELLER_STORAGE_KEY]?.[id] || null;
        } catch (_) {
            return null;
        }
    }

    function buildKeywordHistoryKey(keyword, marketplace = 'all') {
        const mkt = String(marketplace || 'all').toLowerCase().trim() || 'all';
        const kw = normalizeKeyword(keyword).toLowerCase() || 'pencarian';
        return `${mkt}::${kw}`;
    }

    function buildKeywordHistorySnapshot(session, options = {}) {
        const src = session || {};
        const marketplace = String(options.marketplace || src.marketplace || 'all').toLowerCase().trim() || 'all';
        const keyword = normalizeKeyword(options.keyword || src.keyword || 'pencarian') || 'pencarian';
        const keywordKey = buildKeywordHistoryKey(keyword, marketplace);
        const capturedMs = options.capturedAt ? Date.parse(options.capturedAt) : (Number(options.nowMs) || Date.now());
        const capturedAt = options.capturedAt && Number.isFinite(capturedMs)
            ? new Date(capturedMs).toISOString()
            : new Date(Number.isFinite(capturedMs) ? capturedMs : Date.now()).toISOString();

        const rawItems = Array.isArray(src.items) ? src.items : [];
        const excludedIds = Array.isArray(src.excludedIds) ? src.excludedIds : [];
        const summary = src.summary || src.marketSummary || computeMarketSummary(rawItems, excludedIds);

        const active = getActiveItems(rawItems, excludedIds)
            .map((it) => normalizeItem(it, marketplace))
            .filter(Boolean);
        const officialCount = active.filter((it) => it.isOfficial).length;
        const officialSharePct = active.length > 0 ? Math.round((officialCount / active.length) * 1000) / 10 : 0;

        const topItems = [...active]
            .sort((a, b) => (Number(b.monthlyRevenueEst) || 0) - (Number(a.monthlyRevenueEst) || 0) || (Number(b.soldCount) || 0) - (Number(a.soldCount) || 0))
            .slice(0, MAX_HISTORY_TOP_ITEMS)
            .map((it, idx) => ({
                itemKey: String(it.url || it.id || `${marketplace}:${idx}:${it.title}`),
                rank: idx + 1,
                title: String(it.title || 'Produk').slice(0, 140),
                price: Number(it.price) || 0,
                sold: Number(it.soldCount) || 0,
                rating: it.rating ?? null,
                marketplace: String(it.marketplace || marketplace),
                productUrl: it.url || '',
                isOfficial: Boolean(it.isOfficial)
            }));

        const slugId = keywordKey.replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
        return {
            snapshotId: String(options.snapshotId || `kw_${slugId}_${Date.parse(capturedAt)}_${Math.random().toString(36).slice(2, 6)}`),
            keywordKey,
            keyword,
            marketplace,
            capturedAt,
            totalProducts: Number(summary?.totalProducts) || active.length,
            medianPrice: Number(summary?.medianPrice) || 0,
            avgPrice: active.length > 0 ? Math.round(active.reduce((s, it) => s + (Number(it.price) || 0), 0) / active.length) : 0,
            estMonthlySold: Number(summary?.monthlySoldEst) || 0,
            estMonthlyRevenueIdr: Number(summary?.marketSizeEst30d) || 0,
            officialSharePct,
            topItems
        };
    }

    async function readKeywordHistoryMap(deps = {}) {
        const storage = resolveStorage(deps);
        if (!storage) return {};
        try {
            const res = await storage.get([HISTORY_STORAGE_KEY]);
            const raw = res?.[HISTORY_STORAGE_KEY];
            return (raw && typeof raw === 'object' && !Array.isArray(raw)) ? { ...raw } : {};
        } catch (_) {
            return {};
        }
    }

    async function writeKeywordHistoryMap(map, deps = {}) {
        const storage = resolveStorage(deps);
        if (!storage) return false;
        const clean = {};
        for (const [key, list] of Object.entries(map || {})) {
            if (!Array.isArray(list) || list.length === 0) continue;
            clean[key] = [...list]
                .filter((s) => s && s.snapshotId)
                .sort((a, b) => String(b.capturedAt || '').localeCompare(String(a.capturedAt || '')))
                .slice(0, MAX_SNAPSHOTS_PER_KEY);
        }
        try {
            await storage.set({ [HISTORY_STORAGE_KEY]: clean });
            return true;
        } catch (_) {
            return false;
        }
    }

    async function recordKeywordSnapshot(session, options = {}, deps = {}) {
        const snapshot = buildKeywordHistorySnapshot(session, { ...options, nowMs: deps.nowMs || options.nowMs });
        if (!snapshot.keywordKey) return null;
        const map = await readKeywordHistoryMap(deps);
        const existing = Array.isArray(map[snapshot.keywordKey]) ? [...map[snapshot.keywordKey]] : [];
        existing.sort((a, b) => String(b.capturedAt || '').localeCompare(String(a.capturedAt || '')));

        const hasExplicitTimestamp = Boolean(options.capturedAt);
        const force = Boolean(options.forceSnapshot);
        const newMs = Date.parse(snapshot.capturedAt) || Date.now();

        if (!force && !hasExplicitTimestamp && existing.length > 0) {
            const latestMs = Date.parse(existing[0].capturedAt) || 0;
            if (Math.abs(newMs - latestMs) < DEDUP_WINDOW_MS) {
                existing[0] = { ...snapshot, snapshotId: existing[0].snapshotId || snapshot.snapshotId };
                map[snapshot.keywordKey] = existing.slice(0, MAX_SNAPSHOTS_PER_KEY);
                await writeKeywordHistoryMap(map, deps);
                return existing[0];
            }
        }

        const nextList = [snapshot, ...existing.filter((s) => s.snapshotId !== snapshot.snapshotId)]
            .sort((a, b) => String(b.capturedAt || '').localeCompare(String(a.capturedAt || '')))
            .slice(0, MAX_SNAPSHOTS_PER_KEY);
        map[snapshot.keywordKey] = nextList;
        await writeKeywordHistoryMap(map, deps);
        return snapshot;
    }

    async function getKeywordHistory(keywordOrKey, options = {}, deps = {}) {
        const query = String(keywordOrKey || '').trim().toLowerCase();
        if (!query) return [];
        const map = await readKeywordHistoryMap(deps);
        const exactKey = query.includes('::') ? query : buildKeywordHistoryKey(query, options.marketplace || 'all');
        if (Array.isArray(map[exactKey])) {
            return [...map[exactKey]].sort((a, b) => String(b.capturedAt || '').localeCompare(String(a.capturedAt || '')));
        }
        const suffix = query.includes('::') ? query.split('::').slice(1).join('::') : normalizeKeyword(query).toLowerCase();
        const combined = [];
        for (const [k, list] of Object.entries(map)) {
            const kKw = k.includes('::') ? k.split('::').slice(1).join('::') : k;
            if (k === query || kKw === suffix) {
                if (Array.isArray(list)) combined.push(...list);
            }
        }
        return combined.sort((a, b) => String(b.capturedAt || '').localeCompare(String(a.capturedAt || ''))).slice(0, MAX_SNAPSHOTS_PER_KEY);
    }

    async function getAllKeywordHistory(deps = {}) {
        return readKeywordHistoryMap(deps);
    }

    async function upsertKeywordHistoryMap(incomingMap, deps = {}) {
        if (!incomingMap || typeof incomingMap !== 'object') return {};
        const current = await readKeywordHistoryMap(deps);
        const merged = { ...current };
        for (const [key, list] of Object.entries(incomingMap)) {
            if (!Array.isArray(list)) continue;
            const byId = new Map();
            const existing = Array.isArray(merged[key]) ? merged[key] : [];
            for (const item of [...existing, ...list]) {
                if (!item || !item.snapshotId) continue;
                byId.set(item.snapshotId, item);
            }
            merged[key] = Array.from(byId.values())
                .sort((a, b) => String(b.capturedAt || '').localeCompare(String(a.capturedAt || '')))
                .slice(0, MAX_SNAPSHOTS_PER_KEY);
        }
        await writeKeywordHistoryMap(merged, deps);
        return merged;
    }

    async function clearKeywordHistory(keywordOrKey, deps = {}) {
        const map = await readKeywordHistoryMap(deps);
        if (!keywordOrKey) {
            await writeKeywordHistoryMap({}, deps);
            return true;
        }
        const query = String(keywordOrKey).trim().toLowerCase();
        let removed = false;
        for (const k of Object.keys(map)) {
            if (k === query || k.endsWith(`::${query}`)) {
                delete map[k];
                removed = true;
            }
        }
        if (removed) await writeKeywordHistoryMap(map, deps);
        return removed;
    }

    const api = {
        STORAGE_KEY,
        SELLER_STORAGE_KEY,
        HISTORY_STORAGE_KEY,
        CSV_COLUMNS,
        MAX_SESSIONS,
        MAX_ITEMS_PER_SESSION,
        MAX_SNAPSHOTS_PER_KEY,
        MAX_HISTORY_TOP_ITEMS,
        buildSessionId,
        buildKeywordHistoryKey,
        parseSoldNumber,
        estimateListingAgeMonths,
        computeMonthlySold,
        getActiveItems,
        normalizeItem,
        computeMarketSummary,
        computeMarketOpportunity,
        buildListingAgeBuckets,
        buildPriceRangeBuckets,
        filterItemsByRange,
        sortAndFilterItems,
        buildMarketCsv,
        buildAiMarketPrompt,
        toggleExcludedProduct,
        saveSellerResearchSnapshot,
        getSellerResearchSnapshot,
        buildKeywordHistorySnapshot,
        recordKeywordSnapshot,
        getKeywordHistory,
        getAllKeywordHistory,
        upsertKeywordHistoryMap,
        clearKeywordHistory,
        upsertKeywordBatch,
        getRecentKeywords,
        getKeywordSession,
        resetKeywordSession,
        deleteKeywordSession
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
    const _win = typeof window !== 'undefined' ? window : root;
    if (_win) {
        _win.KeywordResearchStore = api;
    }
})(typeof globalThis !== 'undefined' ? globalThis : this);
