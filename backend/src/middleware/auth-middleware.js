/**
 * backend/src/middleware/auth-middleware.js (Task T6.2 + T6.8)
 *
 * Middleware validasi JWT Supabase untuk melindungi endpoint Sync, Watchlist,
 * Assistant Bundler, Try-On, dan Pending Bundles.
 * Mendukung mode bypass pengujian lokal secara ketat hanya jika
 * NODE_ENV !== 'production' DAN DEV_AUTH_BYPASS === 'true'.
 */

const {
    DEV_BYPASS_TOKEN,
    isDevAuthBypassEnabled,
    ensureDevUser,
    verifySupabaseJwt
} = require('../lib/supabase.js');

/**
 * Mengekstrak bearer token dari header Authorization.
 * @param {import('express').Request} req
 * @returns {string|null}
 */
function extractBearerToken(req) {
    const header = req.headers?.authorization || req.headers?.Authorization;
    if (!header || typeof header !== 'string') return null;
    const match = header.match(/^Bearer\s+(.+)$/i);
    return match ? match[1].trim() : null;
}

/**
 * Memeriksa apakah request berasal dari antarmuka localhost.
 * @param {import('express').Request} req
 * @returns {boolean}
 */
function isLocalhostRequest(req) {
    const hostHeader = String(req.headers?.host || '').toLowerCase();
    const hostname = String(req.hostname || '').toLowerCase();
    const ip = String(req.ip || req.socket?.remoteAddress || '').toLowerCase();

    return (
        hostname === 'localhost' ||
        hostname === '127.0.0.1' ||
        hostHeader.startsWith('localhost:') ||
        hostHeader === 'localhost' ||
        hostHeader.startsWith('127.0.0.1:') ||
        hostHeader === '127.0.0.1' ||
        ip === '127.0.0.1' ||
        ip === '::1' ||
        ip === '::ffff:127.0.0.1'
    );
}

/**
 * Factory middleware autentikasi Supabase JWT.
 * Mendukung injeksi verifier khusus untuk pengujian deterministik.
 * @param {object} [options={}]
 * @param {Function} [options.verifyToken]
 * @param {object} [options.repo]
 * @param {Function} [options.ensureDevUserFn]
 */
function createAuthMiddleware(options = {}) {
    const verifyFn = options.verifyToken || ((token) => verifySupabaseJwt(token));
    const ensureDevUserFn = options.ensureDevUserFn || (() => ensureDevUser({ repo: options.repo }));

    return async function requireAuth(req, res, next) {
        const token = extractBearerToken(req);

        // Mode Uji Lokal (NFR-15): Hanya aktif jika NODE_ENV !== 'production' && DEV_AUTH_BYPASS === 'true'
        if (isDevAuthBypassEnabled()) {
            const allowViaToken = token === DEV_BYPASS_TOKEN;
            const allowViaLocalhost = !token && isLocalhostRequest(req);
            if (allowViaToken || allowViaLocalhost) {
                try {
                    const devUser = await ensureDevUserFn();
                    if (devUser && devUser.id) {
                        req.user = devUser;
                        req.accessToken = token || DEV_BYPASS_TOKEN;
                        return next();
                    }
                } catch (err) {
                    return res.status(500).json({
                        success: false,
                        error: 'Gagal menyiapkan akun uji lokal.'
                    });
                }
            }
        }

        if (!token) {
            return res.status(401).json({
                success: false,
                error: 'Token autentikasi Supabase (Bearer JWT) wajib disertakan.'
            });
        }

        try {
            const user = await verifyFn(token);
            if (!user || !user.id) {
                return res.status(401).json({
                    success: false,
                    error: 'Token autentikasi tidak valid atau telah kedaluwarsa.'
                });
            }

            req.user = user;
            req.accessToken = token;
            return next();
        } catch (err) {
            return res.status(401).json({
                success: false,
                error: 'Gagal memvalidasi sesi pengguna.'
            });
        }
    };
}

module.exports = {
    extractBearerToken,
    isLocalhostRequest,
    createAuthMiddleware
};
