'use client';

import { useEffect, useMemo, useState } from 'react';
import { Globe, Plus, Search, Sparkles } from 'lucide-react';
import {
  buildAgeRevenueBuckets,
  buildPriceRevenueBuckets,
  computeDashboardKpis,
  formatRp
} from '@/lib/market-analytics';
import { MarketplaceBadge } from '@/components/MarketplaceBadge';
import { ProductThumbnail } from '@/components/ProductThumbnail';
import { MarketplaceSearchProgress } from '@/components/MarketplaceSearchProgress';
import { FourMarketResultsGrid, type FourMarketSummaryRow } from '@/components/FourMarketResultsGrid';
import { LedgerPagination, paginateItems } from '@/components/LedgerPagination';
import { useWorkspace } from '@/components/WorkspaceContext';

export default function InsightAiPage() {
  const { activeSession, projects, setActivePageContext, openProjectPickerModal } = useWorkspace();

  const [arbQuery, setArbQuery] = useState('');
  const [arbMode, setArbMode] = useState<'seller' | 'buyer'>('seller');
  const [arbRefPrice, setArbRefPrice] = useState('');
  const [arbLoading, setArbLoading] = useState(false);
  const [arbRes, setArbRes] = useState<{
    provider: string;
    exaStatus: string;
    summaryNote: string;
    recommendedAction: string;
    marketplaceSummary: FourMarketSummaryRow[];
    matches: Array<{ title: string; url: string; marketplace: string; price: number | null; imageUrl?: string | null }>;
  } | null>(null);
  const [arbPage, setArbPage] = useState(1);
  const [arbPageSize, setArbPageSize] = useState(10);

  const [seoTitleInput, setSeoTitleInput] = useState('');
  const [seoPriceInput, setSeoPriceInput] = useState('');
  const [seoReviewsInput, setSeoReviewsInput] = useState('');
  const [seoLoading, setSeoLoading] = useState(false);
  const [seoRes, setSeoRes] = useState<{
    provider: string;
    suggestedSeoTitle: string;
    sellingPoints: string[];
    packagingAndSpecAdvice: string[];
  } | null>(null);

  const [stratLoading, setStratLoading] = useState(false);
  const [stratRes, setStratRes] = useState<{
    provider: string;
    recommendedEntryPrice: number;
    sweetSpotReason: string;
    marketGap: string;
    differentiationStrategies: string[];
    riskNote: string;
  } | null>(null);

  const activeKpis = useMemo(
    () => computeDashboardKpis(activeSession?.items || [], activeSession?.excludedIds || []),
    [activeSession]
  );

  useEffect(() => {
    if (!arbQuery && activeSession?.keyword) {
      setArbQuery(activeSession.keyword);
      if (activeKpis.medianPrice > 0) {
        setArbRefPrice(String(activeKpis.medianPrice));
      }
    }
  }, [activeSession?.keyword, activeKpis.medianPrice, arbQuery]);

  useEffect(() => {
    const firstProd = projects[0]?.products?.[0];
    if (firstProd && !seoTitleInput) {
      setSeoTitleInput(firstProd.title);
      if (firstProd.price > 0) setSeoPriceInput(String(firstProd.price));
      if (!seoReviewsInput && Array.isArray(firstProd.lowStarReviews) && firstProd.lowStarReviews.length > 0) {
        setSeoReviewsInput(
          firstProd.lowStarReviews
            .map((r) => `${r.variant ? `Variasi: ${r.variant} | ` : ''}${r.text}`)
            .join('\n')
        );
      }
    }
  }, [projects, seoTitleInput, seoReviewsInput]);

  useEffect(() => {
    setActivePageContext({
      pageType: 'insight',
      keyword: activeSession?.keyword || '',
      projectCount: projects.length,
      kpis: activeKpis
    });
  }, [activeSession?.keyword, projects.length, activeKpis, setActivePageContext]);

  async function runArbitrage(e: React.FormEvent) {
    e.preventDefault();
    if (!arbQuery.trim() || arbLoading) return;
    setArbLoading(true);
    try {
      const res = await fetch('/api/ai/arbitrage-finder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: arbQuery.trim(),
          mode: arbMode,
          referencePrice: Number(arbRefPrice) || null
        })
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setArbRes(data);
        setArbPage(1);
      }
    } finally {
      setArbLoading(false);
    }
  }

  async function runSeoOptimizer(e: React.FormEvent) {
    e.preventDefault();
    if (!seoTitleInput.trim() || seoLoading) return;
    setSeoLoading(true);
    try {
      const reviews = seoReviewsInput
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l) => {
          const m = l.match(/^variasi\s*:\s*([^|]+)\|\s*(.+)$/i);
          return {
            variant: m ? m[1].trim() : null,
            text: m ? m[2].trim() : l,
            starRating: 2
          };
        });
      const res = await fetch('/api/ai/review-auditor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productTitle: seoTitleInput.trim(),
          price: Number(seoPriceInput) || 0,
          autoFetchReviews: reviews.length === 0,
          reviews
        })
      });
      const data = await res.json();
      if (res.ok && data.ok) setSeoRes(data);
    } finally {
      setSeoLoading(false);
    }
  }

  async function runMarketStrategy() {
    if (!activeSession || stratLoading) return;
    setStratLoading(true);
    try {
      const res = await fetch('/api/ai/market-strategist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keyword: activeSession.keyword,
          marketplace: activeSession.marketplace,
          kpis: activeKpis,
          ageBuckets: buildAgeRevenueBuckets(activeSession.items, activeSession.excludedIds),
          priceBuckets: buildPriceRevenueBuckets(activeSession.items, activeSession.excludedIds, 'standard'),
          topProducts: activeSession.items.slice(0, 10)
        })
      });
      const data = await res.json();
      if (res.ok && data.ok) setStratRes(data);
    } finally {
      setStratLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#D44318]">
          AI Synthesis Studio
        </p>
        <h1 className="text-2xl sm:text-[28px] font-bold text-[#1A1918] tracking-tight">
          Insight AI &amp; Generator Strategi Lintas Marketplace
        </h1>
        <p className="text-sm text-[#52524C]">
          Satu pusat alat bantu Gemini 2.5 Flash, Groq, dan Exa untuk arbitrase harga, strategi masuk keyword, dan optimasi listing penjual.
        </p>
      </section>

      {/* AI 1: Cross-Market Arbitrage & Cheapest Deal */}
      <section className="ledger-card p-6 space-y-4">
        <div>
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#D44318]" aria-hidden="true" />
            <h2 className="text-base font-bold text-[#1A1918]">
              1. Bandingkan Harga Lintas 4 Marketplace (AI)
            </h2>
          </div>
          <p className="text-xs text-[#52524C] mt-0.5">
            Temukan selisih harga jual atau harga beli termurah di Shopee, Tokopedia, Lazada, dan Blibli.
          </p>
        </div>

        <form onSubmit={runArbitrage} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5">
            <label htmlFor="arb-q" className="block text-xs font-semibold text-[#52524C] mb-1">
              Nama Produk atau Kata Kunci Umum
            </label>
            <input
              id="arb-q"
              type="text"
              value={arbQuery}
              onChange={(e) => setArbQuery(e.target.value)}
              placeholder="Contoh: botol minum stainless 1L"
              className="field-input"
            />
          </div>
          <div className="md:col-span-3">
            <label htmlFor="arb-ref" className="block text-xs font-semibold text-[#52524C] mb-1">
              Harga Acuan (IDR)
            </label>
            <input
              id="arb-ref"
              type="number"
              value={arbRefPrice}
              onChange={(e) => setArbRefPrice(e.target.value)}
              placeholder="Contoh: 85000"
              className="field-input tabular-nums"
            />
          </div>
          <div className="md:col-span-2">
            <label htmlFor="arb-mode" className="block text-xs font-semibold text-[#52524C] mb-1">
              Sudut Pandang
            </label>
            <select
              id="arb-mode"
              value={arbMode}
              onChange={(e) => setArbMode(e.target.value as 'seller' | 'buyer')}
              className="field-input"
            >
              <option value="seller">Penjual (Arbitrage)</option>
              <option value="buyer">Pembeli (Termurah)</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <button type="submit" disabled={arbLoading} className="btn-accent w-full text-xs min-h-[42px]">
              <Search className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{arbLoading ? 'Menyisir…' : 'Bandingkan'}</span>
            </button>
          </div>
        </form>

        <MarketplaceSearchProgress active={arbLoading} query={arbQuery} />

        {arbRes && (
          <div className="space-y-4 pt-3 border-t border-[#E6E6E0] text-xs">
            <div className="ledger-subcard p-4 space-y-1.5">
              <div className="flex items-center justify-between text-[#52524C]">
                <strong className="text-[#1A1918]">Analisis ({arbRes.provider})</strong>
                <span>{arbRes.exaStatus}</span>
              </div>
              <p className="text-[#1A1918]">{arbRes.summaryNote}</p>
              <p className="text-[#52524C]">{arbRes.recommendedAction}</p>
            </div>
            <FourMarketResultsGrid
              summary={arbRes.marketplaceSummary}
              referencePrice={Number(arbRefPrice) || null}
              searchQuery={arbQuery}
            />

            {arbRes.matches && arbRes.matches.length > 0 && (() => {
              const { pageItems: pagedMatches, safePage: safeArbPage } = paginateItems(
                arbRes.matches,
                arbPage,
                arbPageSize
              );
              return (
                <div className="space-y-3 pt-2">
                  <div className="overflow-x-auto border border-[#E6E6E0] rounded-[12px]">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#F9F9F7] border-b border-[#E6E6E0] text-[#52524C]">
                          <th className="p-3 font-semibold">Marketplace</th>
                          <th className="p-3 font-semibold">Produk Ditemukan</th>
                          <th className="p-3 font-semibold text-right">Harga</th>
                          <th className="p-3 font-semibold text-right">Tautan</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E6E6E0]">
                        {pagedMatches.map((m, idx) => (
                          <tr key={`${m.url}-${idx}`} className="bg-white hover:bg-[#F9F9F7]">
                            <td className="p-3"><MarketplaceBadge marketplace={m.marketplace} /></td>
                            <td className="p-3 font-medium text-[#1A1918]">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <ProductThumbnail
                                  imageUrl={m.imageUrl}
                                  title={m.title}
                                  marketplace={m.marketplace}
                                  size="sm"
                                />
                                <span className="line-clamp-2">{m.title}</span>
                              </div>
                            </td>
                            <td className="p-3 text-right font-semibold text-[#1A1918] tabular-nums whitespace-nowrap">
                              {m.price ? formatRp(m.price) : '-'}
                            </td>
                            <td className="p-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-2 justify-end">
                                <button
                                  type="button"
                                  onClick={() =>
                                    openProjectPickerModal({
                                      product: {
                                        url: m.url,
                                        title: m.title,
                                        price: m.price || 0,
                                        marketplace: m.marketplace.toLowerCase(),
                                        imageUrl: m.imageUrl ?? null,
                                        sourceKeyword: arbQuery
                                      }
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-[#E6E6E0] bg-white hover:border-[#1A1918] text-[11px] font-semibold text-[#1A1918]"
                                >
                                  <Plus className="w-3 h-3" aria-hidden="true" />
                                  <span>Riset Produk</span>
                                </button>
                                <a
                                  href={m.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="font-semibold text-[#D44318] hover:underline"
                                >
                                  Buka
                                </a>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <LedgerPagination
                    totalItems={arbRes.matches.length}
                    currentPage={safeArbPage}
                    pageSize={arbPageSize}
                    onPageChange={setArbPage}
                    onPageSizeChange={(sz) => {
                      setArbPageSize(sz);
                      setArbPage(1);
                    }}
                    itemLabel="penawaran"
                  />
                </div>
              );
            })()}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* AI 2: Listing SEO + 5 USP + Packaging Optimizer */}
        <section className="ledger-card p-6 space-y-4">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#D44318]" aria-hidden="true" />
              <h2 className="text-base font-bold text-[#1A1918]">
                2. Buat Judul Produk &amp; Keunggulan Jualan (AI)
              </h2>
            </div>
            <p className="text-xs text-[#52524C] mt-0.5">
              Ubah keluhan pembeli kompetitor menjadi ide judul yang dicari dan saran kemasan lebih aman.
            </p>
          </div>

          <form onSubmit={runSeoOptimizer} className="space-y-3 text-xs">
            <div>
              <label htmlFor="seo-title" className="block font-semibold text-[#52524C] mb-1">
                Nama Produk Referensi
              </label>
              <input
                id="seo-title"
                type="text"
                value={seoTitleInput}
                onChange={(e) => setSeoTitleInput(e.target.value)}
                placeholder="Ketik nama produk referensi"
                className="field-input"
              />
            </div>
            <div>
              <label htmlFor="seo-price" className="block font-semibold text-[#52524C] mb-1">
                Target Harga Jual (IDR)
              </label>
              <input
                id="seo-price"
                type="number"
                value={seoPriceInput}
                onChange={(e) => setSeoPriceInput(e.target.value)}
                placeholder="Contoh: 45000"
                className="field-input tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="seo-rev" className="block font-semibold text-[#52524C] mb-1">
                Daftar Keluhan Bintang 1-2 Nyata (kosongkan untuk cari otomatis via Exa)
              </label>
              <textarea
                id="seo-rev"
                rows={4}
                value={seoReviewsInput}
                onChange={(e) => setSeoReviewsInput(e.target.value)}
                placeholder="Tempel ulasan bintang 1-2 nyata atau biarkan kosong untuk pencarian bukti otomatis via Exa + AI..."
                className="field-input py-2"
              />
            </div>
            <button type="submit" disabled={seoLoading} className="btn-primary text-xs min-h-[40px]">
              {seoLoading ? 'Menyusun Optimasi…' : 'Generate Judul SEO & 5 USP'}
            </button>
          </form>

          {seoRes && (
            <div className="ledger-subcard p-4 space-y-2.5 text-xs">
              <div className="font-bold text-sm text-[#1A1918]">{seoRes.suggestedSeoTitle}</div>
              <div>
                <strong className="text-[#1A1918]">5 Poin USP:</strong>
                <ul className="list-decimal pl-4 mt-1 space-y-1 text-[#52524C]">
                  {seoRes.sellingPoints.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              </div>
              <div>
                <strong className="text-[#1A1918]">Saran Kemasan &amp; Spec:</strong>
                <ul className="list-disc pl-4 mt-1 space-y-1 text-[#52524C]">
                  {seoRes.packagingAndSpecAdvice.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </section>

        {/* AI 3: Quick Strategy on Active Keyword */}
        <section className="ledger-card p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#1A1918]">
                3. Strategi Masuk Pasar (Keyword Aktif)
              </h2>
              <p className="text-xs text-[#52524C] mt-0.5">
                Keyword: <strong className="text-[#1A1918]">{activeSession?.keyword || '-'}</strong>
              </p>
            </div>
            <button
              type="button"
              disabled={!activeSession || stratLoading}
              onClick={runMarketStrategy}
              className="btn-accent text-xs min-h-[40px]"
            >
              {stratLoading ? 'Menganalisis…' : 'Jalankan Strategi'}
            </button>
          </div>

          {!stratRes ? (
            <div className="ledger-subcard p-6 text-xs text-[#52524C]">
              Klik tombol di atas untuk menghasilkan estimasi harga masuk terbaik, celah pasar, dan 3 diferensiasi spesifik dari dataset keyword aktif.
            </div>
          ) : (
            <div className="ledger-subcard p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <strong className="text-sm text-[#1A1918]">
                  Harga Masuk Ideal: {formatRp(stratRes.recommendedEntryPrice)}
                </strong>
                <span className="uppercase text-[10px] font-semibold text-[#52524C]">
                  {stratRes.provider}
                </span>
              </div>
              <p className="text-[#1A1918]">{stratRes.sweetSpotReason}</p>
              <p className="text-[#52524C]">
                <strong className="text-[#1A1918]">Celah Pasar:</strong> {stratRes.marketGap}
              </p>
              <ul className="list-disc pl-4 space-y-1 text-[#52524C]">
                {stratRes.differentiationStrategies.map((s, idx) => (
                  <li key={idx}>{s}</li>
                ))}
              </ul>
              <p className="text-[#D44318] font-medium">Risiko: {stratRes.riskNote}</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
