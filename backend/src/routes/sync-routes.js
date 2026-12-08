/**
 * backend/src/routes/sync-routes.js (Task T6.2)
 *
 * Rute REST terautentikasi (JWT Supabase) untuk:
 * - POST /api/sync/product (upsert produk + catat price_history)
 * - GET & POST & PATCH & DELETE /api/watchlist
 * - GET & POST & DELETE /api/gear
 * - GET /api/bundles/pending-checkout (fallback polling Extension MV3)
 */

const express = require('express');
const { parsePrice } = require('../lib/parse-price.js');

function createSyncRouter({ repo, requireAuth, discoveryRouter, watchlistChecker = null }) {
    const router = express.Router();

    /**
     * POST /api/sync/product
     * Menerima hasil ekstraksi produk dari Extension atau Web App, melakukan upsert ke `products`,
     * dan mencatat titik harga faktual ke `price_history`.
     */
    router.post('/sync/product', requireAuth, async (req, res) => {
        try {
            const body = req.body || {};
            const url = typeof body.url === 'string' ? body.url.trim() : '';
            const title = typeof body.title === 'string' ? body.title.trim() : '';
            const marketplace = typeof (body.marketplace || body.source) === 'string'
                ? (body.marketplace || body.source).trim().toLowerCase()
                : '';

            if (!url || !title || !marketplace) {
                return res.status(400).json({
                    success: false,
                    error: 'Field url, title, dan marketplace wajib diisi.'
                });
            }

            await repo.ensureUser(req.user);

            const parsedPrice = parsePrice(body.price);
            const parsedOriginalPrice = parsePrice(body.original_price ?? body.originalPrice);

            const { product, pricePoint } = await repo.upsertProductAndPrice({
                canonical_key: body.canonical_key,
                marketplace,
                external_item_id: body.external_item_id || body.itemId || null,
                url,
                title,
                brand: body.brand || null,
                category: body.category || null,
                specifications: body.specifications || {},
                image_url: body.image_url || body.imageUrl || null,
                official_store: Boolean(body.official_store),
                warranty_status: body.warranty_status || null,
                price: parsedPrice,
                original_price: parsedOriginalPrice
            });

            return res.status(200).json({
                success: true,
                product,
                pricePoint
            });
        } catch (err) {
            return res.status(500).json({
                success: false,
                error: err.message || 'Gagal menyinkronkan produk.'
            });
        }
    });

    /**
     * GET /api/watchlist
     * Mengambil daftar pantauan milik pengguna dan (opsional jika ?refresh=true) memicu pengecekan harga.
     */
    router.get('/watchlist', requireAuth, async (req, res) => {
        try {
            await repo.ensureUser(req.user);

            let checkReport = null;
            if (req.query?.refresh === 'true' && typeof watchlistChecker === 'function') {
                checkReport = await watchlistChecker({ userId: req.user.id, repo, discoveryRouter });
            }

            const items = await repo.listWatchlists(req.user.id);
            return res.json({
                success: true,
                count: items.length,
                items,
                ...(checkReport ? { checkReport } : {})
            });
        } catch (err) {
            return res.status(500).json({
                success: false,
                error: err.message || 'Gagal memuat daftar watchlist.'
            });
        }
    });

    /**
     * POST /api/watchlist
     * Menambahkan atau memperbarui item pantauan pengguna. Dapat menerima `product_id` atau objek `product` lengkap.
     */
    router.post('/watchlist', requireAuth, async (req, res) => {
        try {
            const body = req.body || {};
            await repo.ensureUser(req.user);

            let productId = body.product_id || null;
            if (!productId && body.product && body.product.url && body.product.title) {
                const synced = await repo.upsertProductAndPrice({
                    ...body.product,
                    price: parsePrice(body.product.price)
                });
                productId = synced.product.id;
            }

            if (!productId) {
                return res.status(400).json({
                    success: false,
                    error: 'Field product_id atau objek product (url, title) wajib disertakan.'
                });
            }

            const targetPrice = parsePrice(body.target_price ?? body.targetPrice);
            if (targetPrice === null) {
                return res.status(400).json({
                    success: false,
                    error: 'Field target_price wajib berupa nominal rupiah valid (>= 100).'
                });
            }

            const watchlist = await repo.upsertWatchlist({
                user_id: req.user.id,
                product_id: productId,
                target_price: targetPrice,
                alert_enabled: body.alert_enabled !== undefined ? Boolean(body.alert_enabled) : true
            });

            return res.status(201).json({
                success: true,
                watchlist
            });
        } catch (err) {
            return res.status(500).json({
                success: false,
                error: err.message || 'Gagal menyimpan item ke watchlist.'
            });
        }
    });

    /**
     * PATCH /api/watchlist/:id
     */
    router.patch('/watchlist/:id', requireAuth, async (req, res) => {
        try {
            const list = await repo.listWatchlists(req.user.id);
            const current = list.find(it => it.id === req.params.id);
            if (!current) {
                return res.status(404).json({ success: false, error: 'Item watchlist tidak ditemukan.' });
            }

            const targetPrice = req.body?.target_price !== undefined
                ? parsePrice(req.body.target_price)
                : current.target_price;
            const alertEnabled = req.body?.alert_enabled !== undefined
                ? Boolean(req.body.alert_enabled)
                : current.alert_enabled;

            const updated = await repo.upsertWatchlist({
                user_id: req.user.id,
                product_id: current.product_id,
                target_price: targetPrice ?? current.target_price,
                alert_enabled: alertEnabled
            });

            return res.json({ success: true, watchlist: updated });
        } catch (err) {
            return res.status(500).json({ success: false, error: err.message });
        }
    });

    /**
     * DELETE /api/watchlist/:id
     */
    router.delete('/watchlist/:id', requireAuth, async (req, res) => {
        try {
            const deleted = await repo.deleteWatchlist(req.user.id, req.params.id);
            return res.json({ success: true, deleted });
        } catch (err) {
            return res.status(500).json({ success: false, error: err.message });
        }
    });

    /**
     * GET /api/gear, POST /api/gear, DELETE /api/gear/:id
     */
    router.get('/gear', requireAuth, async (req, res) => {
        try {
            await repo.ensureUser(req.user);
            const items = await repo.listUserGear(req.user.id);
            return res.json({ success: true, items });
        } catch (err) {
            return res.status(500).json({ success: false, error: err.message });
        }
    });

    router.post('/gear', requireAuth, async (req, res) => {
        try {
            const { gear_name, category, specifications } = req.body || {};
            if (!gear_name || !category) {
                return res.status(400).json({
                    success: false,
                    error: 'Field gear_name dan category wajib diisi.'
                });
            }
            await repo.ensureUser(req.user);
            const item = await repo.addUserGear({
                user_id: req.user.id,
                gear_name: String(gear_name).trim(),
                category: String(category).trim().toLowerCase(),
                specifications: specifications && typeof specifications === 'object' ? specifications : {}
            });
            return res.status(201).json({ success: true, item });
        } catch (err) {
            return res.status(500).json({ success: false, error: err.message });
        }
    });

    router.delete('/gear/:id', requireAuth, async (req, res) => {
        try {
            const deleted = await repo.deleteUserGear(req.user.id, req.params.id);
            return res.json({ success: true, deleted });
        } catch (err) {
            return res.status(500).json({ success: false, error: err.message });
        }
    });

    /**
     * GET /api/bundles/pending-checkout
     * Fallback polling endpoint untuk Service Worker MV3 (chrome.alarms) saat
     * mengambil bundle berstatus READY_FOR_CHECKOUT tanpa WebSocket persisten.
     */
    router.get('/bundles/pending-checkout', requireAuth, async (req, res) => {
        try {
            const bundles = await repo.getPendingCheckoutBundles(req.user.id);
            return res.json({
                success: true,
                bundles
            });
        } catch (err) {
            return res.status(500).json({ success: false, error: err.message });
        }
    });

    return router;
}

module.exports = {
    createSyncRouter
};
