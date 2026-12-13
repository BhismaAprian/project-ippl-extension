'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const cloudClient = require(path.join(ROOT, 'extension/shared/supabase-cloud-client.js'));

function createMemoryStorage(initial = {}) {
    const store = { ...initial };
    return {
        _store: store,
        async get(keys) {
            if (!keys) return { ...store };
            const list = Array.isArray(keys) ? keys : [keys];
            const out = {};
            for (const k of list) {
                if (Object.prototype.hasOwnProperty.call(store, k)) {
                    out[k] = store[k];
                }
            }
            return out;
        },
        async set(obj) {
            Object.assign(store, obj);
        },
        async remove(keys) {
            const list = Array.isArray(keys) ? keys : [keys];
            for (const k of list) {
                delete store[k];
            }
        }
    };
}

test('v1.17 Account Isolation: clearAuthSession wajib menghapus seluruh cache workspace & sync queue ekstensi', async () => {
    const storage = createMemoryStorage({
        si_supabase_auth_session_v1: { accessToken: 'tok-a', userId: 'user-a', userEmail: 'a@example.com' },
        si_workspace_owner_user_id_v1: 'user-a',
        si_seller_projects_v1: { activeProjectId: 'p1', projects: [{ id: 'p1', name: 'Project A', products: [] }] },
        si_seller_keyword_research_v1: { s1: { id: 's1', keyword: 'hijab', source: 'cloud' } },
        si_shop_research_v1: { sh1: { id: 'sh1', shopName: 'Toko A', source: 'cloud' } },
        si_review_intelligence_v1: { 'product:1': { entityKey: 'product:1', reviews: [] } },
        si_cloud_sync_queue_v1: [{ opKey: 'k1', opType: 'seller_project', payload: {} }]
    });

    const cleared = await cloudClient.clearAuthSession({ storage });
    assert.equal(cleared, true);
    assert.equal(storage._store.si_supabase_auth_session_v1, undefined);
    assert.equal(storage._store.si_workspace_owner_user_id_v1, undefined);
    assert.equal(storage._store.si_seller_projects_v1, undefined);
    assert.equal(storage._store.si_seller_keyword_research_v1, undefined);
    assert.equal(storage._store.si_shop_research_v1, undefined);
    assert.equal(storage._store.si_review_intelligence_v1, undefined);
    assert.equal(storage._store.si_cloud_sync_queue_v1, undefined);
});

test('v1.17 Account Isolation: ganti akun A -> B memicu accountSwitched, hapus cache A, dan pullOnly mengirim 0 POST ke akun B', async () => {
    const storage = createMemoryStorage({
        si_supabase_auth_session_v1: { accessToken: 'tok-a', userId: 'user-a', userEmail: 'a@example.com' },
        si_workspace_owner_user_id_v1: 'user-a',
        si_seller_projects_v1: { activeProjectId: 'p1', projects: [{ id: 'p1', name: 'Project Rahasia A', products: [{ id: 'sku1' }] }] },
        si_seller_keyword_research_v1: { s1: { id: 's1', keyword: 'niche rahasia a', items: [] } },
        si_shop_research_v1: { sh1: { id: 'sh1', shopName: 'Toko A', topProducts: [] } },
        si_cloud_sync_queue_v1: [{ opKey: 'q1', opType: 'seller_project', payload: { id: 'p1', name: 'Project Rahasia A', products: [] } }]
    });

    const saved = await cloudClient.saveAuthSession(
        {
            accessToken: 'tok-b',
            refreshToken: 'ref-b',
            userId: 'user-b',
            userEmail: 'b@example.com'
        },
        { storage }
    );

    assert.ok(saved);
    assert.equal(saved.accountSwitched, true);
    assert.equal(storage._store.si_workspace_owner_user_id_v1, 'user-b');
    assert.equal(storage._store.si_seller_projects_v1, undefined);
    assert.equal(storage._store.si_seller_keyword_research_v1, undefined);
    assert.equal(storage._store.si_cloud_sync_queue_v1, undefined);

    const postRequests = [];
    const mockFetch = async (url, init = {}) => {
        if ((init.method || 'GET').toUpperCase() !== 'GET') {
            postRequests.push({ method: init.method, url });
        }
        return {
            ok: true,
            status: 200,
            async text() {
                return '[]';
            }
        };
    };

    const syncRes = await cloudClient.syncAllExtensionData({
        storage,
        fetchFn: mockFetch,
        pullOnly: true
    });

    assert.equal(syncRes.ok, true);
    assert.equal(postRequests.length, 0, 'pullOnly saat ganti akun dilarang mengirim POST/upsert apa pun ke akun B');
    assert.deepEqual(storage._store.si_seller_projects_v1.projects, []);
    assert.deepEqual(storage._store.si_seller_keyword_research_v1, {});
    assert.deepEqual(storage._store.si_shop_research_v1, {});
});

test('v1.17 Account Isolation: data bertanda source="cloud" tidak pernah di-reupload pada syncAllExtensionData normal', async () => {
    const storage = createMemoryStorage({
        si_supabase_auth_session_v1: { accessToken: 'tok-b', userId: 'user-b', userEmail: 'b@example.com' },
        si_workspace_owner_user_id_v1: 'user-b',
        si_seller_projects_v1: {
            activeProjectId: 'p-cloud',
            projects: [{ id: 'p-cloud', name: 'Dari Cloud Lama', source: 'cloud', products: [] }]
        },
        si_seller_keyword_research_v1: {
            s1: { id: 's1', keyword: 'cloud session', source: 'cloud', items: [] }
        },
        si_shop_research_v1: {
            sh1: { id: 'sh1', shopName: 'Toko Cloud', source: 'cloud', topProducts: [] }
        }
    });

    const postRequests = [];
    const mockFetch = async (url, init = {}) => {
        if ((init.method || 'GET').toUpperCase() !== 'GET') {
            postRequests.push({ method: init.method, url });
        }
        return {
            ok: true,
            status: 200,
            async text() {
                return '[]';
            }
        };
    };

    await cloudClient.syncAllExtensionData({ storage, fetchFn: mockFetch, pullOnly: false });
    assert.equal(postRequests.length, 0, 'Record source="cloud" tidak boleh di-upsert ulang ke cloud');
});

test('v1.17 Account Isolation: Web App & Service Worker memiliki kontrak isolasi pemilik cache lintas akun', () => {
    const sessionStore = fs.readFileSync(path.join(ROOT, 'web/src/lib/session-store.ts'), 'utf8');
    const cloudSync = fs.readFileSync(path.join(ROOT, 'web/src/lib/cloud-sync.ts'), 'utf8');
    const workspaceCtx = fs.readFileSync(path.join(ROOT, 'web/src/components/WorkspaceContext.tsx'), 'utf8');
    const loginPage = fs.readFileSync(path.join(ROOT, 'web/src/app/login/page.tsx'), 'utf8');
    const sw = fs.readFileSync(path.join(ROOT, 'extension/background/service-worker.js'), 'utf8');

    assert.match(sessionStore, /export const WORKSPACE_OWNER_STORAGE_KEY = 'si_workspace_owner_user_id_v1'/);
    assert.match(sessionStore, /export function clearAllWorkspaceLocalStorage\(\)/);
    assert.match(cloudSync, /options:\s*\{\s*allowLocalUpload\?:\s*boolean\s*\}/);
    assert.match(cloudSync, /s\.source !== 'cloud'/);
    assert.match(workspaceCtx, /clearAllWorkspaceLocalStorage\(\)/);
    assert.match(workspaceCtx, /allowLocalUpload:\s*!isDifferentAccount/);
    assert.match(workspaceCtx, /ping\.cacheOwnerUserId\s*&&\s*ping\.cacheOwnerUserId !== currentAuthUid/);
    assert.match(loginPage, /clearAllWorkspaceLocalStorage\(\)/);
    assert.match(sw, /saved\.accountSwitched/);
    assert.match(sw, /pullOnly:\s*true/);
    assert.match(sw, /cacheOwnerUserId/);
});

test('v1.17 Production Vercel URL Lockdown: 0 localhost di extension/ & auto-heal cache lama ke Vercel', async () => {
    const sw = require(path.join(ROOT, 'extension/background/service-worker.js'));
    const prodOrigin = 'https://shopping-intelligence-pi.vercel.app';

    const targetFiles = [
        'extension/manifest.json',
        'extension/sidepanel/sidepanel.html',
        'extension/sidepanel/sidepanel.js',
        'extension/background/service-worker.js'
    ];
    for (const rel of targetFiles) {
        const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
        assert.equal(
            /localhost:3001|127\.0\.0\.1:3001|localhost:3000/i.test(content),
            false,
            `${rel} dilarang memuat URL localhost/127.0.0.1`
        );
    }

    assert.equal(sw.isAllowedProductionWebOrigin(prodOrigin), true);
    assert.equal(sw.isAllowedProductionWebOrigin('http://localhost:3001'), false);
    assert.equal(sw.isAllowedProductionWebOrigin('http://127.0.0.1:3001'), false);
    assert.equal(sw.isAllowedProductionWebOrigin('https://localhost:3001'), false);

    const staleStorage = createMemoryStorage({
        si_web_app_base_url_v1: 'http://localhost:3001'
    });
    const resolved = await sw.resolveWebDashboardBase({ storage: staleStorage });
    assert.equal(resolved, prodOrigin);
    assert.equal(staleStorage._store.si_web_app_base_url_v1, prodOrigin);

    const savedLocal = await sw.saveWebDashboardBase('http://localhost:3001', { storage: staleStorage });
    assert.equal(savedLocal, false);
    assert.equal(staleStorage._store.si_web_app_base_url_v1, prodOrigin);

    const openedTabs = [];
    const opened = await sw.openDashboardWithSession(
        { target: 'login', baseUrl: 'http://localhost:3001' },
        {
            storage: staleStorage,
            runtimeId: 'jjagejcpjgikghogaoehdnedanbjoipm',
            tabs: {
                create: async (opts) => {
                    openedTabs.push(opts.url);
                    return { id: 101 };
                }
            }
        }
    );
    assert.equal(opened.ok, true);
    assert.ok(openedTabs[0].startsWith(`${prodOrigin}/login?source=extension&extId=jjagejcpjgikghogaoehdnedanbjoipm`));
});

test('v1.17 Zero-Config Two-Way Vercel Bridge: web-app-bridge.js, manifest content_scripts & proactive pullAuthSessionFromOpenWebTab', async () => {
    const prodOrigin = 'https://shopping-intelligence-pi.vercel.app';
    const bridgePath = path.join(ROOT, 'extension/content/web-app-bridge.js');
    assert.equal(fs.existsSync(bridgePath), true, 'extension/content/web-app-bridge.js wajib ada');

    const bridgeSrc = fs.readFileSync(bridgePath, 'utf8');
    assert.equal(/^\s*(import|export)\s/m.test(bridgeSrc), false, 'web-app-bridge.js wajib UMD-Lite IIFE (ADR-02)');
    assert.equal(/localhost:3001|127\.0\.0\.1:3001|localhost:3000/i.test(bridgeSrc), false, 'web-app-bridge.js dilarang memuat localhost');
    assert.ok(bridgeSrc.includes(`const ALLOWED_ORIGIN = '${prodOrigin}'`));
    assert.ok(bridgeSrc.includes('SI_EXT_READY'));
    assert.ok(bridgeSrc.includes('SI_EXT_REQUEST_AUTH_SYNC'));
    assert.ok(bridgeSrc.includes('PULL_WEB_AUTH_SESSION'));

    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension/manifest.json'), 'utf8'));
    const hasBridgeEntry = (manifest.content_scripts || []).some(
        (cs) =>
            Array.isArray(cs.matches) &&
            cs.matches.includes(`${prodOrigin}/*`) &&
            Array.isArray(cs.js) &&
            cs.js.includes('content/web-app-bridge.js')
    );
    assert.equal(hasBridgeEntry, true, 'manifest.json content_scripts wajib mendaftarkan web-app-bridge.js di domain Vercel');

    const sw = require(path.join(ROOT, 'extension/background/service-worker.js'));
    const callLog = [];
    let sendCount = 0;
    const pulled = await sw.pullAuthSessionFromOpenWebTab({
        storage: createMemoryStorage(),
        tabsApi: {
            async query() {
                callLog.push('query');
                return [{ id: 55, active: true, url: `${prodOrigin}/dashboard` }];
            },
            async sendMessage(tabId, msg) {
                sendCount++;
                callLog.push(`sendMessage:${tabId}:${msg.action}:${sendCount}`);
                if (sendCount === 1) {
                    throw new Error('Could not establish connection. Receiving end does not exist.');
                }
                return { ok: true, synced: true, loggedIn: true, userId: 'user-new-vercel' };
            }
        },
        scriptingApi: {
            async executeScript(opts) {
                callLog.push(`inject:${opts.target.tabId}:${opts.files.join(',')}`);
                return [];
            }
        }
    });

    assert.equal(pulled.ok, true);
    assert.equal(pulled.synced, true);
    assert.equal(pulled.injected, true);
    assert.equal(pulled.userId, 'user-new-vercel');
    assert.deepEqual(callLog, [
        'query',
        'sendMessage:55:PULL_WEB_AUTH_SESSION:1',
        'inject:55:content/web-app-bridge.js',
        'sendMessage:55:PULL_WEB_AUTH_SESSION:2'
    ]);

    const extBridgeTs = fs.readFileSync(path.join(ROOT, 'web/src/lib/extension-bridge.ts'), 'utf8');
    const workspaceCtx = fs.readFileSync(path.join(ROOT, 'web/src/components/WorkspaceContext.tsx'), 'utf8');
    assert.ok(extBridgeTs.includes('sendViaWindowBridge'));
    assert.ok(extBridgeTs.includes('SI_EXT_READY'));
    assert.ok(extBridgeTs.includes('SI_EXT_REQUEST_AUTH_SYNC'));
    assert.ok(extBridgeTs.includes('subscribeExtensionBridgeEvents'));
    assert.ok(workspaceCtx.includes('subscribeExtensionBridgeEvents'));
    assert.ok(workspaceCtx.includes('notifyWebAuthSyncDone'));
});
