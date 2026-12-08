/**
 * backend/test/supabase-schema.test.js (Task T6.1)
 *
 * Verifikasi skema migrasi SQL Phase 6 (7 tabel + RLS + bucket privat Try-On)
 * dan perilaku klien terpusat backend/src/lib/supabase.js.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const {
    buildCanonicalKey,
    InMemoryStore,
    createDataRepository,
    createSupabaseAdminClient
} = require('../src/lib/supabase.js');

const MIGRATION_PATH = path.join(__dirname, '../supabase/migrations/001_phase6_web_assistant.sql');

describe('Task T6.1 — Supabase Schema & Client Test Suite', () => {
    it('File migrasi SQL 001_phase6_web_assistant.sql harus memuat seluruh 7 tabel wajib beserta RLS aktif', () => {
        assert.ok(fs.existsSync(MIGRATION_PATH), 'File migrasi SQL harus ada');
        const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');

        const requiredTables = [
            'public.users',
            'public.user_gear',
            'public.products',
            'public.price_history',
            'public.watchlists',
            'public.bundles',
            'public.bundle_items'
        ];

        for (const table of requiredTables) {
            assert.ok(sql.includes(`CREATE TABLE IF NOT EXISTS ${table}`), `Tabel ${table} wajib didefinisikan`);
            assert.ok(sql.includes(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`), `RLS wajib aktif pada ${table}`);
        }

        // Verifikasi kolom kunci dan constraint penting
        assert.ok(sql.includes('skin_profile JSONB'), 'users harus memiliki skin_profile JSONB');
        assert.ok(sql.includes('notification_prefs JSONB'), 'users harus memiliki notification_prefs JSONB');
        assert.ok(sql.includes('canonical_key TEXT UNIQUE NOT NULL'), 'products harus memiliki canonical_key UNIQUE');
        assert.ok(sql.includes("CHECK (status IN ('DRAFT', 'READY_FOR_CHECKOUT'))"), 'bundles.status harus membatasi DRAFT | READY_FOR_CHECKOUT');
        assert.ok(sql.includes('auth.uid() = user_id'), 'Kebijakan RLS wajib memeriksa auth.uid() = user_id');
        assert.ok(sql.includes("'tryon-uploads'"), 'Bucket privat tryon-uploads wajib didefinisikan untuk privasi UU PDP');
        assert.ok(sql.includes('VALUES (\'tryon-uploads\', \'tryon-uploads\', FALSE)'), 'Bucket tryon-uploads wajib bersifat privat (public = FALSE)');
    });

    it('buildCanonicalKey harus konsisten dan unik per marketplace & itemId/URL', () => {
        const k1 = buildCanonicalKey('Tokopedia', '12345', 'https://www.tokopedia.com/a');
        const k2 = buildCanonicalKey('tokopedia', '12345', 'https://www.tokopedia.com/b');
        const k3 = buildCanonicalKey('lazada', null, 'https://www.lazada.co.id/p/item-1.html?spm=abc');
        const k4 = buildCanonicalKey('lazada', null, 'https://www.lazada.co.id/p/item-1.html?spm=xyz');

        assert.strictEqual(k1, 'tokopedia:12345');
        assert.strictEqual(k1, k2);
        assert.strictEqual(k3, k4, 'Query string pelacakan harus diabaikan pada fallback canonical_key');
    });

    it('createDataRepository harus melakukan upsert product, mencatat price_history, watchlist, user_gear, dan bundle', async () => {
        const store = new InMemoryStore();
        const repo = createDataRepository({ memoryStore: store });
        assert.strictEqual(repo.mode, 'memory');

        const user = { id: 'user-1', email: 'pembeli@example.com' };
        await repo.ensureUser(user);

        // 1. Upsert product + price_history
        const { product, pricePoint } = await repo.upsertProductAndPrice({
            marketplace: 'tokopedia',
            external_item_id: 'tp-999',
            url: 'https://www.tokopedia.com/official/ram-ddr4-8gb',
            title: 'Corsair Vengeance 8GB DDR4',
            brand: 'Corsair',
            category: 'ram',
            specifications: { memory_type: 'DDR4', capacity: '8GB' },
            price: 450000
        });
        assert.ok(product.id);
        assert.strictEqual(pricePoint.price, 450000);

        // 2. Watchlist
        const wl = await repo.upsertWatchlist({
            user_id: user.id,
            product_id: product.id,
            target_price: 400000
        });
        assert.strictEqual(wl.target_price, 400000);
        const list = await repo.listWatchlists(user.id);
        assert.strictEqual(list.length, 1);
        assert.strictEqual(list[0].latest_price, 450000);

        // 3. User Gear
        const gear = await repo.addUserGear({
            user_id: user.id,
            gear_name: 'ASUS Vivobook 14',
            category: 'laptop',
            specifications: { memory_type: 'DDR4', form_factor: 'SODIMM' }
        });
        assert.strictEqual(gear.gear_name, 'ASUS Vivobook 14');

        // 4. Bundle & transisi READY_FOR_CHECKOUT
        const bundle = await repo.saveBundle({
            user_id: user.id,
            title: 'Paket Upgrade RAM',
            budget_limit: 500000,
            items: [{
                product_id: product.id,
                marketplace: 'tokopedia',
                product_url: product.url,
                title: product.title,
                price: 450000,
                role_label: 'RAM Utama',
                selected_variant: '8GB DDR4'
            }]
        });
        assert.strictEqual(bundle.status, 'DRAFT');
        assert.strictEqual(bundle.total_estimated_price, 450000);

        const updated = await repo.updateBundleStatus(user.id, bundle.id, 'READY_FOR_CHECKOUT');
        assert.strictEqual(updated.status, 'READY_FOR_CHECKOUT');
        const pending = await repo.getPendingCheckoutBundles(user.id);
        assert.strictEqual(pending.length, 1);

        // 5. Hapus foto Try-On privat
        const photoKey = await repo.saveTryOnPhoto({ user_id: user.id, photoPath: 'face-1.jpg' });
        assert.ok(photoKey.includes(user.id));
        const deleted = await repo.deleteTryOnPhoto(user.id, 'face-1.jpg');
        assert.strictEqual(deleted, true);
    });

    it('createSupabaseAdminClient harus mengembalikan null dengan aman saat env belum diisi', () => {
        const client = createSupabaseAdminClient({ url: '', serviceRoleKey: '' });
        assert.strictEqual(client, null);
    });
});
