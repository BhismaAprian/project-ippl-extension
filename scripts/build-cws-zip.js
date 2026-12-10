#!/usr/bin/env node
/**
 * scripts/build-cws-zip.js
 *
 * Skrip pengemas rilis bersih Chrome Web Store (v1.0.0 Unlisted) tanpa mengubah
 * konfigurasi pengujian lokal Phase 6 di direktori sumber extension/.
 *
 * Langkah:
 * 1. Salin extension/ ke direktori staging dist-cws/.
 * 2. Hapus artefak warisan (popup/) dan aset PWA tak terpakai di icons/.
 * 3. Sinkronkan versi ke 1.0.0 pada manifest.json, constant.js, sidepanel.html, service-worker.js.
 * 4. Hapus host_permissions & externally_connectable localhost/127.0.0.1 dari manifest.json,
 *    serta batasi polling alarm di service-worker.js hanya untuk sesi cloud HTTPS nyata.
 * 5. Bersihkan istilah promosi terlarang pada komentar/log kode (AGENTS.md §3.8).
 * 6. Validasi dimensi piksel ikon PNG (16/48/128), zero secrets, dan ukuran <= 5.0 MB.
 * 7. Kemas isi dist-cws/ ke shopping-intelligence-v1.0.0.zip di root proyek.
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT_DIR, 'extension');
const STAGING_DIR = path.join(ROOT_DIR, 'dist-cws');
const RELEASE_VERSION = '1.11.0';
const OUTPUT_ZIP = path.join(ROOT_DIR, `shopping-intelligence-v${RELEASE_VERSION}.zip`);
const MAX_PACKAGE_BYTES = 5 * 1024 * 1024; // 5.0 MB (NFR-04)

const UNUSED_ICON_FILES = [
    'apple-touch-icon.png',
    'favicon.ico',
    'favicon.svg',
    'site.webmanifest'
];

function copyDirRecursive(src, dest) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
        const srcPath = path.join(src, entry.name);
        const destPath = path.join(dest, entry.name);
        if (entry.isDirectory()) {
            copyDirRecursive(srcPath, destPath);
        } else {
            fs.copyFileSync(srcPath, destPath);
        }
    }
}

function walkFiles(dir) {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) out.push(...walkFiles(full));
        else out.push(full);
    }
    return out;
}

function readPngDimensions(filePath) {
    const buf = fs.readFileSync(filePath);
    const sig = buf.subarray(0, 8).toString('hex');
    if (sig !== '89504e470d0a1a0a') {
        throw new Error(`Berkas bukan PNG valid: ${filePath}`);
    }
    return {
        width: buf.readUInt32BE(16),
        height: buf.readUInt32BE(20),
        bytes: buf.length
    };
}

function sanitizeBuzzwords(text) {
    return text
        .replace(/God-Level Scraper/gi, 'Cascade 3-Layer Scraper')
        .replace(/God-Level/gi, 'Cascade 3-Layer')
        .replace(/Ultimate Deal Checker/gi, 'Weighted Deal Checker')
        .replace(/Ultimate Deal Score/gi, 'Weighted Deal Score');
}

function buildRelease() {
    console.log(`[CWS-Build] Memulai pengemasan rilis v${RELEASE_VERSION}...`);

    // 1. Bersihkan & salin ke dist-cws/
    fs.rmSync(STAGING_DIR, { recursive: true, force: true });
    fs.rmSync(OUTPUT_ZIP, { force: true });
    copyDirRecursive(SRC_DIR, STAGING_DIR);

    // 2. Hapus folder warisan popup/ & aset PWA tidak terpakai
    fs.rmSync(path.join(STAGING_DIR, 'popup'), { recursive: true, force: true });
    for (const unused of UNUSED_ICON_FILES) {
        fs.rmSync(path.join(STAGING_DIR, 'icons', unused), { force: true });
    }

    // 3. Transformasi manifest.json untuk Chrome Web Store
    const manifestPath = path.join(STAGING_DIR, 'manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    manifest.version = RELEASE_VERSION;

    const isLocalPattern = (pattern) => /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(String(pattern || ''));

    if (Array.isArray(manifest.host_permissions)) {
        manifest.host_permissions = manifest.host_permissions.filter((p) => !isLocalPattern(p));
    }

    if (manifest.externally_connectable && Array.isArray(manifest.externally_connectable.matches)) {
        const filteredMatches = manifest.externally_connectable.matches.filter((p) => !isLocalPattern(p));
        if (filteredMatches.length === 0) {
            delete manifest.externally_connectable;
        } else {
            manifest.externally_connectable.matches = filteredMatches;
        }
    }

    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 4) + '\n', 'utf8');

    // 4. Sinkronisasi versi di constant.js & sidepanel.html
    const constantPath = path.join(STAGING_DIR, 'shared', 'constant.js');
    let constantJs = fs.readFileSync(constantPath, 'utf8');
    constantJs = constantJs.replace(
        /_win\.APP_VERSION\s*=\s*['"][^'"]+['"]/,
        `_win.APP_VERSION = '${RELEASE_VERSION}'`
    );
    fs.writeFileSync(constantPath, constantJs, 'utf8');

    const sidepanelHtmlPath = path.join(STAGING_DIR, 'sidepanel', 'sidepanel.html');
    let sidepanelHtml = fs.readFileSync(sidepanelHtmlPath, 'utf8');
    sidepanelHtml = sidepanelHtml.replace(
        /(<span class="version-tag" id="version">)v[^<]+(<\/span>)/,
        `$1v${RELEASE_VERSION}$2`
    );
    fs.writeFileSync(sidepanelHtmlPath, sidepanelHtml, 'utf8');

    // 5. Sinkronisasi versi & nonaktifkan auto-polling localhost di service-worker.js
    const swPath = path.join(STAGING_DIR, 'background', 'service-worker.js');
    let swJs = fs.readFileSync(swPath, 'utf8');
    swJs = swJs
        .replace(/Version:\s*0\.\d+\.\d+/g, `Version: ${RELEASE_VERSION}`)
        .replace(/version\s+0\.\d+\.\d+/g, `version ${RELEASE_VERSION}`)
        .replace(/version:\s*['"]0\.\d+\.\d+['"]/g, `version: '${RELEASE_VERSION}'`)
        .replace(/getManifest\?\.\(\)\.version\s*\|\|\s*['"]0\.\d+\.\d+['"]/g, `getManifest?.().version || '${RELEASE_VERSION}'`);

    // Pastikan ensurePendingBundlesAlarm() hanya berjalan jika target backend HTTPS nyata (!isLocalBackendUrl)
    swJs = swJs.replace(
        /function ensurePendingBundlesAlarm\(\)\s*\{\s*if \(typeof chrome !== 'undefined' && chrome\.alarms && typeof chrome\.alarms\.create === 'function'\) \{\s*try \{\s*chrome\.alarms\.create\(PENDING_BUNDLES_ALARM_NAME, \{ periodInMinutes: 1 \}\);\s*\} catch \(e\) \{ \}\s*\}\s*\}/,
        `function ensurePendingBundlesAlarm() {
    if (isLocalBackendUrl(BACKEND_SYNC_BASE)) return;
    if (typeof chrome !== 'undefined' && chrome.alarms && typeof chrome.alarms.create === 'function') {
        try {
            chrome.alarms.create(PENDING_BUNDLES_ALARM_NAME, { periodInMinutes: 1 });
        } catch (e) { }
    }
}`
    );

    // Nonaktifkan fallback dev-local-bypass-token pada pollPendingCheckoutBundles untuk bundel CWS
    swJs = swJs.replace(
        /const token = session\?\.accessToken \|\| \(isLocalBackendUrl\(baseUrl\) \? DEV_LOCAL_BYPASS_TOKEN : null\);/,
        `const token = (!isLocalBackendUrl(baseUrl) && session?.accessToken) ? session.accessToken : null;`
    );

    fs.writeFileSync(swPath, swJs, 'utf8');

    // 6. Sanitasi komentar/log dari istilah promosi terlarang (AGENTS.md §3.8)
    for (const filePath of walkFiles(STAGING_DIR)) {
        if (!filePath.endsWith('.js')) continue;
        const original = fs.readFileSync(filePath, 'utf8');
        const cleaned = sanitizeBuzzwords(original);
        if (cleaned !== original) {
            fs.writeFileSync(filePath, cleaned, 'utf8');
        }
    }

    // 7. Validasi pasca-staging
    const expectedIcons = [
        ['16', 16],
        ['48', 48],
        ['128', 128]
    ];
    for (const [key, px] of expectedIcons) {
        const rel = manifest.icons?.[key];
        if (!rel) throw new Error(`manifest.icons["${key}"] tidak ditemukan`);
        const dim = readPngDimensions(path.join(STAGING_DIR, rel));
        if (dim.width !== px || dim.height !== px) {
            throw new Error(`Dimensi ${rel} (${dim.width}x${dim.height}) tidak cocok dengan target ${px}x${px}`);
        }
    }

    const nonHttpsHosts = (manifest.host_permissions || []).filter((h) => !h.startsWith('https://'));
    if (nonHttpsHosts.length > 0) {
        throw new Error(`Ditemukan host_permissions non-HTTPS: ${nonHttpsHosts.join(', ')}`);
    }

    const stagedFiles = walkFiles(STAGING_DIR);
    let totalBytes = 0;
    const secretRegex = /(gsk_[A-Za-z0-9_-]{8,}|AIza[0-9A-Za-z_-]{10,}|exa_[A-Za-z0-9_-]{8,}|sk-[A-Za-z0-9_-]{12,}|mgk_live_[A-Za-z0-9_-]{8,})/;
    for (const f of stagedFiles) {
        totalBytes += fs.statSync(f).size;
        if (/\.(js|json|html|css)$/.test(f)) {
            const content = fs.readFileSync(f, 'utf8');
            if (secretRegex.test(content)) {
                throw new Error(`Terdeteksi potensi API key plaintext di ${path.relative(STAGING_DIR, f)}`);
            }
            if (f.endsWith('.html') && /\bon[a-z]+\s*=/i.test(content)) {
                throw new Error(`Terdeteksi inline event handler di ${path.relative(STAGING_DIR, f)}`);
            }
        }
    }

    if (totalBytes > MAX_PACKAGE_BYTES) {
        throw new Error(`Ukuran dist-cws (${totalBytes} B) melebihi batas 5.0 MB (${MAX_PACKAGE_BYTES} B)`);
    }

    // 8. Kemas isi dist-cws/ ke shopping-intelligence-v1.0.0.zip (manifest.json di root zip)
    const pyZipScript = `
import os, sys, zipfile
src_dir, out_zip = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(out_zip, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
    for root, dirs, files in os.walk(src_dir):
        dirs.sort()
        for name in sorted(files):
            full = os.path.join(root, name)
            rel = os.path.relpath(full, src_dir)
            zf.write(full, rel)
`;
    execFileSync('python3', ['-c', pyZipScript, STAGING_DIR, OUTPUT_ZIP], { stdio: 'inherit' });

    const zipBytes = fs.statSync(OUTPUT_ZIP).size;
    console.log(`[CWS-Build] Selesai!`);
    console.log(`  - Staging dir : ${path.relative(ROOT_DIR, STAGING_DIR)} (${stagedFiles.length} file, ${totalBytes} B)`);
    console.log(`  - Output ZIP  : ${path.relative(ROOT_DIR, OUTPUT_ZIP)} (${zipBytes} B / ${(zipBytes / 1024).toFixed(1)} KB)`);
    console.log(`  - Manifest v  : ${manifest.version}`);
    console.log(`  - Hosts HTTPS : ${(manifest.host_permissions || []).length} (0 localhost)`);
}

buildRelease();
