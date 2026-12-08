/**
 * backend/src/routes/tryon-routes.js (Task T6.5)
 *
 * Rute Adaptive Try-On & My Gear Compatibility Guard:
 * - POST /api/tryon/analyze
 * - DELETE /api/tryon/photo
 */

const express = require('express');
const { TryOnRouter } = require('../services/tryon-router.js');

function createTryOnRouter({ repo, requireAuth, groqCaller, youcamCaller }) {
    const router = express.Router();
    const tryOnService = new TryOnRouter({ repo, groqCaller, youcamCaller });

    router.post('/tryon/analyze', requireAuth, async (req, res) => {
        try {
            const body = req.body || {};
            const category = typeof body.category === 'string' ? body.category.trim().toLowerCase() : 'general';
            await repo.ensureUser(req.user);

            const result = await tryOnService.analyze({
                userId: req.user.id,
                category,
                mode: body.mode || null,
                product: body.product || {},
                photoDataUrl: body.photoDataUrl || null,
                photoPath: body.photoPath || null,
                skinProfile: body.skinProfile || {}
            });

            return res.json({
                success: true,
                ...result
            });
        } catch (err) {
            return res.status(500).json({
                success: false,
                error: err.message || 'Gagal menjalankan analisis Try-On.'
            });
        }
    });

    router.delete('/tryon/photo', requireAuth, async (req, res) => {
        try {
            const photoPath = req.body?.photoPath || req.query?.photoPath;
            if (!photoPath || typeof photoPath !== 'string') {
                return res.status(400).json({
                    success: false,
                    error: 'Parameter photoPath wajib disertakan.'
                });
            }

            const deleted = await tryOnService.deletePhoto(req.user.id, photoPath);
            return res.json({
                success: true,
                deleted,
                message: 'Foto Try-On pengguna telah dihapus permanen sesuai kebijakan privasi UU PDP.'
            });
        } catch (err) {
            return res.status(500).json({
                success: false,
                error: err.message || 'Gagal menghapus foto Try-On.'
            });
        }
    });

    return router;
}

module.exports = {
    createTryOnRouter
};
