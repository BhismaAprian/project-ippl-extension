/**
 * backend/src/services/tryon-router.js (Task T6.5)
 *
 * Router Polimorfik Adaptive Try-On & "My Gear" Compatibility Guard (FR-29 / NFR-15):
 * 1. FACE_SKINCARE: kategori skincare, makeup, kacamata (Groq / YouCam opsional / fallback lokal)
 * 2. BODY_ROOM_SCALE: kategori fashion, kasur, furnitur (pratinjau komposisi + panduan skala dimensi)
 * 3. MY_GEAR_COMPATIBILITY: kategori laptop, ram, komponen, aksesoris (pencocokan deterministik
 *    dengan normalisasi nilai spesifikasi seperti "160 x 200" -> "160x200" & "ddr4" -> "DDR4")
 */

const axios = require('axios');
const { callGroqJson } = require('./bundler-service.js');

const FACE_CATEGORIES = new Set(['skincare', 'makeup', 'kacamata', 'beauty']);
const SCALE_CATEGORIES = new Set(['fashion', 'kasur', 'furnitur', 'furniture', 'pakaian', 'sprei']);
const GEAR_CATEGORIES = new Set(['laptop', 'ram', 'komponen', 'aksesoris', 'storage', 'elektronik', 'ssd', 'psu']);

const ILLUSTRATIVE_DISCLAIMER = 'Simulasi visual dan analisis bersifat ilustratif serta informatif. Verifikasi ulang deskripsi, ukuran fisik, dan bahan aktif pada halaman toko resmi sebelum bertransaksi.';

const KEY_ALIASES = {
    ram_type: 'memory_type',
    tipe_ram: 'memory_type',
    memory: 'memory_type',
    memory_type: 'memory_type',
    ddr: 'memory_type',
    form_factor: 'form_factor',
    slot: 'form_factor',
    ukuran: 'size',
    dimensi: 'size',
    dimensions: 'size',
    size: 'size',
    mattress_size: 'size',
    ukuran_kasur: 'size',
    socket: 'socket',
    interface: 'interface',
    port: 'interface'
};

/**
 * Menormalkan satu nilai spesifikasi agar konsisten untuk pencocokan deterministik.
 * - "160 x 200 cm" / "160 x 200" -> "160x200"
 * - "ddr4" / "DDR 4" -> "DDR4"
 * - "so-dimm" / "so dimm" -> "SODIMM"
 */
function normalizeSpecValue(key, rawValue) {
    if (rawValue === null || rawValue === undefined) return '';
    let str = String(rawValue).trim();
    if (!str) return '';

    // Normalisasi pola dimensi (misal "160 x 200", "160 X 200 cm")
    const dimMatch = str.match(/(\d+(?:\.\d+)?)\s*[xX×]\s*(\d+(?:\.\d+)?)(?:\s*[xX×]\s*(\d+(?:\.\d+)?))?/);
    if (dimMatch) {
        const parts = [dimMatch[1], dimMatch[2], dimMatch[3]].filter(Boolean);
        return parts.join('x').toLowerCase();
    }

    const lower = str.toLowerCase().replace(/\s+/g, ' ').trim();

    // Normalisasi standar tipe memori
    const ddrMatch = lower.match(/\b(lpddr\d[x]?|ddr\s*\d)\b/i);
    if (ddrMatch) {
        return ddrMatch[1].replace(/\s+/g, '').toUpperCase();
    }

    // Normalisasi form factor RAM
    if (/so[\s\-]?dimm/i.test(lower)) return 'SODIMM';
    if (/\bu[\s\-]?dimm\b|\bdimm\b/i.test(lower) && !/sodimm/i.test(lower)) return 'DIMM';

    if (key === 'interface' || key === 'socket') {
        return lower.replace(/\s+/g, '').toUpperCase();
    }

    return lower;
}

/**
 * Menormalkan seluruh map spesifikasi produk atau user_gear.
 * @param {Record<string, unknown>} specs
 * @returns {Record<string, string>}
 */
function normalizeSpecMap(specs = {}) {
    const out = {};
    if (!specs || typeof specs !== 'object') return out;

    for (const [rawKey, rawVal] of Object.entries(specs)) {
        const cleanKey = String(rawKey).trim().toLowerCase().replace(/[\s\-]+/g, '_');
        const canonicalKey = KEY_ALIASES[cleanKey] || cleanKey;
        const normalizedVal = normalizeSpecValue(canonicalKey, rawVal);
        if (normalizedVal) {
            out[canonicalKey] = normalizedVal;
        }
    }
    return out;
}

/**
 * Mengekstrak spesifikasi tersirat dari judul produk jika specifications kosong.
 */
function inferSpecsFromTitle(title = '') {
    const inferred = {};
    const lower = String(title).toLowerCase();

    const ddr = lower.match(/\b(lpddr\d[x]?|ddr\s*\d)\b/i);
    if (ddr) inferred.memory_type = ddr[1].replace(/\s+/g, '').toUpperCase();

    if (/so[\s\-]?dimm/i.test(lower)) inferred.form_factor = 'SODIMM';
    else if (/\bdimm\b/i.test(lower)) inferred.form_factor = 'DIMM';

    const dim = lower.match(/(\d{2,3})\s*[xX×]\s*(\d{2,3})/);
    if (dim) inferred.size = `${dim[1]}x${dim[2]}`;

    return inferred;
}

/**
 * Menentukan mode Try-On berdasarkan kategori produk.
 */
function resolveTryOnMode(category = '', requestedMode = null) {
    if (requestedMode && ['FACE_SKINCARE', 'BODY_ROOM_SCALE', 'MY_GEAR_COMPATIBILITY'].includes(requestedMode)) {
        return requestedMode;
    }
    const cat = String(category || '').trim().toLowerCase();
    if (FACE_CATEGORIES.has(cat)) return 'FACE_SKINCARE';
    if (SCALE_CATEGORIES.has(cat)) return 'BODY_ROOM_SCALE';
    if (GEAR_CATEGORIES.has(cat)) return 'MY_GEAR_COMPATIBILITY';
    return 'MY_GEAR_COMPATIBILITY';
}

/**
 * Adapter modular untuk YouCam / Perfect Corp API jika YOUCAM_API_KEY tersedia.
 */
async function callYouCamAdapter({ photoDataUrl, category, product }, options = {}) {
    const apiKey = (options.youcamApiKey ?? process.env.YOUCAM_API_KEY ?? '').trim();
    const apiUrl = options.youcamUrl || process.env.YOUCAM_API_URL || '';
    if (!apiKey || !apiUrl) {
        return null;
    }
    const httpPost = options.httpPost || ((url, body, cfg) => axios.post(url, body, cfg));
    try {
        const res = await httpPost(
            apiUrl,
            {
                category,
                image: photoDataUrl,
                product_title: product?.title || ''
            },
            {
                headers: {
                    'Authorization': `Bearer ${apiKey}`,
                    'Content-Type': 'application/json'
                },
                timeout: options.timeoutMs || 15000
            }
        );
        return res?.data || null;
    } catch (err) {
        console.warn(`[TryOnRouter:YouCam] Adapter gagal (${err.message}), beralih ke analisis lokal.`);
        return null;
    }
}

/**
 * Evaluasi deterministik kecocokan produk terhadap daftar user_gear milik pengguna.
 */
function evaluateGearCompatibility(product = {}, gearList = []) {
    const titleSpecs = inferSpecsFromTitle(product.title || '');
    const productSpecs = {
        ...titleSpecs,
        ...normalizeSpecMap(product.specifications || {})
    };

    if (!Array.isArray(gearList) || gearList.length === 0) {
        return {
            compatibilityStatus: 'NO_GEAR_SAVED',
            productSpecs,
            matches: [],
            mismatches: [],
            summary: 'Belum ada perangkat atau ukuran tersimpan di My Gear untuk dicocokkan.'
        };
    }

    const matches = [];
    const mismatches = [];

    for (const gear of gearList) {
        const gearSpecs = normalizeSpecMap(gear.specifications || {});
        const sharedKeys = Object.keys(productSpecs).filter(k => gearSpecs[k] !== undefined);
        if (sharedKeys.length === 0) continue;

        const gearMismatches = [];
        const gearMatches = [];

        for (const k of sharedKeys) {
            if (productSpecs[k] === gearSpecs[k]) {
                gearMatches.push({ attribute: k, value: productSpecs[k] });
            } else {
                gearMismatches.push({
                    attribute: k,
                    expectedByGear: gearSpecs[k],
                    productValue: productSpecs[k]
                });
            }
        }

        if (gearMismatches.length > 0) {
            mismatches.push({
                gearId: gear.id,
                gearName: gear.gear_name,
                details: gearMismatches
            });
        } else if (gearMatches.length > 0) {
            matches.push({
                gearId: gear.id,
                gearName: gear.gear_name,
                details: gearMatches
            });
        }
    }

    let compatibilityStatus = 'PARTIAL';
    let summary = 'Tidak ada atribut teknis yang bertentangan secara langsung, periksa kembali dimensi atau konektor.';

    if (mismatches.length > 0) {
        compatibilityStatus = 'INCOMPATIBLE';
        const first = mismatches[0].details[0];
        summary = `Tidak cocok dengan ${mismatches[0].gearName}: membutuhkan ${first.attribute} "${first.expectedByGear}", sedangkan produk "${first.productValue}".`;
    } else if (matches.length > 0) {
        compatibilityStatus = 'COMPATIBLE';
        summary = `Cocok dengan ${matches[0].gearName} pada atribut: ${matches[0].details.map(d => `${d.attribute}=${d.value}`).join(', ')}.`;
    }

    return {
        compatibilityStatus,
        productSpecs,
        matches,
        mismatches,
        summary
    };
}

class TryOnRouter {
    constructor({ repo, groqCaller = callGroqJson, youcamCaller = callYouCamAdapter } = {}) {
        this.repo = repo;
        this.groqCaller = groqCaller;
        this.youcamCaller = youcamCaller;
    }

    async analyze({ userId, category, mode: requestedMode, product = {}, photoDataUrl = null, photoPath = null, skinProfile = {} }) {
        const mode = resolveTryOnMode(category, requestedMode);
        const gearList = userId && this.repo ? await this.repo.listUserGear(userId) : [];

        // Opsional simpan sementara referensi foto privat di bucket tryon-uploads
        let storedPhotoPath = null;
        if (photoPath && userId && this.repo) {
            storedPhotoPath = await this.repo.saveTryOnPhoto({
                user_id: userId,
                photoPath,
                buffer: photoDataUrl ? Buffer.from(photoDataUrl.split(',')[1] || '', 'base64') : Buffer.from(''),
                metadata: { category, ephemeral: true }
            });
        }

        if (mode === 'FACE_SKINCARE') {
            const youcamResult = photoDataUrl
                ? await this.youcamCaller({ photoDataUrl, category, product })
                : null;

            const ingredientsText = String(product.ingredients || product.description || product.title || '');
            const skinType = String(skinProfile?.skin_type || skinProfile?.skinType || 'normal').toLowerCase();

            let aiSkinAnalysis = null;
            if (!youcamResult) {
                aiSkinAnalysis = await this.groqCaller(
                    'Anda adalah analis kecocokan bahan skincare & kosmetik. Kembalikan JSON: { "suitabilityScore": 0-100, "ingredientNotes": ["..."], "simulationSummary": "..." } dalam Bahasa Indonesia.',
                    JSON.stringify({ productTitle: product.title, ingredientsText, skinType, hasPhoto: Boolean(photoDataUrl) })
                );
            }

            const hasAlcoholOrFragrance = /\b(alcohol denat|fragrance|parfum|menthol)\b/i.test(ingredientsText);
            const fallbackScore = (skinType.includes('sensitif') || skinType.includes('kering')) && hasAlcoholOrFragrance ? 58 : 84;
            const fallbackNotes = hasAlcoholOrFragrance
                ? ['Mengandung alkohol/pewangi yang perlu diuji tempel pada kulit sensitif.']
                : ['Komposisi umum relatif aman untuk profil kulit yang dipilih.'];

            return {
                mode,
                providerUsed: youcamResult ? 'youcam-api' : (aiSkinAnalysis ? 'groq-vision-llm' : 'local-ingredient-analyzer'),
                suitabilityScore: youcamResult?.score ?? aiSkinAnalysis?.suitabilityScore ?? fallbackScore,
                ingredientNotes: aiSkinAnalysis?.ingredientNotes || fallbackNotes,
                beforeAfterSimulation: {
                    previewUrl: youcamResult?.preview_url || photoDataUrl || null,
                    filterMode: category === 'kacamata' ? 'frame-overlay-illustrative' : 'skin-tone-illustrative',
                    summary: aiSkinAnalysis?.simulationSummary || 'Pratinjau simulasi ilustratif selesai diproses tanpa menyimpan data permanen publik.'
                },
                storedPhotoPath,
                disclaimer: ILLUSTRATIVE_DISCLAIMER
            };
        }

        if (mode === 'BODY_ROOM_SCALE') {
            const normalizedSpecs = {
                ...inferSpecsFromTitle(product.title || ''),
                ...normalizeSpecMap(product.specifications || {})
            };
            const gearCheck = evaluateGearCompatibility({ ...product, specifications: normalizedSpecs }, gearList);

            return {
                mode,
                providerUsed: 'local-dimension-compositor',
                dimensionGuide: {
                    detectedDimensions: normalizedSpecs.size || normalizedSpecs.dimensions || 'Belum tercantum',
                    allNormalizedSpecs: normalizedSpecs,
                    scaleNote: normalizedSpecs.size
                        ? `Pastikan area ruangan atau pasangan produk Anda sesuai dengan ukuran ${normalizedSpecs.size}.`
                        : 'Ukuran spesifik tidak tercantum pada spesifikasi produk.'
                },
                compositePreview: {
                    backgroundPhotoProvided: Boolean(photoDataUrl),
                    overlayImageUrl: product.imageUrl || product.image_url || null,
                    aspectGuide: normalizedSpecs.size || '1:1'
                },
                gearCheck,
                storedPhotoPath,
                disclaimer: ILLUSTRATIVE_DISCLAIMER
            };
        }

        // Mode 3: MY_GEAR_COMPATIBILITY
        const gearCheck = evaluateGearCompatibility(product, gearList);
        return {
            mode: 'MY_GEAR_COMPATIBILITY',
            providerUsed: 'deterministic-gear-guard',
            ...gearCheck,
            storedPhotoPath,
            disclaimer: ILLUSTRATIVE_DISCLAIMER
        };
    }

    async deletePhoto(userId, photoPath) {
        if (!this.repo) return false;
        return this.repo.deleteTryOnPhoto(userId, photoPath);
    }
}

module.exports = {
    ILLUSTRATIVE_DISCLAIMER,
    normalizeSpecValue,
    normalizeSpecMap,
    inferSpecsFromTitle,
    resolveTryOnMode,
    evaluateGearCompatibility,
    callYouCamAdapter,
    TryOnRouter
};
