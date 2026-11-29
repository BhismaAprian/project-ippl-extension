/**
 * backend/src/routes/assistant-routes.js (Task T6.4)
 *
 * Rute AI Conversational Bundler:
 * - POST /api/assistant/chat
 * - POST /api/bundles/:id/prepare-cart
 */

const express = require('express');
const { BundlerService } = require('../services/bundler-service.js');

function createAssistantRouter({ repo, requireAuth, discoveryRouter, groqCaller }) {
    const router = express.Router();
    const bundlerService = new BundlerService({ discoveryRouter, repo, groqCaller });

    router.post('/assistant/chat', requireAuth, async (req, res) => {
        try {
            const { messages, context } = req.body || {};
            if (!Array.isArray(messages) || messages.length === 0) {
                return res.status(400).json({
                    success: false,
                    error: 'Field messages wajib berupa array percakapan non-kosong.'
                });
            }

            await repo.ensureUser(req.user);
            const result = await bundlerService.processChat({
                userId: req.user.id,
                messages,
                context: context || {}
            });

            return res.json({
                success: true,
                ...result
            });
        } catch (err) {
            return res.status(500).json({
                success: false,
                error: err.message || 'Gagal memproses percakapan AI Bundler.'
            });
        }
    });

    router.post('/bundles/:id/prepare-cart', requireAuth, async (req, res) => {
        try {
            const bundle = await bundlerService.prepareCart(req.user.id, req.params.id);
            return res.json({
                success: true,
                message: 'Paket siap disiapkan ke keranjang melalui Chrome Extension (tanpa auto-checkout).',
                bundle
            });
        } catch (err) {
            return res.status(404).json({
                success: false,
                error: err.message
            });
        }
    });

    return router;
}

module.exports = {
    createAssistantRouter
};
