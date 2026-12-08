/**
 * backend/test/dev-auth-bypass.test.js (Task T6.8)
 *
 * Menguji keamanan dan perilaku Local Auth Bypass Mode:
 * 1. auth-middleware meloloskan dev-local-bypass-token & localhost tanpa header saat DEV_AUTH_BYPASS=true dan NODE_ENV=development
 * 2. auth-middleware MENOLAK (HTTP 401) dev-local-bypass-token saat NODE_ENV=production meskipun DEV_AUTH_BYPASS=true
 * 3. auth-middleware MENOLAK (HTTP 401) saat DEV_AUTH_BYPASS tidak aktif
 * 4. ensureDevUser melakukan provisioning ke Supabase Admin atau fallback UUID tetap 00000000-0000-4000-8000-000000000001
 */

const { describe, it, before, after, afterEach } = require('node:test');
const assert = require('node:assert');
const {
    DEV_BYPASS_TOKEN,
    DEV_TESTER_ID,
    DEV_TESTER_EMAIL,
    ensureDevUser,
    InMemoryStore,
    createDataRepository
} = require('../src/lib/supabase.js');
const { createApp } = require('../src/server.js');

describe('Task T6.8 — Local Auth Bypass Security & Auto-Provisioning Test Suite', () => {
    const origNodeEnv = process.env.NODE_ENV;
    const origDevBypass = process.env.DEV_AUTH_BYPASS;

    let server = null;
    let baseUrl = '';
    const store = new InMemoryStore();
    const repo = createDataRepository({ memoryStore: store });

    before(async () => {
        const app = createApp({
            repo,
            verifyToken: async () => null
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

    afterEach(() => {
        if (origNodeEnv === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = origNodeEnv;

        if (origDevBypass === undefined) delete process.env.DEV_AUTH_BYPASS;
        else process.env.DEV_AUTH_BYPASS = origDevBypass;
    });

    it('auth-middleware harus meloloskan dev-local-bypass-token dan localhost saat DEV_AUTH_BYPASS=true dan NODE_ENV=development', async () => {
        process.env.NODE_ENV = 'development';
        process.env.DEV_AUTH_BYPASS = 'true';

        // 1. Dengan Bearer dev-local-bypass-token
        const resToken = await fetch(`${baseUrl}/api/watchlist`, {
            headers: { 'Authorization': `Bearer ${DEV_BYPASS_TOKEN}` }
        });
        assert.strictEqual(resToken.status, 200);
        const dataToken = await resToken.json();
        assert.strictEqual(dataToken.success, true);

        // 2. Request dari localhost tanpa header Authorization
        const resLocalhost = await fetch(`${baseUrl}/api/gear`);
        assert.strictEqual(resLocalhost.status, 200);
        const dataLocal = await resLocalhost.json();
        assert.strictEqual(dataLocal.success, true);

        // Pastikan user tersimpan di store dengan ID tetap
        assert.ok(store.users.has(DEV_TESTER_ID), 'Dev tester user wajib ter-upsert ke store');
        assert.strictEqual(store.users.get(DEV_TESTER_ID).email, DEV_TESTER_EMAIL);
    });

    it('auth-middleware WAJIB MENOLAK (HTTP 401) dev-local-bypass-token saat NODE_ENV=production meskipun DEV_AUTH_BYPASS=true', async () => {
        process.env.NODE_ENV = 'production';
        process.env.DEV_AUTH_BYPASS = 'true';

        const resToken = await fetch(`${baseUrl}/api/watchlist`, {
            headers: { 'Authorization': `Bearer ${DEV_BYPASS_TOKEN}` }
        });
        assert.strictEqual(resToken.status, 401);

        const resNoHeader = await fetch(`${baseUrl}/api/gear`);
        assert.strictEqual(resNoHeader.status, 401);
    });

    it('auth-middleware WAJIB MENOLAK (HTTP 401) dev-local-bypass-token saat DEV_AUTH_BYPASS mati', async () => {
        process.env.NODE_ENV = 'development';
        process.env.DEV_AUTH_BYPASS = 'false';

        const res = await fetch(`${baseUrl}/api/watchlist`, {
            headers: { 'Authorization': `Bearer ${DEV_BYPASS_TOKEN}` }
        });
        assert.strictEqual(res.status, 401);
    });

    it('ensureDevUser harus membuat auth user + upsert public.users saat Supabase Admin client tersedia', async () => {
        process.env.NODE_ENV = 'development';
        process.env.DEV_AUTH_BYPASS = 'true';

        let createdEmail = null;
        let upsertedUser = null;

        const mockAdminClient = {
            auth: {
                admin: {
                    listUsers: async () => ({ data: { users: [] } }),
                    createUser: async (payload) => {
                        createdEmail = payload.email;
                        return { data: { user: { id: 'cloud-dev-uuid-123', email: payload.email } } };
                    }
                }
            },
            from: (table) => ({
                upsert: async (row) => {
                    if (table === 'users') upsertedUser = row;
                    return { error: null };
                }
            })
        };

        const devUser = await ensureDevUser({ adminClient: mockAdminClient, forceRefresh: true });
        assert.strictEqual(devUser.id, 'cloud-dev-uuid-123');
        assert.strictEqual(createdEmail, DEV_TESTER_EMAIL);
        assert.strictEqual(upsertedUser.id, 'cloud-dev-uuid-123');
        assert.strictEqual(upsertedUser.email, DEV_TESTER_EMAIL);
    });
});
