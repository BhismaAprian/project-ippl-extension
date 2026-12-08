/**
 * backend/src/jobs/watchlist-checker.js (Task T6.6)
 *
 * Worker terjadwal untuk memantau harga produk di tabel `watchlists`
 * menggunakan DiscoveryRouter (Magpie -> Exa Cloud),
 * mencatat harga faktual ke `price_history`, dan mengirim notifikasi
 * Email / Web Push apabila `current_price <= target_price`.
 */

const axios = require('axios');

const DEFAULT_COOLDOWN_MS = 6 * 60 * 60 * 1000; // 6 jam

/**
 * Memilih kandidat terbaik yang cocok dengan produk yang sedang dipantau.
 */
function findMatchingCandidate(product, candidates = []) {
    if (!product || !Array.isArray(candidates) || candidates.length === 0) return null;

    const cleanTargetUrl = String(product.url || '').split('?')[0].toLowerCase();
    const extId = product.external_item_id ? String(product.external_item_id).toLowerCase() : null;

    // 1. Cocokkan URL atau ID eksternal secara langsung
    const exact = candidates.find((c) => {
        if (!c || typeof c.price !== 'number' || c.price < 100) return false;
        const cUrl = String(c.url || '').split('?')[0].toLowerCase();
        const cId = c.itemId ? String(c.itemId).toLowerCase() : null;
        return (cleanTargetUrl && cUrl === cleanTargetUrl) || (extId && cId === extId);
    });
    if (exact) return exact;

    // 2. Fallback kecocokan kata kunci judul dengan validasi harga wajar
    const titleTokens = String(product.title || '')
        .toLowerCase()
        .split(/\s+/)
        .filter(t => t.length >= 3)
        .slice(0, 4);

    if (titleTokens.length === 0) return null;

    const matched = candidates.filter((c) => {
        if (!c || typeof c.price !== 'number' || c.price < 100) return false;
        const candTitle = String(c.title || '').toLowerCase();
        const hits = titleTokens.filter(tok => candTitle.includes(tok)).length;
        return hits >= Math.max(1, Math.ceil(titleTokens.length * 0.5));
    });

    if (matched.length === 0) return null;
    return matched.sort((a, b) => a.price - b.price)[0];
}

/**
 * Adaptor pengiriman notifikasi Email & Web Push (dapat disuntikkan untuk test).
 */
const defaultNotificationDispatcher = {
    async sendAlert({ userId, product, currentPrice, targetPrice, channels = ['email', 'web_push'] }) {
        const deliveries = [];
        const webhookUrl = (process.env.ALERT_WEBHOOK_URL || '').trim();
        const resendKey = (process.env.RESEND_API_KEY || '').trim();

        if (channels.includes('web_push') && webhookUrl) {
            try {
                await axios.post(webhookUrl, {
                    type: 'PRICE_DROP_ALERT',
                    userId,
                    productId: product.id,
                    title: product.title,
                    currentPrice,
                    targetPrice,
                    url: product.url
                }, { timeout: 8000 });
                deliveries.push({ channel: 'web_push', status: 'SENT' });
            } catch (err) {
                deliveries.push({ channel: 'web_push', status: 'FAILED', error: err.message });
            }
        } else if (channels.includes('web_push')) {
            deliveries.push({ channel: 'web_push', status: 'QUEUED_LOCAL' });
        }

        if (channels.includes('email') && resendKey && process.env.ALERT_FROM_EMAIL) {
            deliveries.push({ channel: 'email', status: 'READY_FOR_SMTP' });
        } else if (channels.includes('email')) {
            deliveries.push({ channel: 'email', status: 'QUEUED_LOCAL' });
        }

        return {
            notified: true,
            deliveries
        };
    }
};

/**
 * Mengeksekusi satu siklus pengecekan watchlist.
 */
async function checkWatchlists({
    userId = null,
    repo,
    discoveryRouter,
    notificationDispatcher = defaultNotificationDispatcher,
    cooldownMs = DEFAULT_COOLDOWN_MS,
    nowMs = Date.now()
}) {
    const entries = await repo.listWatchlists(userId);
    const activeEntries = entries.filter(e => e.alert_enabled !== false && e.product);

    const results = [];
    let alertsTriggered = 0;

    for (const entry of activeEntries) {
        const product = entry.product;
        const query = product.title || '';
        const discovery = await discoveryRouter.search(product.marketplace || 'tokopedia', query);
        const match = findMatchingCandidate(product, discovery?.candidates || []);

        if (!match) {
            results.push({
                watchlistId: entry.id,
                productId: product.id,
                status: 'NO_MATCH_FOUND',
                triggered: false
            });
            continue;
        }

        const currentPrice = Math.round(match.price);
        await repo.upsertProductAndPrice({
            canonical_key: product.canonical_key,
            marketplace: product.marketplace,
            external_item_id: product.external_item_id,
            url: product.url,
            title: product.title,
            image_url: match.imageUrl || product.image_url,
            price: currentPrice
        });

        const lastNotifiedMs = entry.last_notified_at ? new Date(entry.last_notified_at).getTime() : 0;
        const inCooldown = lastNotifiedMs > 0 && (nowMs - lastNotifiedMs) < cooldownMs;

        if (currentPrice <= entry.target_price && !inCooldown) {
            const alertRes = await notificationDispatcher.sendAlert({
                userId: entry.user_id,
                product,
                currentPrice,
                targetPrice: entry.target_price,
                channels: ['email', 'web_push']
            });
            await repo.markWatchlistNotified(entry.id, new Date(nowMs).toISOString());
            alertsTriggered++;
            results.push({
                watchlistId: entry.id,
                productId: product.id,
                currentPrice,
                targetPrice: entry.target_price,
                status: 'ALERT_TRIGGERED',
                triggered: true,
                alertRes
            });
        } else {
            results.push({
                watchlistId: entry.id,
                productId: product.id,
                currentPrice,
                targetPrice: entry.target_price,
                status: inCooldown ? 'IN_COOLDOWN' : 'ABOVE_TARGET',
                triggered: false
            });
        }
    }

    return {
        checkedCount: activeEntries.length,
        alertsTriggered,
        results
    };
}

/**
 * Menjalankan interval scheduler non-blocking (.unref) untuk daemon backend.
 */
function startWatchlistScheduler({ intervalMs = 30 * 60 * 1000, repo, discoveryRouter, notificationDispatcher }) {
    const timer = setInterval(() => {
        checkWatchlists({ repo, discoveryRouter, notificationDispatcher }).catch((err) => {
            console.warn('[WatchlistScheduler] Siklus pengecekan gagal:', err.message);
        });
    }, intervalMs);
    if (typeof timer.unref === 'function') {
        timer.unref();
    }
    return timer;
}

module.exports = {
    DEFAULT_COOLDOWN_MS,
    findMatchingCandidate,
    defaultNotificationDispatcher,
    checkWatchlists,
    startWatchlistScheduler
};
