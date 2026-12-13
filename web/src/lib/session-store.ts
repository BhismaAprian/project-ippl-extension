'use client';

import type {
  KeywordHistorySnapshot,
  ShopHistorySnapshot,
  WebKeywordSession,
  WebPdpAuditSnapshot,
  WebSellerProject,
  WebShopResearchSnapshot,
  WebSrpItem
} from '@/lib/extension-bridge';
import { computeDashboardKpis } from '@/lib/market-analytics';

const SESSIONS_KEY = 'si_web_keyword_sessions_v1';
const PDP_AUDIT_KEY = 'si_web_pdp_audit_v1';
const COMPETITOR_TARGET_KEY = 'si_web_competitor_target_v1';
const SELLER_PROJECTS_KEY = 'si_seller_projects_v1';
const SHOP_RESEARCH_KEY = 'si_shop_research_v1';
const KEYWORD_HISTORY_KEY = 'si_keyword_history_v1';
const SHOP_HISTORY_KEY = 'si_shop_history_v1';
const MAX_HISTORY_PER_KEY = 20;
const MAX_TOP_ITEMS_PER_SNAPSHOT = 30;
const HISTORY_DEDUP_MS = 5 * 60 * 1000;

export interface CompetitorLabTarget {
  productTitle: string;
  marketplace: string;
  price: number;
  marketMedianPrice: number | null;
  keyword: string;
  url?: string;
  shopName?: string | null;
  reviews?: Array<{ text: string; rating?: number; variant?: string | null }>;
}

/**
 * Dataset contoh realistis agar Web App langsung dapat dieksplorasi pada Mode Tamu
 * sebelum pengguna menyinkronkan sesi nyata dari Chrome Extension.
 */
export function buildSampleKeywordSessions(): WebKeywordSession[] {
  const now = new Date().toISOString();
  const hijabItems: WebSrpItem[] = [
    {
      url: 'https://shopee.co.id/Hijab-Voal-Laser-Cut-Premium-i.101.1001',
      title: 'Hijab Voal Premium Laser Cut 115x115 Anti Letoy',
      marketplace: 'shopee',
      shopName: 'Hijab Official Bandung',
      location: 'Kota Bandung',
      price: 29500,
      originalPrice: 45000,
      rating: 4.9,
      reviewCount: 1840,
      soldCount: 8400,
      monthlySoldEst: 680,
      monthlyRevenueEst: 20_060_000,
      listingAgeMonths: 14,
      isOfficial: true
    },
    {
      url: 'https://shopee.co.id/Hijab-Voal-Motif-Ultrafine-i.101.1002',
      title: 'Hijab Voal Motif Ultrafine Segi Empat Kemasan Box',
      marketplace: 'shopee',
      shopName: 'Aira Scarf Studio',
      location: 'Jakarta Selatan',
      price: 59000,
      originalPrice: 79000,
      rating: 4.8,
      reviewCount: 420,
      soldCount: 1450,
      monthlySoldEst: 360,
      monthlyRevenueEst: 21_240_000,
      listingAgeMonths: 4,
      isOfficial: true
    },
    {
      url: 'https://shopee.co.id/Hijab-Voal-Polos-Harian-i.101.1003',
      title: 'Hijab Segi Empat Voal Polos 110x110 Jahit Tepi',
      marketplace: 'shopee',
      shopName: 'Grosir Kerudung Solo',
      location: 'Kota Surakarta',
      price: 16500,
      originalPrice: 22000,
      rating: 4.7,
      reviewCount: 3120,
      soldCount: 14000,
      monthlySoldEst: 720,
      monthlyRevenueEst: 11_880_000,
      listingAgeMonths: 28,
      isOfficial: false
    },
    {
      url: 'https://shopee.co.id/Hijab-Voal-Syari-130-i.101.1004',
      title: 'Hijab Voal Syari Jumbo 130x130 Bahan Adem Tidak Nerawang',
      marketplace: 'shopee',
      shopName: 'Nadia Modest Wear',
      location: 'Kota Depok',
      price: 44000,
      originalPrice: 55000,
      rating: 4.9,
      reviewCount: 195,
      soldCount: 640,
      monthlySoldEst: 310,
      monthlyRevenueEst: 13_640_000,
      listingAgeMonths: 2,
      isOfficial: false
    },
    {
      url: 'https://shopee.co.id/Hijab-Voal-Waterproof-i.101.1005',
      title: 'Hijab Voal Watersplash Anti Air Motif Minimalis 115cm',
      marketplace: 'shopee',
      shopName: 'Kala Scarf Official',
      location: 'Kota Bandung',
      price: 89000,
      originalPrice: 115000,
      rating: 4.8,
      reviewCount: 92,
      soldCount: 320,
      monthlySoldEst: 140,
      monthlyRevenueEst: 12_460_000,
      listingAgeMonths: 2.5,
      isOfficial: true
    },
    {
      url: 'https://shopee.co.id/Hijab-Voal-Ekonomis-i.101.1006',
      title: 'Kerudung Voal Harian Murah Bahan Katun Ringan',
      marketplace: 'shopee',
      shopName: 'Toko Hijab Cicalengka',
      location: 'Kab. Bandung',
      price: 9500,
      originalPrice: 14000,
      rating: 4.4,
      reviewCount: 510,
      soldCount: 2800,
      monthlySoldEst: 180,
      monthlyRevenueEst: 1_710_000,
      listingAgeMonths: 18,
      isOfficial: false
    },
    {
      url: 'https://shopee.co.id/Hijab-Voal-Signature-i.101.1007',
      title: 'Hijab Voal Signature Print Exclusive Hardbox',
      marketplace: 'shopee',
      shopName: 'Luma Modest Mall',
      location: 'Jakarta Pusat',
      price: 149000,
      originalPrice: 185000,
      rating: 5.0,
      reviewCount: 140,
      soldCount: 490,
      monthlySoldEst: 95,
      monthlyRevenueEst: 14_155_000,
      listingAgeMonths: 7,
      isOfficial: true
    },
    {
      url: 'https://shopee.co.id/Hijab-Voal-Baru-i.101.1008',
      title: 'Hijab Voal Pastel Series Laser Cut 115x115',
      marketplace: 'shopee',
      shopName: 'Raya Hijab Lab',
      location: 'Kota Bekasi',
      price: 34000,
      originalPrice: 42000,
      rating: 4.9,
      reviewCount: 38,
      soldCount: 190,
      monthlySoldEst: 190,
      monthlyRevenueEst: 6_460_000,
      listingAgeMonths: 0.8,
      isOfficial: false
    }
  ];

  const botolItems: WebSrpItem[] = [
    {
      url: 'https://shopee.co.id/Tumbler-Stainless-600ml-i.202.2001',
      title: 'Tumbler Vacuum Stainless Steel 600ml Tahan Dingin 12 Jam',
      marketplace: 'shopee',
      shopName: 'Hydro Home Official',
      location: 'Jakarta Utara',
      price: 68000,
      originalPrice: 95000,
      rating: 4.9,
      reviewCount: 920,
      soldCount: 4100,
      monthlySoldEst: 420,
      monthlyRevenueEst: 28_560_000,
      listingAgeMonths: 11,
      isOfficial: true
    },
    {
      url: 'https://shopee.co.id/Tumbler-Sport-1000ml-i.202.2002',
      title: 'Botol Minum Vacuum 1000ml Sedotan Lipat Anti Bocor',
      marketplace: 'shopee',
      shopName: 'Urban Flask Store',
      location: 'Kota Tangerang',
      price: 119000,
      originalPrice: 159000,
      rating: 4.8,
      reviewCount: 280,
      soldCount: 1150,
      monthlySoldEst: 290,
      monthlyRevenueEst: 34_510_000,
      listingAgeMonths: 4,
      isOfficial: true
    },
    {
      url: 'https://shopee.co.id/Tumbler-Kopi-500ml-i.202.2003',
      title: 'Tumbler Kopi 500ml Insulated Matte Finish Anti Slip',
      marketplace: 'shopee',
      shopName: 'Kopi Gear ID',
      location: 'Kota Surabaya',
      price: 49000,
      originalPrice: 69000,
      rating: 4.7,
      reviewCount: 165,
      soldCount: 740,
      monthlySoldEst: 245,
      monthlyRevenueEst: 12_005_000,
      listingAgeMonths: 3,
      isOfficial: false
    },
    {
      url: 'https://shopee.co.id/Tumbler-Premium-1200ml-i.202.2004',
      title: 'Tumbler Handle 1200ml Stainless 304 Food Grade',
      marketplace: 'shopee',
      shopName: 'Nordic Bottle Mall',
      location: 'Jakarta Barat',
      price: 225000,
      originalPrice: 280000,
      rating: 4.9,
      reviewCount: 410,
      soldCount: 1900,
      monthlySoldEst: 155,
      monthlyRevenueEst: 34_875_000,
      listingAgeMonths: 16,
      isOfficial: true
    }
  ];

  return [
    {
      id: 'shopee::hijab voal',
      keyword: 'hijab voal',
      marketplace: 'shopee',
      url: 'https://shopee.co.id/search?keyword=hijab%20voal',
      updatedAt: now,
      items: hijabItems,
      excludedIds: [],
      source: 'sample'
    },
    {
      id: 'shopee::tumbler stainless',
      keyword: 'tumbler stainless',
      marketplace: 'shopee',
      url: 'https://shopee.co.id/search?keyword=tumbler%20stainless',
      updatedAt: now,
      items: botolItems,
      excludedIds: [],
      source: 'sample'
    }
  ];
}

export function loadLocalKeywordSessions(): WebKeywordSession[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SESSIONS_KEY);
    if (!raw) return buildSampleKeywordSessions();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return buildSampleKeywordSessions();
    return parsed as WebKeywordSession[];
  } catch {
    return buildSampleKeywordSessions();
  }
}

export function saveLocalKeywordSessions(sessions: WebKeywordSession[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions.slice(0, 30)));
  } catch {
    // Abaikan jika quota storage penuh
  }
}

export function mergeKeywordSessions(
  existing: WebKeywordSession[],
  incoming: WebKeywordSession[]
): WebKeywordSession[] {
  const byId = new Map<string, WebKeywordSession>();
  for (const s of existing) {
    if (s && s.id) byId.set(s.id, s);
  }
  for (const s of incoming) {
    if (!s || !s.id) continue;
    const prev = byId.get(s.id);
    byId.set(s.id, {
      ...prev,
      ...s,
      excludedIds: Array.isArray(s.excludedIds) ? s.excludedIds : (prev?.excludedIds || [])
    });
  }
  // Jika ada data nyata (extension/cloud), tempatkan di atas sample
  return Array.from(byId.values()).sort((a, b) => {
    const aSample = a.source === 'sample' ? 1 : 0;
    const bSample = b.source === 'sample' ? 1 : 0;
    if (aSample !== bSample) return aSample - bSample;
    return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
  });
}

export function loadLocalPdpAudit(): WebPdpAuditSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PDP_AUDIT_KEY);
    return raw ? (JSON.parse(raw) as WebPdpAuditSnapshot) : null;
  } catch {
    return null;
  }
}

export function saveLocalPdpAudit(audit: WebPdpAuditSnapshot | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!audit) window.localStorage.removeItem(PDP_AUDIT_KEY);
    else window.localStorage.setItem(PDP_AUDIT_KEY, JSON.stringify(audit));
  } catch {
    // Abaikan error storage
  }
}

export function loadCompetitorLabTarget(): CompetitorLabTarget | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(COMPETITOR_TARGET_KEY);
    return raw ? (JSON.parse(raw) as CompetitorLabTarget) : null;
  } catch {
    return null;
  }
}

export function saveCompetitorLabTarget(target: CompetitorLabTarget): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(COMPETITOR_TARGET_KEY, JSON.stringify(target));
  } catch {
    // Abaikan error storage
  }
}

export function buildSampleSellerProjects(): WebSellerProject[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'proj_hijab_voal',
      name: 'Hijab Voal',
      description: 'Validasi produk hijab voal premium, packaging box, dan variasi anti-letoy.',
      createdAt: now,
      updatedAt: now,
      source: 'sample',
      products: [
        {
          id: 'https://shopee.co.id/Hijab-Voal-Laser-Cut-Premium-i.101.1001',
          url: 'https://shopee.co.id/Hijab-Voal-Laser-Cut-Premium-i.101.1001',
          marketplace: 'shopee',
          title: 'Hijab Voal Premium Laser Cut 115x115 Anti Letoy',
          price: 29500,
          originalPrice: 45000,
          rating: 4.9,
          reviewCount: 1840,
          soldCount: 8400,
          monthlySoldEst: 680,
          monthlyRevenueEst: 20_060_000,
          listingAgeMonths: 14,
          shopName: 'Hijab Official Bandung',
          location: 'Kota Bandung',
          sourceKeyword: 'hijab voal premium',
          isOfficial: true,
          cogsEstimate: 14500,
          notes: 'Margin bagus bila bundle 3 pcs dengan box kraft.',
          lowStarReviews: [
            { text: 'Warna Milo agak beda dari foto, lebih ke coklat tua.', starRating: 2, variant: 'Milo' },
            { text: 'Plastik tipis saat pengiriman, ujung box penyok.', starRating: 1, variant: 'Dusty Pink' }
          ],
          positiveReviews: [
            { text: 'Milo bahan voal ultrafine tegak di dahi dan mudah dibentuk.', starRating: 5, variant: 'Milo' },
            { text: 'Sage warna elegan, laser cut rapi tanpa benang sisa.', starRating: 5, variant: 'Sage' },
            { text: 'Dusty Pink adem dipakai seharian dan packaging rapi.', starRating: 5, variant: 'Dusty Pink' }
          ],
          addedAt: now
        },
        {
          id: 'https://shopee.co.id/Hijab-Voal-Motif-Ultrafine-i.101.1002',
          url: 'https://shopee.co.id/Hijab-Voal-Motif-Ultrafine-i.101.1002',
          marketplace: 'shopee',
          title: 'Hijab Voal Motif Ultrafine Segi Empat Kemasan Box',
          price: 59000,
          originalPrice: 79000,
          rating: 4.8,
          reviewCount: 420,
          soldCount: 1450,
          monthlySoldEst: 360,
          monthlyRevenueEst: 21_240_000,
          listingAgeMonths: 4,
          shopName: 'Aira Scarf Studio',
          location: 'Jakarta Selatan',
          sourceKeyword: 'hijab voal premium',
          isOfficial: false,
          cogsEstimate: 28000,
          notes: 'Listing baru 4 bulan sudah tembus 21 jt/bln.',
          lowStarReviews: [
            { text: 'Jahitan tepi di salah satu sisi agak berbulu.', starRating: 2, variant: 'Sage' }
          ],
          positiveReviews: [
            { text: 'Sage motif eksklusif dan box cocok buat kado.', starRating: 5, variant: 'Sage' },
            { text: 'Navy bahannya ringan tidak nerawang.', starRating: 5, variant: 'Navy' }
          ],
          addedAt: now
        }
      ]
    },
    {
      id: 'proj_jaket_kerja',
      name: 'Jaket Kerja',
      description: 'Referensi jaket coach/workwear pria dengan keluhan ukuran dan bahan.',
      createdAt: now,
      updatedAt: now,
      source: 'sample',
      products: [
        {
          id: 'https://tokopedia.com/urbanworkwear/jaket-kanvas-twill-pria',
          url: 'https://tokopedia.com/urbanworkwear/jaket-kanvas-twill-pria',
          marketplace: 'tokopedia',
          title: 'Jaket Kerja Kanvas Twill Unisex Saku Utility Anti Gerah',
          price: 189000,
          originalPrice: 245000,
          rating: 4.8,
          reviewCount: 310,
          soldCount: 1120,
          monthlySoldEst: 210,
          monthlyRevenueEst: 39_690_000,
          listingAgeMonths: 6,
          shopName: 'Urban Workwear ID',
          location: 'Kota Bandung',
          sourceKeyword: 'jaket kerja pria',
          cogsEstimate: 98000,
          notes: 'Potensi diferensiasi di size XXL & panduan lingkar dada.',
          lowStarReviews: [
            { text: 'Size L kekecilan di bahu, harus naik satu ukuran.', starRating: 2, variant: 'Hitam - L' },
            { text: 'Kancing lepas setelah 2 kali cuci.', starRating: 1, variant: 'Army - M' }
          ],
          addedAt: now
        }
      ]
    }
  ];
}

export function loadLocalSellerProjects(): WebSellerProject[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SELLER_PROJECTS_KEY);
    if (!raw) return buildSampleSellerProjects();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return buildSampleSellerProjects();
    return parsed as WebSellerProject[];
  } catch {
    return buildSampleSellerProjects();
  }
}

export function saveLocalSellerProjects(projects: WebSellerProject[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SELLER_PROJECTS_KEY, JSON.stringify(projects.slice(0, 20)));
  } catch {
    // Abaikan jika quota storage penuh
  }
}

export function mergeSellerProjects(
  existing: WebSellerProject[],
  incoming: WebSellerProject[]
): WebSellerProject[] {
  const byId = new Map<string, WebSellerProject>();
  for (const p of existing) {
    if (p && p.id) byId.set(p.id, p);
  }
  for (const inc of incoming) {
    if (!inc || !inc.id) continue;
    const prev = byId.get(inc.id);
    if (!prev) {
      byId.set(inc.id, inc);
      continue;
    }
    const prodMap = new Map<string, WebSellerProject['products'][number]>();
    for (const item of prev.products || []) {
      if (item?.url) prodMap.set(item.url, item);
    }
    for (const item of inc.products || []) {
      if (!item?.url) continue;
      const oldItem = prodMap.get(item.url);
      prodMap.set(item.url, { ...oldItem, ...item });
    }
    byId.set(inc.id, {
      ...prev,
      ...inc,
      products: Array.from(prodMap.values()),
      source: inc.source || prev.source
    });
  }
  return Array.from(byId.values()).sort((a, b) => {
    const aSample = a.source === 'sample' ? 1 : 0;
    const bSample = b.source === 'sample' ? 1 : 0;
    if (aSample !== bSample) return aSample - bSample;
    return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
  });
}

export function buildSampleShopSnapshots(): WebShopResearchSnapshot[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'shopee::hijab-official-bandung',
      marketplace: 'shopee',
      shopSlug: 'hijab-official-bandung',
      shopName: 'Hijab Official Bandung',
      shopUrl: 'https://shopee.co.id/hijab-official-bandung',
      location: 'Kota Bandung',
      badge: 'Shopee Mall',
      rating: 4.9,
      totalActiveProducts: 64,
      reportedTotalProducts: 64,
      catalogComplete: true,
      lastHarvestedPage: 2,
      outOfStockCount: 2,
      includeOutOfStock: false,
      estMonthlySold: 2140,
      estMonthlyRevenueIdr: 86_420_000,
      priceDistribution: [
        { label: '<25rb', count: 8, revenue30d: 7_200_000 },
        { label: '25–50rb', count: 32, revenue30d: 44_600_000 },
        { label: '50–100rb', count: 18, revenue30d: 26_120_000 },
        { label: '100–250rb', count: 6, revenue30d: 8_500_000 },
        { label: '250–500rb', count: 0, revenue30d: 0 },
        { label: '500rb+', count: 0, revenue30d: 0 }
      ],
      categoryDistribution: [
        { category: 'Hijab Voal', count: 28, sharePct: 44 },
        { category: 'Pashmina Silk', count: 16, sharePct: 25 },
        { category: 'Inner Ciput', count: 12, sharePct: 19 },
        { category: 'Gift Box', count: 8, sharePct: 12 }
      ],
      topProducts: [
        {
          id: 'https://shopee.co.id/Hijab-Voal-Laser-Cut-Premium-i.101.1001',
          url: 'https://shopee.co.id/Hijab-Voal-Laser-Cut-Premium-i.101.1001',
          marketplace: 'shopee',
          title: 'Hijab Voal Premium Laser Cut 115x115 Anti Letoy',
          price: 29500,
          originalPrice: 45000,
          rating: 4.9,
          reviewCount: 1840,
          soldCount: 8400,
          monthlySoldEst: 680,
          monthlyRevenueEst: 20_060_000,
          listingAgeMonths: 14,
          isOutOfStock: false
        },
        {
          id: 'https://shopee.co.id/Pashmina-Ceruty-Babydoll-i.101.2002',
          url: 'https://shopee.co.id/Pashmina-Ceruty-Babydoll-i.101.2002',
          marketplace: 'shopee',
          title: 'Pashmina Ceruty Babydoll 180x75 Jahit Tepi Rapi',
          price: 34000,
          originalPrice: 48000,
          rating: 4.8,
          reviewCount: 920,
          soldCount: 4100,
          monthlySoldEst: 410,
          monthlyRevenueEst: 13_940_000,
          listingAgeMonths: 10,
          isOutOfStock: false
        },
        {
          id: 'https://shopee.co.id/Inner-Ciput-Rajut-4-Warna-i.101.3003',
          url: 'https://shopee.co.id/Inner-Ciput-Rajut-4-Warna-i.101.3003',
          marketplace: 'shopee',
          title: 'Inner Ciput Rajut 4 Warna Premium Anti Pusing',
          price: 18500,
          originalPrice: 25000,
          rating: 4.9,
          reviewCount: 510,
          soldCount: 2200,
          monthlySoldEst: 240,
          monthlyRevenueEst: 4_440_000,
          listingAgeMonths: 8,
          isOutOfStock: false
        },
        {
          id: 'https://shopee.co.id/Pashmina-Silk-Crinkle-Mocha-OOS-i.101.4004',
          url: 'https://shopee.co.id/Pashmina-Silk-Crinkle-Mocha-OOS-i.101.4004',
          marketplace: 'shopee',
          title: 'Pashmina Silk Crinkle Mocha Premium Lebaran Edition',
          price: 49000,
          originalPrice: 65000,
          rating: 4.9,
          reviewCount: 740,
          soldCount: 3150,
          monthlySoldEst: 320,
          monthlyRevenueEst: 15_680_000,
          listingAgeMonths: 7,
          isOutOfStock: true
        },
        {
          id: 'https://shopee.co.id/Bergo-Sport-Jersey-Instant-OOS-i.101.5005',
          url: 'https://shopee.co.id/Bergo-Sport-Jersey-Instant-OOS-i.101.5005',
          marketplace: 'shopee',
          title: 'Bergo Sport Jersey Instant Anti Kusut Size M',
          price: 27000,
          originalPrice: 36000,
          rating: 4.8,
          reviewCount: 430,
          soldCount: 1650,
          monthlySoldEst: 195,
          monthlyRevenueEst: 5_265_000,
          listingAgeMonths: 6,
          isOutOfStock: true
        }
      ],
      lowStarComplaints: [
        {
          text: 'Warna foto dengan barang asli sedikit lebih gelap di varian Sage.',
          starRating: 2,
          variant: 'Sage',
          productTitle: 'Hijab Voal Premium Laser Cut 115x115 Anti Letoy'
        },
        {
          text: 'Pengemasan hampers hanya pakai polymailer tanpa bubble wrap.',
          starRating: 1,
          variant: 'Box Kado',
          productTitle: 'Gift Box Hijab Set'
        }
      ],
      updatedAt: now,
      source: 'sample'
    },
    {
      id: 'tokopedia::hijabofficialbandung',
      marketplace: 'tokopedia',
      shopSlug: 'hijabofficialbandung',
      shopName: 'Hijab Official Bandung',
      shopUrl: 'https://www.tokopedia.com/hijabofficialbandung/product',
      location: 'Kota Bandung',
      badge: 'Official Store',
      rating: 4.9,
      totalActiveProducts: 38,
      reportedTotalProducts: 40,
      catalogComplete: true,
      lastHarvestedPage: 1,
      outOfStockCount: 1,
      includeOutOfStock: false,
      estMonthlySold: 980,
      estMonthlyRevenueIdr: 36_250_000,
      priceDistribution: [
        { label: '<25rb', count: 4, revenue30d: 3_100_000 },
        { label: '25–50rb', count: 24, revenue30d: 24_800_000 },
        { label: '50–100rb', count: 10, revenue30d: 8_350_000 }
      ],
      categoryDistribution: [
        { category: 'Hijab Voal', count: 22, sharePct: 58 },
        { category: 'Pashmina Silk', count: 16, sharePct: 42 }
      ],
      topProducts: [
        {
          id: 'https://www.tokopedia.com/hijabofficialbandung/hijab-voal-laser-cut-premium',
          url: 'https://www.tokopedia.com/hijabofficialbandung/hijab-voal-laser-cut-premium',
          marketplace: 'tokopedia',
          title: 'Hijab Voal Premium Laser Cut 115x115 Anti Letoy',
          price: 31500,
          originalPrice: 45000,
          rating: 4.9,
          reviewCount: 480,
          soldCount: 2100,
          monthlySoldEst: 260,
          monthlyRevenueEst: 8_190_000,
          listingAgeMonths: 11,
          isOutOfStock: false
        },
        {
          id: 'https://www.tokopedia.com/hijabofficialbandung/hijab-sport-viscose-pro',
          url: 'https://www.tokopedia.com/hijabofficialbandung/hijab-sport-viscose-pro',
          marketplace: 'tokopedia',
          title: 'Hijab Sport Viscose Breathable Tokopedia Exclusive',
          price: 38000,
          originalPrice: 50000,
          rating: 4.8,
          reviewCount: 210,
          soldCount: 950,
          monthlySoldEst: 140,
          monthlyRevenueEst: 5_320_000,
          listingAgeMonths: 5,
          isOutOfStock: false
        }
      ],
      lowStarComplaints: [],
      updatedAt: now,
      source: 'sample'
    }
  ];
}

export function loadLocalShopSnapshots(): WebShopResearchSnapshot[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SHOP_RESEARCH_KEY);
    if (!raw) return buildSampleShopSnapshots();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return buildSampleShopSnapshots();
    return parsed as WebShopResearchSnapshot[];
  } catch {
    return buildSampleShopSnapshots();
  }
}

export function saveLocalShopSnapshots(shops: WebShopResearchSnapshot[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SHOP_RESEARCH_KEY, JSON.stringify(shops.slice(0, 20)));
  } catch {
    // Abaikan jika quota storage penuh
  }
}

export function mergeShopSnapshots(
  existing: WebShopResearchSnapshot[],
  incoming: WebShopResearchSnapshot[]
): WebShopResearchSnapshot[] {
  const byId = new Map<string, WebShopResearchSnapshot>();
  for (const s of existing) {
    if (s && s.id) byId.set(s.id, s);
  }
  for (const inc of incoming) {
    if (!inc || !inc.id) continue;
    byId.set(inc.id, inc);
  }
  return Array.from(byId.values()).sort((a, b) => {
    const aSample = a.source === 'sample' ? 1 : 0;
    const bSample = b.source === 'sample' ? 1 : 0;
    if (aSample !== bSample) return aSample - bSample;
    return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
  });
}

export function buildSampleKeywordHistory(): Record<string, KeywordHistorySnapshot[]> {
  const sampleSession = buildSampleKeywordSessions()[0];
  if (!sampleSession) return {};
  const keywordKey = sampleSession.id;
  const baseMs = Date.now();
  const baseTop = sampleSession.items.slice(0, 12);

  const offsets = [
    { daysAgo: 14, priceFactor: 0.94, soldFactor: 0.78, revFactor: 0.74 },
    { daysAgo: 7, priceFactor: 0.98, soldFactor: 0.90, revFactor: 0.88 },
    { daysAgo: 0, priceFactor: 1.0, soldFactor: 1.0, revFactor: 1.0 }
  ];

  const list: KeywordHistorySnapshot[] = offsets
    .map((cfg, idx) => {
      const capturedAt = new Date(baseMs - cfg.daysAgo * 86_400_000).toISOString();
      const kpis = computeDashboardKpis(sampleSession.items, sampleSession.excludedIds || []);
      const officialCount = sampleSession.items.filter((i) => i.isOfficial).length;
      const officialSharePct = sampleSession.items.length > 0
        ? Math.round((officialCount / sampleSession.items.length) * 1000) / 10
        : 0;
      return {
        snapshotId: `kw_sample_${idx}_${cfg.daysAgo}`,
        keywordKey,
        keyword: sampleSession.keyword,
        marketplace: sampleSession.marketplace,
        capturedAt,
        totalProducts: Math.max(1, kpis.totalAnalyzed - (2 - idx) * 2),
        medianPrice: Math.round(kpis.medianPrice * cfg.priceFactor),
        avgPrice: Math.round(kpis.medianPrice * cfg.priceFactor * 1.05),
        estMonthlySold: Math.round(kpis.monthlySoldTotal * cfg.soldFactor),
        estMonthlyRevenueIdr: Math.round(kpis.marketSizeEst30d * cfg.revFactor),
        officialSharePct,
        topItems: baseTop.map((it, rIdx) => {
          const rankShift = idx === 2 && rIdx === 1 ? 0 : idx === 2 && rIdx === 2 ? 1 : rIdx;
          return {
            itemKey: it.url,
            rank: rankShift === 0 && idx < 2 ? rIdx + 2 : rIdx + 1,
            title: it.title,
            price: Math.round(it.price * cfg.priceFactor),
            sold: Math.round(Number(it.soldCount || 120) * cfg.soldFactor),
            rating: it.rating ?? null,
            marketplace: it.marketplace,
            productUrl: it.url,
            isOfficial: Boolean(it.isOfficial)
          };
        })
      };
    })
    .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));

  return { [keywordKey]: list };
}

export function loadKeywordHistoryLocal(): Record<string, KeywordHistorySnapshot[]> {
  if (typeof window === 'undefined') return buildSampleKeywordHistory();
  try {
    const raw = window.localStorage.getItem(KEYWORD_HISTORY_KEY);
    if (!raw) return buildSampleKeywordHistory();
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Object.keys(parsed).length > 0) {
      return parsed;
    }
  } catch {
    // Abaikan parse error
  }
  return buildSampleKeywordHistory();
}

export function saveKeywordHistoryLocal(map: Record<string, KeywordHistorySnapshot[]>): void {
  if (typeof window === 'undefined') return;
  try {
    const clean: Record<string, KeywordHistorySnapshot[]> = {};
    for (const [k, list] of Object.entries(map || {})) {
      if (!Array.isArray(list) || list.length === 0) continue;
      clean[k] = [...list]
        .sort((a, b) => String(b.capturedAt || '').localeCompare(String(a.capturedAt || '')))
        .slice(0, MAX_HISTORY_PER_KEY);
    }
    window.localStorage.setItem(KEYWORD_HISTORY_KEY, JSON.stringify(clean));
  } catch {
    // Abaikan quota penuh
  }
}

export function mergeKeywordHistoryMaps(
  a: Record<string, KeywordHistorySnapshot[]>,
  b: Record<string, KeywordHistorySnapshot[]>
): Record<string, KeywordHistorySnapshot[]> {
  const out: Record<string, KeywordHistorySnapshot[]> = { ...(a || {}) };
  for (const [key, list] of Object.entries(b || {})) {
    if (!Array.isArray(list)) continue;
    const byId = new Map<string, KeywordHistorySnapshot>();
    for (const snap of [...(out[key] || []), ...list]) {
      if (snap && snap.snapshotId) byId.set(snap.snapshotId, snap);
    }
    out[key] = Array.from(byId.values())
      .sort((aItem, bItem) => String(bItem.capturedAt || '').localeCompare(String(aItem.capturedAt || '')))
      .slice(0, MAX_HISTORY_PER_KEY);
  }
  return out;
}

export function recordKeywordHistoryLocal(
  session: WebKeywordSession,
  currentMap: Record<string, KeywordHistorySnapshot[]>,
  options: { forceSnapshot?: boolean; capturedAt?: string } = {}
): Record<string, KeywordHistorySnapshot[]> {
  const kpis = computeDashboardKpis(session.items || [], session.excludedIds || []);
  const key = session.id || `${session.marketplace}::${session.keyword.toLowerCase()}`;
  const capturedMs = options.capturedAt ? Date.parse(options.capturedAt) : Date.now();
  const capturedAt = new Date(Number.isFinite(capturedMs) ? capturedMs : Date.now()).toISOString();
  const officialCount = (session.items || []).filter((i) => i.isOfficial).length;
  const officialSharePct = session.items.length > 0
    ? Math.round((officialCount / session.items.length) * 1000) / 10
    : 0;

  const snapshot: KeywordHistorySnapshot = {
    snapshotId: `kw_${key.replace(/[^a-z0-9]+/gi, '_')}_${Date.parse(capturedAt)}_${Math.random().toString(36).slice(2, 6)}`,
    keywordKey: key,
    keyword: session.keyword,
    marketplace: session.marketplace,
    capturedAt,
    totalProducts: kpis.totalAnalyzed,
    medianPrice: kpis.medianPrice,
    avgPrice: kpis.totalAnalyzed > 0
      ? Math.round((session.items || []).reduce((s, it) => s + (Number(it.price) || 0), 0) / session.items.length)
      : 0,
    estMonthlySold: kpis.monthlySoldTotal,
    estMonthlyRevenueIdr: kpis.marketSizeEst30d,
    officialSharePct,
    topItems: (session.items || []).slice(0, MAX_TOP_ITEMS_PER_SNAPSHOT).map((it, idx) => ({
      itemKey: it.url,
      rank: idx + 1,
      title: it.title,
      price: it.price,
      sold: Number(it.soldCount) || 0,
      rating: it.rating ?? null,
      marketplace: it.marketplace,
      productUrl: it.url,
      isOfficial: Boolean(it.isOfficial)
    }))
  };

  const existing = [...(currentMap[key] || [])].sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
  const force = Boolean(options.forceSnapshot || options.capturedAt);
  if (!force && existing.length > 0 && Math.abs(Date.parse(capturedAt) - Date.parse(existing[0].capturedAt)) < HISTORY_DEDUP_MS) {
    existing[0] = { ...snapshot, snapshotId: existing[0].snapshotId };
    const next = { ...currentMap, [key]: existing.slice(0, MAX_HISTORY_PER_KEY) };
    saveKeywordHistoryLocal(next);
    return next;
  }

  const next = {
    ...currentMap,
    [key]: [snapshot, ...existing].slice(0, MAX_HISTORY_PER_KEY)
  };
  saveKeywordHistoryLocal(next);
  return next;
}

export function buildSampleShopHistory(): Record<string, ShopHistorySnapshot[]> {
  const sampleShop = buildSampleShopSnapshots()[0];
  if (!sampleShop) return {};
  const shopKey = sampleShop.id;
  const baseMs = Date.now();

  const offsets = [
    { daysAgo: 14, revFactor: 0.80, soldFactor: 0.82, priceFactor: 0.96 },
    { daysAgo: 7, revFactor: 0.91, soldFactor: 0.92, priceFactor: 0.98 },
    { daysAgo: 0, revFactor: 1.0, soldFactor: 1.0, priceFactor: 1.0 }
  ];

  const list: ShopHistorySnapshot[] = offsets
    .map((cfg, idx) => {
      const capturedAt = new Date(baseMs - cfg.daysAgo * 86_400_000).toISOString();
      const avgPrice = sampleShop.topProducts.length > 0
        ? Math.round(sampleShop.topProducts.reduce((s, p) => s + p.price, 0) / sampleShop.topProducts.length)
        : 0;
      return {
        snapshotId: `sh_sample_${idx}_${cfg.daysAgo}`,
        shopKey,
        marketplace: sampleShop.marketplace,
        shopSlug: sampleShop.shopSlug,
        shopName: sampleShop.shopName,
        capturedAt,
        totalActiveProducts: Math.max(1, sampleShop.totalActiveProducts - (2 - idx) * 3),
        estMonthlySold: Math.round(sampleShop.estMonthlySold * cfg.soldFactor),
        estMonthlyRevenueIdr: Math.round(sampleShop.estMonthlyRevenueIdr * cfg.revFactor),
        avgPrice: Math.round(avgPrice * cfg.priceFactor),
        topItems: sampleShop.topProducts.slice(0, MAX_TOP_ITEMS_PER_SNAPSHOT).map((p, rIdx) => ({
          itemKey: p.url,
          rank: rIdx + 1,
          title: p.title,
          price: Math.round(p.price * cfg.priceFactor),
          sold: Math.round(Number(p.soldCount || 100) * cfg.soldFactor),
          rating: p.rating ?? null,
          productUrl: p.url
        }))
      };
    })
    .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));

  return { [shopKey]: list };
}

export function loadShopHistoryLocal(): Record<string, ShopHistorySnapshot[]> {
  if (typeof window === 'undefined') return buildSampleShopHistory();
  try {
    const raw = window.localStorage.getItem(SHOP_HISTORY_KEY);
    if (!raw) return buildSampleShopHistory();
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Object.keys(parsed).length > 0) {
      return parsed;
    }
  } catch {
    // Abaikan parse error
  }
  return buildSampleShopHistory();
}

export function saveShopHistoryLocal(map: Record<string, ShopHistorySnapshot[]>): void {
  if (typeof window === 'undefined') return;
  try {
    const clean: Record<string, ShopHistorySnapshot[]> = {};
    for (const [k, list] of Object.entries(map || {})) {
      if (!Array.isArray(list) || list.length === 0) continue;
      clean[k] = [...list]
        .sort((a, b) => String(b.capturedAt || '').localeCompare(String(a.capturedAt || '')))
        .slice(0, MAX_HISTORY_PER_KEY);
    }
    window.localStorage.setItem(SHOP_HISTORY_KEY, JSON.stringify(clean));
  } catch {
    // Abaikan quota penuh
  }
}

export function mergeShopHistoryMaps(
  a: Record<string, ShopHistorySnapshot[]>,
  b: Record<string, ShopHistorySnapshot[]>
): Record<string, ShopHistorySnapshot[]> {
  const out: Record<string, ShopHistorySnapshot[]> = { ...(a || {}) };
  for (const [key, list] of Object.entries(b || {})) {
    if (!Array.isArray(list)) continue;
    const byId = new Map<string, ShopHistorySnapshot>();
    for (const snap of [...(out[key] || []), ...list]) {
      if (snap && snap.snapshotId) byId.set(snap.snapshotId, snap);
    }
    out[key] = Array.from(byId.values())
      .sort((aItem, bItem) => String(bItem.capturedAt || '').localeCompare(String(aItem.capturedAt || '')))
      .slice(0, MAX_HISTORY_PER_KEY);
  }
  return out;
}

export function recordShopHistoryLocal(
  shop: WebShopResearchSnapshot,
  currentMap: Record<string, ShopHistorySnapshot[]>,
  options: { forceSnapshot?: boolean; capturedAt?: string } = {}
): Record<string, ShopHistorySnapshot[]> {
  const key = shop.id;
  const capturedMs = options.capturedAt ? Date.parse(options.capturedAt) : Date.now();
  const capturedAt = new Date(Number.isFinite(capturedMs) ? capturedMs : Date.now()).toISOString();
  const products = Array.isArray(shop.topProducts) ? shop.topProducts : [];
  const avgPrice = products.length > 0
    ? Math.round(products.reduce((s, p) => s + (Number(p.price) || 0), 0) / products.length)
    : 0;

  const snapshot: ShopHistorySnapshot = {
    snapshotId: `sh_${key.replace(/[^a-z0-9]+/gi, '_')}_${Date.parse(capturedAt)}_${Math.random().toString(36).slice(2, 6)}`,
    shopKey: key,
    marketplace: shop.marketplace,
    shopSlug: shop.shopSlug,
    shopName: shop.shopName,
    capturedAt,
    totalActiveProducts: shop.totalActiveProducts || products.length,
    estMonthlySold: shop.estMonthlySold || 0,
    estMonthlyRevenueIdr: shop.estMonthlyRevenueIdr || 0,
    avgPrice,
    topItems: products.slice(0, MAX_TOP_ITEMS_PER_SNAPSHOT).map((p, idx) => ({
      itemKey: p.url,
      rank: idx + 1,
      title: p.title,
      price: p.price,
      sold: Number(p.soldCount) || 0,
      rating: p.rating ?? null,
      productUrl: p.url
    }))
  };

  const existing = [...(currentMap[key] || [])].sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
  const force = Boolean(options.forceSnapshot || options.capturedAt);
  if (!force && existing.length > 0 && Math.abs(Date.parse(capturedAt) - Date.parse(existing[0].capturedAt)) < HISTORY_DEDUP_MS) {
    existing[0] = { ...snapshot, snapshotId: existing[0].snapshotId };
    const next = { ...currentMap, [key]: existing.slice(0, MAX_HISTORY_PER_KEY) };
    saveShopHistoryLocal(next);
    return next;
  }

  const next = {
    ...currentMap,
    [key]: [snapshot, ...existing].slice(0, MAX_HISTORY_PER_KEY)
  };
  saveShopHistoryLocal(next);
  return next;
}

export function isSampleKeywordSession(s?: { id?: string; source?: string } | null): boolean {
  return Boolean(!s || !s.id || s.source === 'sample');
}

export function isSampleSellerProject(p?: { id?: string; source?: string } | null): boolean {
  return Boolean(!p || !p.id || p.source === 'sample');
}

export function isSampleShopSnapshot(sh?: { id?: string; source?: string } | null): boolean {
  return Boolean(!sh || !sh.id || sh.source === 'sample');
}

export function isSampleHistorySnapshot(snap?: { snapshotId?: string } | null): boolean {
  if (!snap || !snap.snapshotId) return true;
  return /^(kw|sh)_sample_/i.test(String(snap.snapshotId));
}

export const WORKSPACE_OWNER_STORAGE_KEY = 'si_workspace_owner_user_id_v1';

const ALL_WORKSPACE_LOCAL_KEYS = [
  SESSIONS_KEY,
  PDP_AUDIT_KEY,
  COMPETITOR_TARGET_KEY,
  SELLER_PROJECTS_KEY,
  SHOP_RESEARCH_KEY,
  KEYWORD_HISTORY_KEY,
  SHOP_HISTORY_KEY,
  'si_review_intelligence_v1',
  'si_guest_sandbox_sub_v1',
  'si_guest_sandbox_tx_v1'
];

export function getWorkspaceOwnerUserId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.localStorage.getItem(WORKSPACE_OWNER_STORAGE_KEY);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

export function setWorkspaceOwnerUserId(userId: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (userId && userId.trim()) {
      window.localStorage.setItem(WORKSPACE_OWNER_STORAGE_KEY, userId.trim());
    } else {
      window.localStorage.removeItem(WORKSPACE_OWNER_STORAGE_KEY);
    }
  } catch {
    // Abaikan kuota storage penuh
  }
}

/**
 * Menghapus seluruh cache workspace lokal di localStorage saat logout atau berganti akun Google
 * agar data milik akun sebelumnya tidak pernah terbaca atau terunggah ke akun lain.
 */
export function clearAllWorkspaceLocalStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    for (const key of ALL_WORKSPACE_LOCAL_KEYS) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Abaikan error storage
  }
}
