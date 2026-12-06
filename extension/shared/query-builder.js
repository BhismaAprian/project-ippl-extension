/**
 * extension/shared/query-builder.js
 * 
 * Membangun query pencarian bertingkat (Tier 1, Tier 2, Tier 3) dan istilah negatif per kategori.
 * Dijamin TIDAK PERNAH mengembalikan query kosong, bahkan untuk input minimal/rusak.
 */

(function (root) {
    'use strict';

const STOP_WORDS_MARKETING = new Set([
    'promo', 'murah', 'diskon', 'terlaris', 'original', 'asli', 'garansi', 'resmi',
    'jual', 'ready', 'bisa', 'cod', 'gratis', 'ongkir', 'voucher', 'cashback',
    'flash', 'sale', 'new', 'terbaru', 'best', 'seller', 'dan', 'di', 'ke', 'dari',
    'untuk', 'dengan', 'tanpa', 'termurah', 'ori', 'terpercaya', 'berkualitas',
    'bonus', 'free', 'hadiah', 'stok', 'tercepat', 'amanah'
]);

const SEO_NOISE_PHRASES = [
    /\banti\s+lembab\b/gi,
    /\banti\s+air\b/gi,
    /\banti\s+slip\b/gi,
    /\banti\s+tungau\b/gi,
    /\bukuran\s+(?:royal|king|queen|single|super|double|twin|jumbo|standar|standard|no\s*\d|nomor\s*\d)\b/gi,
    /\b(?:super|extra)\s+(?:king|queen|single)\b/gi,
    /\b(?:gratis|free)\s+ongkir\b/gi,
    /\b100\s*%\s*(?:ori|original|asli)?\b/gi,
    /\bbisa\s+cod\b/gi,
    /\bbayar\s+di\s*tempat\b/gi,
    /\bgaransi\s+(?:resmi|toko|distributor)\b/gi,
    /\bofficial\s+store\b/gi,
    /\bready\s+stoc?k\b/gi,
    /\bflash\s+sale\b/gi,
    /\bbest\s+seller\b/gi,
    /\bhigh\s+quality\b/gi,
    /\b\d+\s*(?:\/\s*\d+)?\s*(?:cm|mm|m|inch|inci|kg|gram|gr)\b/gi,
    /\b\d+\s*x\s*\d+(?:\s*x\s*\d+)?\b/gi
];

const SEO_NOISE_WORDS = new Set([
    ...STOP_WORDS_MARKETING,
    'anti', 'lembab', 'empuk', 'tebal', 'tipis', 'lantai', 'pegas',
    'royal', 'king', 'queen', 'single', 'super', 'ukuran', 'size',
    'nyaman', 'mewah', 'awet', 'kokoh', 'bagus', 'elegan', 'minimalis', 'modern',
    'import', 'impor', 'lokal', 'official', 'store', 'shop', 'grosir', 'baru',
    'stock', 'terbaik', 'yang', 'ini', 'itu', 'plus', 'include', 'termasuk', 'dapat'
]);

const PRODUCT_TYPE_SYNONYM_GROUPS = [
    { group: 'kasur', words: ['kasur', 'springbed', 'matras'] },
    { group: 'laptop', words: ['laptop', 'notebook'] },
    { group: 'smartphone', words: ['smartphone', 'handphone', 'ponsel', 'hp'] },
    { group: 'ram', words: ['ram', 'memory', 'memori'] },
    { group: 'audio', words: ['headphone', 'headset', 'earphone', 'tws'] },
    { group: 'kursi', words: ['kursi', 'chair'] },
    { group: 'meja', words: ['meja', 'desk'] },
    { group: 'monitor', words: ['monitor'] },
    { group: 'mouse', words: ['mouse'] },
    { group: 'keyboard', words: ['keyboard'] },
    { group: 'sepatu', words: ['sepatu', 'sneakers'] },
    { group: 'tas', words: ['tas', 'ransel', 'backpack'] },
    { group: 'jam', words: ['jam', 'smartwatch'] },
    { group: 'kamera', words: ['kamera', 'camera'] },
    { group: 'tv', words: ['tv', 'televisi'] },
    { group: 'kulkas', words: ['kulkas'] },
    { group: 'ac', words: ['ac'] },
    { group: 'kipas', words: ['kipas'] },
    { group: 'blender', words: ['blender'] }
];

function findProductTypeGroup(word) {
    const low = String(word || '').toLowerCase();
    for (const entry of PRODUCT_TYPE_SYNONYM_GROUPS) {
        if (entry.words.includes(low)) return entry.group;
    }
    return null;
}

function formatQueryToken(token) {
    if (!token) return '';
    // Pertahankan huruf kapital campuran (misal MetaDream, iPhone, Vivobook) atau akronim (DDR4, ASUS, RAM)
    if (/[A-Z]/.test(token)) return token;
    return token.charAt(0).toUpperCase() + token.slice(1);
}

/**
 * Menghapus frasa promosi SEO, kata sifat pemasaran, dan dimensi/ketebalan varian
 * agar query umum tetap efektif di Blibli, Lazada, Tokopedia, dan Shopee (v1.1.3).
 * @param {string} rawText
 * @returns {string}
 */
function stripSeoNoise(rawText) {
    if (!rawText || typeof rawText !== 'string') return '';
    let text = rawText
        .replace(/\|.*$/g, ' ')
        .replace(/\s+(?:\+|bonus|gratis|free|hadiah|include|termasuk)\b.*$/i, (match, offset) => {
            const prefix = rawText.slice(0, offset).trim();
            return prefix.split(/\s+/).length >= 2 ? '' : match;
        });

    for (const pattern of SEO_NOISE_PHRASES) {
        text = text.replace(pattern, ' ');
    }

    const rawTokens = text
        .replace(/(?:^|\s)-\w+/g, ' ')
        .replace(/[^\w\s-]/gi, ' ')
        .split(/\s+/)
        .filter(Boolean);

    const cleaned = [];
    const seenLower = new Set();
    for (const tok of rawTokens) {
        const low = tok.toLowerCase();
        if (low.length < 2) continue;
        if (SEO_NOISE_WORDS.has(low)) continue;
        if (/^\d+$/.test(low) && low.length <= 2) continue;
        if (seenLower.has(low)) continue;
        seenLower.add(low);
        cleaned.push(tok);
    }

    return cleaned.join(' ').trim();
}

/**
 * Membangun Query Umum Bertingkat (General Query Distiller v1.1.3):
 * - Tier 1 (Core Identity, 3-5 kata inti): Brand + Jenis Produk + Seri/Model
 * - Tier 2 (Broad Fallback, 2-3 kata): Brand + Jenis Produk Utama
 *
 * @param {string|object} productOrTitle
 * @param {object} [options={}]
 * @returns {{ tier1: string, tier2: string, tier2Variants: Array<string>, cleanedText: string }}
 */
function buildGeneralQueries(productOrTitle, options = {}) {
    const prod = (productOrTitle && typeof productOrTitle === 'object')
        ? productOrTitle
        : { title: typeof productOrTitle === 'string' ? productOrTitle : '' };
    const aiData = (options.aiData && typeof options.aiData === 'object')
        ? options.aiData
        : ((options.fingerprint && typeof options.fingerprint === 'object') ? options.fingerprint : {});

    const rawBrand = stripSeoNoise(String(aiData.brand || prod.brand || ''));
    const rawModel = stripSeoNoise(String(aiData.model || prod.model || ''));
    const rawCategory = stripSeoNoise(String(aiData.category || prod.category || ''));
    const rawTitle = String(prod.title || aiData.clean_query || aiData.search_query || '');
    const strippedTitle = stripSeoNoise(rawTitle);

    const titleTokens = strippedTitle ? strippedTitle.split(/\s+/).filter(Boolean) : [];
    const tier1Tokens = [];
    const seenLower = new Set();
    const seenTypeGroups = new Set();
    const alternateTypes = [];

    const pushCoreToken = (tok, allowDuplicateType = false) => {
        if (!tok) return;
        const low = tok.toLowerCase();
        if (low.length < 2 || SEO_NOISE_WORDS.has(low) || seenLower.has(low)) return;
        const typeGroup = findProductTypeGroup(low);
        if (typeGroup && !allowDuplicateType) {
            if (seenTypeGroups.has(typeGroup)) {
                alternateTypes.push(formatQueryToken(tok));
                return;
            }
            seenTypeGroups.add(typeGroup);
        }
        seenLower.add(low);
        tier1Tokens.push(formatQueryToken(tok));
    };

    if (rawBrand) {
        rawBrand.split(/\s+/).slice(0, 2).forEach(t => pushCoreToken(t));
    }

    const primaryCategoryWord = rawCategory ? rawCategory.split(/\s+/)[0] : '';
    const titleTypeWord = titleTokens.find(t => findProductTypeGroup(t) !== null) || '';
    const primaryType = primaryCategoryWord || titleTypeWord;

    if (rawBrand && rawModel) {
        if (primaryType) pushCoreToken(primaryType);
        rawModel.split(/\s+/).slice(0, 3).forEach(t => pushCoreToken(t));
    } else {
        for (const t of titleTokens) {
            pushCoreToken(t);
        }
        if (primaryCategoryWord) {
            pushCoreToken(primaryCategoryWord);
        }
    }

    const coreTier1List = tier1Tokens.slice(0, 5);
    const tier1 = coreTier1List.join(' ').trim() || cleanText(rawTitle).split(/\s+/).slice(0, 4).join(' ') || 'produk';

    // Tier 2 (Broad Fallback 2-3 kata): Brand + Jenis Produk Utama
    const brandToken = rawBrand
        ? rawBrand.split(/\s+/).slice(0, 1).map(formatQueryToken)[0]
        : (coreTier1List.find(t => findProductTypeGroup(t) === null) || coreTier1List[0] || '');
    const typeToken = primaryType
        ? formatQueryToken(primaryType)
        : (coreTier1List.find(t => findProductTypeGroup(t) !== null) || coreTier1List[1] || '');

    const tier2Parts = [];
    if (brandToken) tier2Parts.push(brandToken);
    if (typeToken && typeToken.toLowerCase() !== brandToken.toLowerCase()) {
        tier2Parts.push(typeToken);
    }
    if (tier2Parts.length < 2) {
        for (const t of coreTier1List) {
            if (!tier2Parts.some(p => p.toLowerCase() === t.toLowerCase())) {
                tier2Parts.push(t);
            }
            if (tier2Parts.length >= 2) break;
        }
    }

    const tier2 = tier2Parts.slice(0, 3).join(' ').trim() || tier1;
    const tier2Variants = [tier2];
    if (brandToken && alternateTypes.length > 0) {
        for (const altType of alternateTypes) {
            const altQuery = `${brandToken} ${altType}`.trim();
            if (!tier2Variants.some(v => v.toLowerCase() === altQuery.toLowerCase())) {
                tier2Variants.push(altQuery);
            }
        }
    }

    return {
        tier1,
        tier2,
        tier2Variants: tier2Variants.slice(0, 3),
        cleanedText: strippedTitle
    };
}

const NEGATIVE_TERMS_BY_CATEGORY = {
    laptop: [
        '-tas', '-sleeve', '-case', '-skin', '-stand', '-cooler',
        '-charger', '-adaptor', '-keyboard protector', '-stiker'
    ],
    ram: [
        '-caddy', '-enclosure', '-baut', '-bracket', '-obeng'
    ],
    kasur: [
        '-angin', '-tiup', '-pompa', '-cover', '-sprei', '-seprai', '-sarung', '-pelindung'
    ],
    smartphone: [
        '-case', '-casing', '-silicone', '-tempered glass', '-antigores',
        '-charger', '-kabel data', '-dus box', '-strap'
    ]
};

/**
 * Kamus sinonim dan normalisasi lokal Indonesia (ADR-12 / T4.13)
 */
const SYNONYM_DICTIONARY = [
    // Ukuran kasur / springbed
    { pattern: /\b(?:160\s*x\s*200|160x200)\b/i, variants: ['queen', 'no 2', 'nomor 2'] },
    { pattern: /\b(?:180\s*x\s*200|180x200)\b/i, variants: ['king', 'no 1', 'nomor 1'] },
    { pattern: /\b(?:120\s*x\s*200|120x200)\b/i, variants: ['super single', 'no 3', 'nomor 3'] },
    { pattern: /\b(?:200\s*x\s*200|200x200)\b/i, variants: ['super king', 'extra king'] },
    { pattern: /\bqueen\b/i, variants: ['160x200', 'no 2'] },
    { pattern: /\bking\b/i, variants: ['180x200', 'no 1'] },
    // Jenis kasur
    { pattern: /\bkasur\b/i, variants: ['springbed', 'matras'] },
    { pattern: /\bspringbed\b|\bspring\s+bed\b/i, variants: ['kasur', 'matras'] },
    // Komputer / RAM
    { pattern: /\bram\s+laptop\b/i, variants: ['ram sodimm', 'memory sodimm'] },
    { pattern: /\bram\s+sodimm\b/i, variants: ['ram laptop', 'memori sodimm'] },
    { pattern: /\blaptop\b/i, variants: ['notebook'] },
    { pattern: /\bnotebook\b/i, variants: ['laptop'] },
    // Smartphone
    { pattern: /\bsmartphone\b/i, variants: ['hp', 'ponsel'] },
    { pattern: /\bhp\b/i, variants: ['smartphone', 'handphone'] }
];

/**
 * Menghasilkan 2-3 kueri variasi semantik deterministik berbasis sinonim lokal dan penamaan marketplace
 * @param {object} productFingerprint 
 * @returns {Array<string>}
 */
function generateDeterministicVariants(productFingerprint) {
    const fp = (productFingerprint && typeof productFingerprint === 'object') ? productFingerprint : {};
    const brand = cleanText(fp.brand);
    const model = cleanText(fp.model);
    const category = cleanText(fp.category);
    const titleCleaned = cleanTitle(fp.title);
    const specs = extractSpecsList(fp.keySpecs);
    const mainSpecs = specs.slice(0, 2).join(' ');

    const baseAnchor = cleanText(`${brand} ${model || titleCleaned || category || 'produk'}`);
    const variantsSet = new Set();

    // 1. Coba substitusi aturan sinonim pada teks gabungan
    const textToMatch = `${baseAnchor} ${mainSpecs}`.toLowerCase();
    for (const rule of SYNONYM_DICTIONARY) {
        if (rule.pattern.test(textToMatch)) {
            for (const synonym of rule.variants) {
                const replaced = cleanText(textToMatch.replace(rule.pattern, synonym));
                if (replaced && replaced !== textToMatch) {
                    variantsSet.add(replaced);
                    if (variantsSet.size >= 3) break;
                }
            }
        }
        if (variantsSet.size >= 3) break;
    }

    // 2. Jika varian masih kurang dari 2, tambahkan variasi struktural umum
    if (variantsSet.size < 2) {
        if (brand && model) {
            if (category) variantsSet.add(cleanText(`${category} ${brand} ${model}`));
            if (mainSpecs) variantsSet.add(cleanText(`${brand} ${model} ${mainSpecs}`));
        } else if (titleCleaned) {
            variantsSet.add(cleanText(`${brand} ${titleCleaned}`));
            if (category) variantsSet.add(cleanText(`${category} ${titleCleaned}`));
        }
    }

    // 3. Fallback jika masih kosong
    if (variantsSet.size === 0) {
        variantsSet.add(baseAnchor || 'produk');
        if (mainSpecs) variantsSet.add(cleanText(`${baseAnchor} ${mainSpecs}`));
    }

    const result = Array.from(variantsSet).filter(v => v && v.length >= 2).slice(0, 3);
    return result;
}

/**
 * Membersihkan string teks dari simbol aneh dan spasi berlebih
 * @param {string} str 
 * @returns {string}
 */
function cleanText(str) {
    if (!str || typeof str !== 'string') return '';
    return str
        .replace(/(?:^|\s)-\w+/g, ' ')
        .replace(/[^\w\s-]/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Membersihkan judul produk mentah dari kata-kata marketing sampah
 * @param {string} rawTitle 
 * @returns {string}
 */
function cleanTitle(rawTitle) {
    if (!rawTitle || typeof rawTitle !== 'string') return '';
    // Potong klausa bonus di belakang judul (mis. "+ Bonus 2 Bantal", "Free Pouch") jika bagian depan sudah bermakna
    const withoutBonusTail = rawTitle.replace(/\s+(?:\+|bonus|gratis|free|hadiah|include|termasuk)\b.*$/i, (match, offset) => {
        const prefix = rawTitle.slice(0, offset).trim();
        return prefix.split(/\s+/).length >= 2 ? '' : match;
    });
    const words = withoutBonusTail.toLowerCase()
        .replace(/[^\w\s]/g, ' ')
        .split(/\s+/)
        .filter(w => w.length >= 2 && !STOP_WORDS_MARKETING.has(w));
    return cleanText(words.slice(0, 6).join(' '));
}

/**
 * Mengurai keySpecs dari berbagai kemungkinan format (object, array, string)
 * @param {object|Array|string} keySpecsInput 
 * @returns {Array<string>}
 */
function extractSpecsList(keySpecsInput) {
    if (!keySpecsInput) return [];

    if (Array.isArray(keySpecsInput)) {
        return keySpecsInput
            .filter(Boolean)
            .map(s => cleanText(String(s)))
            .filter(Boolean);
    }

    if (typeof keySpecsInput === 'object') {
        return Object.values(keySpecsInput)
            .filter(Boolean)
            .map(s => cleanText(String(s)))
            .filter(Boolean);
    }

    if (typeof keySpecsInput === 'string') {
        return cleanText(keySpecsInput).split(/\s+/).filter(Boolean);
    }

    return [];
}

/**
 * Mengidentifikasi kategori normalisasi untuk negative terms
 * @param {string} category 
 * @param {string} textContext 
 * @returns {string|null}
 */
function detectCategoryKey(category, textContext = '') {
    const combined = `${category || ''} ${textContext || ''}`.toLowerCase();
    if (combined.includes('laptop') || combined.includes('notebook') || combined.includes('macbook')) {
        return 'laptop';
    }
    if (combined.includes('ram') || combined.includes('memory') || combined.includes('sodimm') || combined.includes('longdimm')) {
        return 'ram';
    }
    if (combined.includes('kasur') || combined.includes('springbed') || combined.includes('spring bed') || combined.includes('matras') || combined.includes('bedding')) {
        return 'kasur';
    }
    if (combined.includes('smartphone') || combined.includes('hp') || combined.includes('ponsel') || combined.includes('iphone') || combined.includes('galaxy')) {
        return 'smartphone';
    }
    return null;
}

/**
 * Membangun query pencarian bertingkat dan daftar kata negatif
 * 
 * @param {object} productFingerprint - { brand, model, category, keySpecs, title }
 * @param {object} [options={}] - { aiVariants?: Array<string> }
 * @returns {{ tier1: string, tier2: string, tier3: string, semanticVariants: Array<string>, negatives: Array<string> }}
 */
function buildQueries(productFingerprint, options = {}) {
    const fp = (productFingerprint && typeof productFingerprint === 'object') ? productFingerprint : {};

    const brand = cleanText(fp.brand);
    const model = cleanText(fp.model);
    const category = cleanText(fp.category);
    const titleCleaned = cleanTitle(fp.title);
    const specs = extractSpecsList(fp.keySpecs);

    const allSpecsStr = specs.join(' ');
    const mainSpecsStr = specs.slice(0, 2).join(' ');

    let tier1 = '';
    let tier2 = '';
    let tier3 = '';

    // Kasus 1: Brand & Model tersedia (Ideal)
    if (brand && model) {
        tier1 = cleanText(`${brand} ${model} ${allSpecsStr}`);
        tier2 = cleanText(`${brand} ${model} ${mainSpecsStr}`);
        tier3 = cleanText(`${brand} ${category || ''} ${mainSpecsStr}`);
    } else if (brand) {
        // Kasus 2: Model kosong, hanya Brand
        const fallbackAnchor = titleCleaned || category || 'produk';
        tier1 = cleanText(`${brand} ${fallbackAnchor} ${allSpecsStr}`);
        tier2 = cleanText(`${brand} ${fallbackAnchor}`);
        tier3 = cleanText(`${brand} ${category || 'produk'}`);
    } else {
        // Kasus 3: Brand & Model kosong (Fallback Judul / Kategori)
        const baseQuery = titleCleaned || category || 'produk';
        tier1 = cleanText(`${baseQuery} ${allSpecsStr}`);
        tier2 = cleanText(`${baseQuery} ${mainSpecsStr}`);
        tier3 = cleanText(baseQuery);
    }

    // Jaminan Absolut: Query tidak pernah kosong
    const ultimateFallback = titleCleaned || category || 'produk';
    if (!tier1) tier1 = ultimateFallback;
    if (!tier2) tier2 = tier1;
    if (!tier3) tier3 = tier2;

    // Hasilkan variasi semantik (menggunakan AI variants jika ada, atau fallback deterministik) (ADR-12)
    const semanticVariants = (Array.isArray(options.aiVariants) && options.aiVariants.length >= 2)
        ? options.aiVariants.slice(0, 3)
        : generateDeterministicVariants(fp);

    // Ambil negative terms berdasarkan kategori
    const catKey = detectCategoryKey(category, `${brand} ${model} ${fp.title || ''}`);
    const negatives = catKey && NEGATIVE_TERMS_BY_CATEGORY[catKey]
        ? [...NEGATIVE_TERMS_BY_CATEGORY[catKey]]
        : [];

    const general = buildGeneralQueries(fp, options);

    return {
        tier1,
        tier2,
        tier3,
        generalTier1: general.tier1,
        generalTier2: general.tier2,
        generalTier2Variants: general.tier2Variants,
        semanticVariants,
        negatives
    };
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        buildQueries,
        buildGeneralQueries,
        stripSeoNoise,
        cleanText,
        cleanTitle,
        generateDeterministicVariants,
        SYNONYM_DICTIONARY,
        NEGATIVE_TERMS_BY_CATEGORY
    };
}
const _win = typeof window !== 'undefined' ? window : root;
if (_win) {
    _win.QueryBuilder = {
        buildQueries,
        buildGeneralQueries,
        stripSeoNoise,
        cleanText,
        cleanTitle,
        generateDeterministicVariants,
        SYNONYM_DICTIONARY,
        NEGATIVE_TERMS_BY_CATEGORY
    };
}
})(typeof globalThis !== 'undefined' ? globalThis : this);
