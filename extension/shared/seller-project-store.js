/**
 * extension/shared/seller-project-store.js
 *
 * Penyimpanan lokal folder Riset Produk Penjual (si_seller_projects_v1) di chrome.storage.local.
 * Mendukung CRUD folder project, tambah/hapus produk kompetitor, catatan, estimasi HPP,
 * sampel ulasan bintang 1-2, serta ekspor JSON.
 * Pola UMD-Lite IIFE (ADR-02), Zero PII & Zero Login (NFR-15).
 */

(function (root) {
    'use strict';

    const STORAGE_KEY = 'si_seller_projects_v1';
    const MAX_PROJECTS = 20;
    const MAX_PRODUCTS_PER_PROJECT = 100;

    function resolveStorage(deps = {}) {
        if (deps.storage) return deps.storage;
        if (typeof chrome !== 'undefined' && chrome.storage?.local) return chrome.storage.local;
        return null;
    }

    function slugifyProjectName(name) {
        const clean = String(name || 'riset-utama')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_+|_+$/g, '')
            .slice(0, 48);
        return `proj_${clean || 'riset_utama'}`;
    }

    function canonicalizeProductUrl(rawUrl) {
        const str = String(rawUrl || '').trim();
        if (!str) return '';
        try {
            const u = new URL(str);
            return u.origin + u.pathname;
        } catch (_) {
            return str.split('?')[0];
        }
    }

    function detectMarketplaceFromUrl(url, explicitMarketplace) {
        if (explicitMarketplace && typeof explicitMarketplace === 'string') {
            return explicitMarketplace.toLowerCase();
        }
        const u = String(url || '').toLowerCase();
        if (u.includes('shopee.co.id')) return 'shopee';
        if (u.includes('tokopedia.com')) return 'tokopedia';
        if (u.includes('lazada.co.id')) return 'lazada';
        if (u.includes('blibli.com')) return 'blibli';
        return 'shopee';
    }

    function parseSoldSafe(val) {
        if (typeof val === 'number' && Number.isFinite(val)) return Math.max(0, Math.round(val));
        const s = String(val || '').toLowerCase().replace(/\s+/g, ' ').trim();
        if (!s) return 0;
        const m = s.match(/(?:terjual|dibeli|sold)?\s*[:.]?\s*([\d.,]+)\s*(rb|k|jt|m)?\+?/i);
        if (!m || !m[1]) return 0;
        const unit = (m[2] || '').toLowerCase();
        let cleaned = String(m[1]).trim();
        if (unit) {
            if (cleaned.includes(',') && cleaned.includes('.')) cleaned = cleaned.replace(/,/g, '');
            else if (cleaned.includes(',')) cleaned = cleaned.replace(',', '.');
            else if (/^\d+\.\d{3}$/.test(cleaned)) cleaned = cleaned.replace(/\./g, '');
            const num = parseFloat(cleaned);
            if (!Number.isFinite(num) || num < 0) return 0;
            let mult = 1;
            if (unit === 'rb' || unit === 'k') mult = 1000;
            else if (unit === 'jt' || unit === 'm') mult = 1000000;
            return Math.max(0, Math.round(num * mult));
        }
        const digits = cleaned.replace(/[^\d]/g, '');
        const v = digits ? parseInt(digits, 10) : 0;
        return Number.isFinite(v) && v > 0 ? v : 0;
    }

    function normalizeProduct(raw, sourceKeyword = '', nowIso = new Date().toISOString()) {
        if (!raw || !raw.url) return null;
        const cleanUrl = canonicalizeProductUrl(raw.url);
        if (!cleanUrl) return null;
        const priceNum = Number(raw.price);
        if (!Number.isFinite(priceNum) || priceNum < 100) return null;

        const normPrice = Math.round(priceNum);
        const origPrice = Number(raw.originalPrice);
        const ratingNum = Number(raw.rating);
        const soldCount = parseSoldSafe(raw.soldCount ?? raw.sold);
        const ageMonths = Number(raw.listingAgeMonths) > 0
            ? parseFloat(Number(raw.listingAgeMonths).toFixed(1))
            : (soldCount < 50 ? 2 : soldCount < 300 ? 5 : soldCount < 1500 ? 11 : 18);
        const monthlySoldEst = Number(raw.monthlySoldEst) > 0
            ? Math.round(Number(raw.monthlySoldEst))
            : (soldCount > 0 ? Math.max(1, Math.round(soldCount / Math.max(1, ageMonths))) : 0);
        const monthlyRevenueEst = Number(raw.monthlyRevenueEst) > 0
            ? Math.round(Number(raw.monthlyRevenueEst))
            : normPrice * monthlySoldEst;

        const rawReviews = Array.isArray(raw.lowStarReviews)
            ? raw.lowStarReviews
            : (Array.isArray(raw.reviews) ? raw.reviews.filter((r) => Number(r?.starRating ?? r?.rating ?? 5) <= 2) : []);

        const lowStarReviews = rawReviews
            .filter((r) => r && r.text)
            .slice(0, 15)
            .map((r) => ({
                text: String(r.text).trim().slice(0, 260),
                starRating: Number(r.starRating ?? r.rating) || 1,
                variant: r.variant ? String(r.variant).trim() : null
            }));

        const rawPositive = Array.isArray(raw.positiveReviews)
            ? raw.positiveReviews
            : (Array.isArray(raw.reviews) ? raw.reviews.filter((r) => Number(r?.starRating ?? r?.rating ?? 0) >= 4) : []);
        const positiveReviews = rawPositive
            .filter((r) => r && (r.text || r.comment))
            .slice(0, 20)
            .map((r) => ({
                text: String(r.text || r.comment).trim().slice(0, 260),
                starRating: Number(r.starRating ?? r.rating) || 5,
                variant: r.variant || r.variantName ? String(r.variant || r.variantName).trim() : null
            }));

        return {
            id: cleanUrl,
            url: cleanUrl,
            marketplace: detectMarketplaceFromUrl(cleanUrl, raw.marketplace || raw.source),
            title: String(raw.title || 'Produk Kompetitor').trim(),
            price: normPrice,
            originalPrice: Number.isFinite(origPrice) && origPrice > normPrice ? Math.round(origPrice) : null,
            rating: Number.isFinite(ratingNum) && ratingNum > 0 && ratingNum <= 5 ? parseFloat(ratingNum.toFixed(1)) : null,
            reviewCount: Math.max(0, Math.round(Number(raw.reviewCount) || 0)),
            soldCount,
            monthlySoldEst,
            monthlyRevenueEst,
            listingAgeMonths: ageMonths,
            shopName: raw.shopName || raw.seller ? String(raw.shopName || raw.seller).trim() : null,
            location: raw.location ? String(raw.location).trim() : null,
            imageUrl: raw.imageUrl ? String(raw.imageUrl).trim() : null,
            sourceKeyword: String(raw.sourceKeyword || sourceKeyword || '').trim(),
            isOfficial: Boolean(raw.isOfficial),
            cogsEstimate: Number.isFinite(Number(raw.cogsEstimate)) && Number(raw.cogsEstimate) > 0 ? Math.round(Number(raw.cogsEstimate)) : null,
            notes: raw.notes ? String(raw.notes).trim() : '',
            lowStarReviews,
            positiveReviews,
            crossMarketSpread: raw.crossMarketSpread || null,
            addedAt: raw.addedAt || nowIso
        };
    }

    async function readStore(deps = {}) {
        const storage = resolveStorage(deps);
        if (!storage) return { activeProjectId: null, projects: [] };
        try {
            const res = await storage.get([STORAGE_KEY]);
            const raw = res?.[STORAGE_KEY];
            if (raw && typeof raw === 'object' && Array.isArray(raw.projects)) {
                return {
                    activeProjectId: raw.activeProjectId || raw.projects[0]?.id || null,
                    projects: raw.projects
                };
            }
            return { activeProjectId: null, projects: [] };
        } catch (_) {
            return { activeProjectId: null, projects: [] };
        }
    }

    async function writeStore(data, deps = {}) {
        const storage = resolveStorage(deps);
        if (!storage) return false;
        const projects = Array.isArray(data?.projects) ? data.projects.slice(0, MAX_PROJECTS) : [];
        const activeProjectId = data?.activeProjectId && projects.some((p) => p.id === data.activeProjectId)
            ? data.activeProjectId
            : (projects[0]?.id || null);
        try {
            await storage.set({
                [STORAGE_KEY]: {
                    activeProjectId,
                    projects
                }
            });
            return true;
        } catch (_) {
            return false;
        }
    }

    async function listProjects(deps = {}) {
        return readStore(deps);
    }

    async function createProject(name, description = '', deps = {}) {
        const cleanName = String(name || '').replace(/\s+/g, ' ').trim();
        if (!cleanName) return null;
        const store = await readStore(deps);
        const nowIso = new Date(deps.nowMs || Date.now()).toISOString();
        let id = slugifyProjectName(cleanName);
        if (store.projects.some((p) => p.id === id)) {
            const existing = store.projects.find((p) => p.id === id);
            if (existing.name.toLowerCase() === cleanName.toLowerCase()) {
                return existing;
            }
            id = `${id}_${Date.now().toString(36).slice(-4)}`;
        }
        const project = {
            id,
            name: cleanName,
            description: String(description || '').trim(),
            products: [],
            aiAnalysis: null,
            createdAt: nowIso,
            updatedAt: nowIso
        };
        const nextProjects = [project, ...store.projects].slice(0, MAX_PROJECTS);
        await writeStore({ activeProjectId: project.id, projects: nextProjects }, deps);
        return project;
    }

    async function renameProject(projectId, nextName, deps = {}) {
        const cleanName = String(nextName || '').replace(/\s+/g, ' ').trim();
        if (!projectId || !cleanName) return null;
        const store = await readStore(deps);
        const nowIso = new Date(deps.nowMs || Date.now()).toISOString();
        let updated = null;
        const nextProjects = store.projects.map((p) => {
            if (p.id !== projectId) return p;
            updated = { ...p, name: cleanName, updatedAt: nowIso };
            return updated;
        });
        if (!updated) return null;
        await writeStore({ activeProjectId: store.activeProjectId, projects: nextProjects }, deps);
        return updated;
    }

    async function deleteProject(projectId, deps = {}) {
        if (!projectId) return false;
        const store = await readStore(deps);
        const nextProjects = store.projects.filter((p) => p.id !== projectId);
        if (nextProjects.length === store.projects.length) return false;
        const nextActive = store.activeProjectId === projectId ? (nextProjects[0]?.id || null) : store.activeProjectId;
        await writeStore({ activeProjectId: nextActive, projects: nextProjects }, deps);
        return true;
    }

    async function addProductToProject(projectId, rawProduct, options = {}, deps = {}) {
        const nowIso = new Date(deps.nowMs || Date.now()).toISOString();
        const normProd = normalizeProduct(rawProduct, options.sourceKeyword || '', nowIso);
        if (!normProd) return null;

        const store = await readStore(deps);
        let projects = [...store.projects];
        let target = projectId ? projects.find((p) => p.id === projectId) : null;

        if (!target) {
            const newName = String(options.projectName || 'Riset Utama').replace(/\s+/g, ' ').trim() || 'Riset Utama';
            const existingByName = projects.find((p) => p.name.toLowerCase() === newName.toLowerCase());
            if (existingByName) {
                target = existingByName;
            } else {
                const createdId = slugifyProjectName(newName);
                target = {
                    id: projects.some((p) => p.id === createdId) ? `${createdId}_${Date.now().toString(36).slice(-4)}` : createdId,
                    name: newName,
                    description: '',
                    products: [],
                    aiAnalysis: null,
                    createdAt: nowIso,
                    updatedAt: nowIso
                };
                projects = [target, ...projects].slice(0, MAX_PROJECTS);
            }
        }

        const mergedProducts = [...(target.products || [])];
        const existIdx = mergedProducts.findIndex((x) => x.url === normProd.url || x.id === normProd.id);
        if (existIdx >= 0) {
            const prev = mergedProducts[existIdx];
            mergedProducts[existIdx] = {
                ...prev,
                ...normProd,
                notes: normProd.notes || prev.notes || '',
                cogsEstimate: normProd.cogsEstimate ?? prev.cogsEstimate ?? null,
                isOfficial: normProd.isOfficial || Boolean(prev.isOfficial),
                lowStarReviews: normProd.lowStarReviews.length > 0 ? normProd.lowStarReviews : (prev.lowStarReviews || []),
                positiveReviews: normProd.positiveReviews.length > 0 ? normProd.positiveReviews : (prev.positiveReviews || []),
                crossMarketSpread: normProd.crossMarketSpread || prev.crossMarketSpread || null,
                addedAt: prev.addedAt || nowIso
            };
        } else {
            mergedProducts.unshift(normProd);
        }

        const updatedTarget = {
            ...target,
            products: mergedProducts.slice(0, MAX_PRODUCTS_PER_PROJECT),
            updatedAt: nowIso
        };
        projects = projects.map((p) => (p.id === updatedTarget.id ? updatedTarget : p));
        await writeStore({ activeProjectId: updatedTarget.id, projects }, deps);
        return { project: updatedTarget, projects, product: normProd };
    }

    async function updateProductMeta(projectId, productUrl, patch = {}, deps = {}) {
        if (!projectId || !productUrl) return null;
        const cleanUrl = canonicalizeProductUrl(productUrl);
        const store = await readStore(deps);
        const nowIso = new Date(deps.nowMs || Date.now()).toISOString();
        let updatedProject = null;

        const projects = store.projects.map((p) => {
            if (p.id !== projectId) return p;
            const nextProducts = (p.products || []).map((item) => {
                if (item.url !== cleanUrl && item.id !== productUrl) return item;
                return {
                    ...item,
                    notes: patch.notes !== undefined ? String(patch.notes) : item.notes,
                    cogsEstimate: patch.cogsEstimate !== undefined ? (Number(patch.cogsEstimate) > 0 ? Math.round(Number(patch.cogsEstimate)) : null) : item.cogsEstimate,
                    isOfficial: patch.isOfficial !== undefined ? Boolean(patch.isOfficial) : Boolean(item.isOfficial),
                    lowStarReviews: Array.isArray(patch.lowStarReviews) ? patch.lowStarReviews : item.lowStarReviews,
                    positiveReviews: Array.isArray(patch.positiveReviews) ? patch.positiveReviews : (item.positiveReviews || []),
                    crossMarketSpread: patch.crossMarketSpread !== undefined ? patch.crossMarketSpread : (item.crossMarketSpread || null)
                };
            });
            updatedProject = { ...p, products: nextProducts, updatedAt: nowIso };
            return updatedProject;
        });

        if (!updatedProject) return null;
        await writeStore({ activeProjectId: store.activeProjectId, projects }, deps);
        return updatedProject;
    }

    async function removeProductFromProject(projectId, productUrl, deps = {}) {
        if (!projectId || !productUrl) return null;
        const cleanUrl = canonicalizeProductUrl(productUrl);
        const store = await readStore(deps);
        const nowIso = new Date(deps.nowMs || Date.now()).toISOString();
        let updatedProject = null;

        const projects = store.projects.map((p) => {
            if (p.id !== projectId) return p;
            const nextProducts = (p.products || []).filter((item) => item.url !== cleanUrl && item.id !== productUrl);
            updatedProject = { ...p, products: nextProducts, updatedAt: nowIso };
            return updatedProject;
        });

        if (!updatedProject) return null;
        await writeStore({ activeProjectId: store.activeProjectId, projects }, deps);
        return updatedProject;
    }

    function exportProjectJson(project) {
        return JSON.stringify({
            exportedAt: new Date().toISOString(),
            schema: 'si_seller_project_v1',
            project: project || null
        }, null, 2);
    }

    const api = {
        STORAGE_KEY,
        MAX_PROJECTS,
        MAX_PRODUCTS_PER_PROJECT,
        slugifyProjectName,
        canonicalizeProductUrl,
        normalizeProduct,
        readStore,
        writeStore,
        listProjects,
        createProject,
        renameProject,
        deleteProject,
        addProductToProject,
        updateProductMeta,
        removeProductFromProject,
        exportProjectJson
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
    const _win = typeof window !== 'undefined' ? window : root;
    if (_win) {
        _win.SellerProjectStore = api;
    }
})(typeof globalThis !== 'undefined' ? globalThis : this);
