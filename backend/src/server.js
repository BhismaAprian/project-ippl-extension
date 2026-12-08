/**
 * backend/src/server.js (Phase 6 T6.2)
 *
 * Phase 6 API server and cloud discovery entry point for the Web Command Center.
 */

const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');

const { defaultDiscoveryRouter } = require('./services/discovery-router.js');
const { createDataRepository } = require('./lib/supabase.js');
const { createAuthMiddleware } = require('./middleware/auth-middleware.js');
const { createSyncRouter } = require('./routes/sync-routes.js');
const { createAssistantRouter } = require('./routes/assistant-routes.js');
const { createTryOnRouter } = require('./routes/tryon-routes.js');
const { checkWatchlists } = require('./jobs/watchlist-checker.js');

// Muat backend/.env ke process.env jika tersedia (tanpa dependensi eksternal)
(function loadEnvFile() {
    try {
        const envPath = path.join(__dirname, '../.env');
        if (fs.existsSync(envPath)) {
            const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
            for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed || trimmed.startsWith('#')) continue;
                const eqIdx = trimmed.indexOf('=');
                if (eqIdx > 0) {
                    const key = trimmed.slice(0, eqIdx).trim();
                    const val = trimmed.slice(eqIdx + 1).trim();
                    if (key && !(key in process.env)) {
                        process.env[key] = val;
                    }
                }
            }
        }
    } catch (e) { }
})();

const PORT = parseInt(process.env.PORT || '3000', 10);

const CLIENT_MAP = {
    tokopedia: true,
    lazada: true,
    blibli: true
};

const SUPPORTED_MARKETPLACES = Object.keys(CLIENT_MAP);

/**
 * Searches one marketplace using DiscoveryRouter (Magpie -> Exa Cloud) or custom clients map.
 * @param {string} marketplace
 * @param {string} query
 * @param {Record<string, Function>} [clients=CLIENT_MAP]
 * @param {object} [router=defaultDiscoveryRouter]
 * @returns {Promise<Array<object>>}
 */
async function searchMarketplace(marketplace, query, clients = CLIENT_MAP, router = defaultDiscoveryRouter) {
    const isDefaultClientMap = clients === CLIENT_MAP || Object.keys(clients || {}).every(key => clients[key] === true);
    if (isDefaultClientMap && router && typeof router.search === 'function') {
        const result = await router.search(marketplace, query);
        return Array.isArray(result?.candidates) ? result.candidates : [];
    }

    const fn = clients[marketplace];
    if (typeof fn !== 'function') {
        throw new Error(`Marketplace tidak didukung: ${marketplace}`);
    }

    try {
        const nodeResults = await fn(query);
        return Array.isArray(nodeResults) ? nodeResults : [];
    } catch (err) {
        console.warn(`[Backend:CustomSearch] ${marketplace} gagal (${err.message}), mengembalikan [].`);
        return [];
    }
}

/**
 * Membangun instance Express App dengan dependency injection opsional.
 * @param {object} [deps={}]
 */
function createApp(deps = {}) {
    const repo = deps.repo || createDataRepository();
    const requireAuth = deps.requireAuth || createAuthMiddleware({ verifyToken: deps.verifyToken, repo });
    const discoveryRouter = deps.discoveryRouter || defaultDiscoveryRouter;
    const watchlistChecker = deps.watchlistChecker || ((opts) => checkWatchlists({
        ...opts,
        notificationDispatcher: deps.notificationDispatcher
    }));

    const app = express();
    app.use(cors());
    app.use(express.json({ limit: '5mb' }));
    app.use(express.urlencoded({ extended: true }));

    // Health check endpoint
    app.get('/api/health', (req, res) => {
        res.json({
            status: 'OK',
            uptime: process.uptime(),
            service: 'Shopping Intelligence API',
            supportedMarketplaces: SUPPORTED_MARKETPLACES,
            storageMode: repo.mode,
            timestamp: new Date().toISOString()
        });
    });

    /**
     * Handles POST /api/search requests.
     * Body: { marketplace: 'tokopedia' | 'lazada' | 'blibli' | 'all', query: string }
     */
    app.post('/api/search', async (req, res) => {
        const startTime = Date.now();
        const rawQuery = req.body?.query ?? req.body?.keyword ?? '';
        const query = typeof rawQuery === 'string' ? rawQuery.trim() : '';
        const rawMarketplace = req.body?.marketplace ?? 'all';
        const marketplace = typeof rawMarketplace === 'string' ? rawMarketplace.trim().toLowerCase() : '';

        if (!query) {
            return res.status(400).json({
                success: false,
                error: 'Parameter query wajib disertakan dan tidak boleh kosong.'
            });
        }

        if (marketplace !== 'all' && !CLIENT_MAP[marketplace]) {
            return res.status(400).json({
                success: false,
                error: `Marketplace "${marketplace}" tidak dikenal. Gunakan salah satu dari: ${SUPPORTED_MARKETPLACES.join(', ')}, atau all.`
            });
        }

        try {
            let candidates = [];
            const errors = {};

            if (marketplace === 'all') {
                const settled = await Promise.allSettled(
                    SUPPORTED_MARKETPLACES.map(m => searchMarketplace(m, query, CLIENT_MAP, discoveryRouter))
                );
                settled.forEach((outcome, idx) => {
                    const m = SUPPORTED_MARKETPLACES[idx];
                    if (outcome.status === 'fulfilled' && Array.isArray(outcome.value)) {
                        candidates.push(...outcome.value);
                    } else if (outcome.status === 'rejected') {
                        errors[m] = outcome.reason?.message || 'Unknown upstream error';
                    }
                });
            } else {
                candidates = await searchMarketplace(marketplace, query, CLIENT_MAP, discoveryRouter);
            }

            return res.json({
                success: true,
                count: candidates.length,
                query,
                marketplace,
                candidates,
                ...(Object.keys(errors).length > 0 ? { warnings: errors } : {}),
                tookMs: Date.now() - startTime
            });
        } catch (err) {
            console.error('[Backend:Server] Search error:', err.message);
            return res.status(500).json({
                success: false,
                error: err.message || 'Internal server error saat melakukan pencarian produk.'
            });
        }
    });

    // Rute Sync, Watchlist, Gear, & Pending Bundles (Phase 6 T6.2)
    app.use('/api', createSyncRouter({ repo, requireAuth, discoveryRouter, watchlistChecker }));

    // Rute AI Conversational Bundler (Phase 6 T6.4)
    app.use('/api', createAssistantRouter({ repo, requireAuth, discoveryRouter, groqCaller: deps.groqCaller }));

    // Rute Adaptive Try-On & My Gear Compatibility Guard (Phase 6 T6.5)
    app.use('/api', createTryOnRouter({
        repo,
        requireAuth,
        groqCaller: deps.groqCaller,
        youcamCaller: deps.youcamCaller
    }));

    // Hook rute tambahan (T6.4, T6.5, T6.6)
    if (typeof deps.registerExtraRoutes === 'function') {
        deps.registerExtraRoutes(app, { repo, requireAuth, discoveryRouter });
    }

    return app;
}

const app = createApp();

function startServer(port = PORT) {
    return new Promise((resolve) => {
        const server = app.listen(port, () => {
            console.log(`[InHouseAPI] Server berjalan di http://localhost:${port}`);
            resolve(server);
        });
    });
}

if (require.main === module) {
    startServer();
}

module.exports = {
    app,
    createApp,
    startServer,
    searchMarketplace,
    CLIENT_MAP,
    SUPPORTED_MARKETPLACES
};
