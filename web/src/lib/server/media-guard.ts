import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB

const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif'
};

export interface UrlValidationResult {
  valid: boolean;
  reason?: string;
  url?: URL;
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = String(rawIp || '').trim().replace(/^\[|\]$/g, '');
  if (!ip) return true;

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  if (/^::ffff:/i.test(ip)) {
    const mapped = ip.replace(/^::ffff:/i, '');
    return isPrivateOrReservedIp(mapped);
  }

  const family = net.isIP(ip);
  if (family === 4) {
    const parts = ip.split('.').map((n) => parseInt(n, 10));
    if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
    if (a === 192 && b === 168) return true; // RFC1918
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast/reserved
    return false;
  }

  if (family === 6) {
    const low = ip.toLowerCase();
    if (low === '::' || low === '::1') return true;
    if (low.startsWith('fc') || low.startsWith('fd')) return true; // ULA fc00::/7
    if (low.startsWith('fe8') || low.startsWith('fe9') || low.startsWith('fea') || low.startsWith('feb')) {
      return true; // link-local fe80::/10
    }
    if (low.startsWith('ff')) return true; // multicast
    return false;
  }

  return true;
}

export function validateSafeImageUrl(rawUrl: string): UrlValidationResult {
  const clean = String(rawUrl || '').trim();
  if (!clean || clean.length > 2048) {
    return { valid: false, reason: 'URL gambar kosong atau terlalu panjang' };
  }
  if (/^(data|file|javascript|ftp|blob):/i.test(clean)) {
    return { valid: false, reason: 'Protokol URL tidak diizinkan (hanya HTTPS)' };
  }

  let parsed: URL;
  try {
    parsed = new URL(clean);
  } catch {
    return { valid: false, reason: 'Format URL gambar tidak valid' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, reason: 'Hanya URL HTTPS publik yang diizinkan' };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'Kredensial dalam URL tidak diizinkan' };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    return { valid: false, reason: 'Hostname lokal/internal diblokir (SSRF Guard)' };
  }

  if (net.isIP(host) !== 0 && isPrivateOrReservedIp(host)) {
    return { valid: false, reason: 'Alamat IP privat atau metadata diblokir (SSRF Guard)' };
  }

  return { valid: true, url: parsed };
}

async function assertPublicDnsResolution(hostname: string): Promise<boolean> {
  const cleanHost = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (net.isIP(cleanHost) !== 0) {
    return !isPrivateOrReservedIp(cleanHost);
  }
  try {
    const records = await dns.lookup(cleanHost, { all: true });
    if (!records || records.length === 0) return false;
    return records.every((rec) => !isPrivateOrReservedIp(rec.address));
  } catch {
    return false;
  }
}

export interface SafeImageFetchResult {
  ok: boolean;
  statusCode: number;
  reason?: string;
  buffer?: Buffer;
  contentType?: string;
  ext?: string;
  sha256?: string;
  finalUrl?: string;
}

export async function fetchImageSafely(
  rawUrl: string,
  timeoutMs = 8_000,
  maxRedirects = 2
): Promise<SafeImageFetchResult> {
  let currentUrl = rawUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const check = validateSafeImageUrl(currentUrl);
    if (!check.valid || !check.url) {
      return { ok: false, statusCode: 400, reason: check.reason || 'URL tidak aman' };
    }

    const dnsOk = await assertPublicDnsResolution(check.url.hostname);
    if (!dnsOk) {
      return { ok: false, statusCode: 400, reason: 'DNS host mengarah ke IP privat/diblokir' };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(check.url.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8'
        },
        cache: 'no-store'
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location || hop === maxRedirects) {
          return { ok: false, statusCode: 400, reason: 'Redirect URL gambar ditolak atau melebihi batas' };
        }
        currentUrl = new URL(location, check.url).toString();
        continue;
      }

      if (!res.ok) {
        return { ok: false, statusCode: 422, reason: `Gagal mengunduh gambar (HTTP ${res.status})` };
      }

      const rawMime = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      const ext = ALLOWED_MIME_TO_EXT[rawMime];
      if (!ext) {
        return { ok: false, statusCode: 400, reason: 'Tipe konten bukan gambar yang didukung (MIME image/*)' };
      }

      const contentLen = Number(res.headers.get('content-length') || 0);
      if (contentLen > MAX_IMAGE_BYTES) {
        return { ok: false, statusCode: 400, reason: 'Ukuran gambar melebihi batas 2 MB' };
      }

      const ab = await res.arrayBuffer();
      const buffer = Buffer.from(ab);
      if (buffer.byteLength === 0 || buffer.byteLength > MAX_IMAGE_BYTES) {
        return { ok: false, statusCode: 400, reason: 'Ukuran gambar kosong atau melebihi 2 MB' };
      }

      const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
      return {
        ok: true,
        statusCode: 200,
        buffer,
        contentType: rawMime,
        ext,
        sha256,
        finalUrl: check.url.toString()
      };
    } catch {
      return { ok: false, statusCode: 504, reason: 'Waktu unduh gambar habis atau jaringan gagal' };
    } finally {
      clearTimeout(timer);
    }
  }

  return { ok: false, statusCode: 400, reason: 'Gagal memvalidasi rantai URL gambar' };
}
