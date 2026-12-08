/**
 * backend/test/adaptive-tryon.test.js (Task T6.5)
 *
 * Menguji:
 * 1. Normalisasi atribut My Gear ("160 x 200" -> "160x200", "ddr4" -> "DDR4", "so-dimm" -> "SODIMM")
 * 2. Mode 3 (My Gear Compatibility Guard): deteksi DDR4 vs DDR5 & ukuran kasur/sprei
 * 3. Mode 1 (Face & Skincare) dan Mode 2 (Body & Room Scale) + disclaimer ilustratif
 * 4. Penghapusan foto permanen (DELETE /api/tryon/photo)
 */

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert');
const {
    normalizeSpecValue,
    normalizeSpecMap,
    evaluateGearCompatibility,
    ILLUSTRATIVE_DISCLAIMER
} = require('../src/services/tryon-router.js');
const { InMemoryStore, createDataRepository } = require('../src/lib/supabase.js');
const { createApp } = require('../src/server.js');

describe('Task T6.5 — Adaptive Try-On & My Gear Compatibility Guard Test Suite', () => {
    it('normalizeSpecValue & normalizeSpecMap harus menormalkan dimensi dan tipe RAM secara konsisten', () => {
        assert.strictEqual(normalizeSpecValue('size', '160 x 200 cm'), '160x200');
        assert.strictEqual(normalizeSpecValue('size', '180 X 200'), '180x200');
        assert.strictEqual(normalizeSpecValue('memory_type', 'ddr4'), 'DDR4');
        assert.strictEqual(normalizeSpecValue('memory_type', 'DDR 5'), 'DDR5');
        assert.strictEqual(normalizeSpecValue('form_factor', 'so-dimm'), 'SODIMM');

        const map = normalizeSpecMap({
            'Tipe RAM': 'ddr4',
            'Ukuran Kasur': '160 x 200'
        });
        assert.strictEqual(map.memory_type, 'DDR4');
        assert.strictEqual(map.size, '160x200');
    });

    it('evaluateGearCompatibility harus mendeteksi ketidakcocokan DDR4 vs DDR5 dan ukuran 160x200 vs 180x200', () => {
        const userGear = [
            {
                id: 'g1',
                gear_name: 'Laptop Kerja ASUS',
                category: 'laptop',
                specifications: { memory_type: 'ddr4', form_factor: 'so-dimm' }
            },
            {
                id: 'g2',
                gear_name: 'Kasur Kamar Utama',
                category: 'kasur',
                specifications: { size: '160 x 200' }
            }
        ];

        const incompatibleRam = evaluateGearCompatibility({
            title: 'RAM Laptop 16GB DDR5 4800MHz SODIMM',
            specifications: { memory_type: 'ddr5', form_factor: 'SODIMM' }
        }, userGear);
        assert.strictEqual(incompatibleRam.compatibilityStatus, 'INCOMPATIBLE');
        assert.strictEqual(incompatibleRam.mismatches[0].details[0].expectedByGear, 'DDR4');
        assert.strictEqual(incompatibleRam.mismatches[0].details[0].productValue, 'DDR5');

        const compatibleRam = evaluateGearCompatibility({
            title: 'Corsair 8GB DDR4 SODIMM',
            specifications: { memory_type: 'DDR 4', form_factor: 'so dimm' }
        }, userGear);
        assert.strictEqual(compatibleRam.compatibilityStatus, 'COMPATIBLE');

        const incompatibleBed = evaluateGearCompatibility({
            title: 'Sprei Katun Premium 180 x 200',
            specifications: { ukuran: '180 x 200' }
        }, userGear);
        assert.strictEqual(incompatibleBed.compatibilityStatus, 'INCOMPATIBLE');
        assert.strictEqual(incompatibleBed.mismatches[0].details[0].expectedByGear, '160x200');
        assert.strictEqual(incompatibleBed.mismatches[0].details[0].productValue, '180x200');
    });

    describe('Try-On Polymorphic Endpoints & Privacy Deletion', () => {
        let server = null;
        let baseUrl = '';
        const store = new InMemoryStore();
        const repo = createDataRepository({ memoryStore: store });

        before(async () => {
            await repo.ensureUser({ id: 'user-tryon-1', email: 'tryon@example.com' });
            await repo.addUserGear({
                user_id: 'user-tryon-1',
                gear_name: 'Laptop ThinkPad T14',
                category: 'laptop',
                specifications: { memory_type: 'ddr4', form_factor: 'sodimm' }
            });

            const app = createApp({
                repo,
                verifyToken: async (token) => (token === 'valid-jwt' ? { id: 'user-tryon-1', email: 'tryon@example.com' } : null),
                groqCaller: async () => null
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

        it('POST /api/tryon/analyze harus merutekan kategori skincare, kasur, dan ram secara polimorfik', async () => {
            // 1. Mode Skincare + foto sementara
            const skinRes = await fetch(`${baseUrl}/api/tryon/analyze`, {
                method: 'POST',
                headers: { 'Authorization': 'Bearer valid-jwt', 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    category: 'skincare',
                    product: { title: 'Toner Hydrating', ingredients: 'Alcohol Denat, Aqua' },
                    skinProfile: { skin_type: 'sensitif' },
                    photoDataUrl: 'data:image/jpeg;base64,ZmFrZQ==',
                    photoPath: 'selfie-1.jpg'
                })
            });
            assert.strictEqual(skinRes.status, 200);
            const skinData = await skinRes.json();
            assert.strictEqual(skinData.mode, 'FACE_SKINCARE');
            assert.strictEqual(skinData.disclaimer, ILLUSTRATIVE_DISCLAIMER);
            assert.ok(skinData.storedPhotoPath);

            // Hapus foto permanen
            const delRes = await fetch(`${baseUrl}/api/tryon/photo`, {
                method: 'DELETE',
                headers: { 'Authorization': 'Bearer valid-jwt', 'Content-Type': 'application/json' },
                body: JSON.stringify({ photoPath: 'selfie-1.jpg' })
            });
            assert.strictEqual(delRes.status, 200);
            const delData = await delRes.json();
            assert.strictEqual(delData.deleted, true);

            // 2. Mode Furnitur / Kasur
            const bedRes = await fetch(`${baseUrl}/api/tryon/analyze`, {
                method: 'POST',
                headers: { 'Authorization': 'Bearer valid-jwt', 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    category: 'kasur',
                    product: { title: 'Kasur Springbed', specifications: { size: '160 x 200' } }
                })
            });
            const bedData = await bedRes.json();
            assert.strictEqual(bedData.mode, 'BODY_ROOM_SCALE');
            assert.strictEqual(bedData.dimensionGuide.detectedDimensions, '160x200');

            // 3. Mode My Gear Compatibility Guard (DDR5 vs DDR4 tersimpan)
            const ramRes = await fetch(`${baseUrl}/api/tryon/analyze`, {
                method: 'POST',
                headers: { 'Authorization': 'Bearer valid-jwt', 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    category: 'ram',
                    product: { title: 'Kingston Fury 16GB DDR5 SODIMM' }
                })
            });
            const ramData = await ramRes.json();
            assert.strictEqual(ramData.mode, 'MY_GEAR_COMPATIBILITY');
            assert.strictEqual(ramData.compatibilityStatus, 'INCOMPATIBLE');
        });
    });
});
