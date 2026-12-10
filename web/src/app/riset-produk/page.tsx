'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Bot,
  Calculator,
  Check,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  FolderPlus,
  Globe,
  Microscope,
  Search,
  Sparkles,
  Trash2
} from 'lucide-react';
import {
  analyzeVariantDemandAndComplaints,
  computeProductCrossMarketSpread,
  evaluateSellerProductVerdict,
  formatRp,
  formatShortRp,
  type SellerVerdictResult
} from '@/lib/market-analytics';
import type { WebSellerProjectProduct } from '@/lib/extension-bridge';
import { saveCompetitorLabTarget } from '@/lib/session-store';
import { MarketplaceBadge } from '@/components/MarketplaceBadge';
import { ProductThumbnail } from '@/components/ProductThumbnail';
import { MarketplaceSearchProgress } from '@/components/MarketplaceSearchProgress';
import { FourMarketResultsGrid, type FourMarketSummaryRow } from '@/components/FourMarketResultsGrid';
import { SegmentedCapsuleMeter } from '@/components/BentoCharts';
import { TitleGeneratorModal } from '@/components/TitleGeneratorModal';
import { buildProjectCopilotContext } from '@/lib/copilot-context-builder';
import { LedgerPagination, paginateItems } from '@/components/LedgerPagination';
import { useWorkspace } from '@/components/WorkspaceContext';

interface GeneratedListingResult {
  productTitle: string;
  provider: string;
  suggestedSeoTitle: string;
  sellingPoints: string[];
  packagingAndSpecAdvice: string[];
  anomalyNote: string;
}

export default function RisetProdukPage() {
  const router = useRouter();
  const {
    projects,
    activeProjectId,
    activeProject,
    setActiveProjectId,
    createProject,
    removeProductFromProject,
    updateProductInProject,
    deleteProject,
    openRoasModal,
    openCopilotWithPrompt,
    setActivePageContext
  } = useWorkspace();

  const [newProjectName, setNewProjectName] = useState('');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [keywordFilter, setKeywordFilter] = useState('all');
  const [verdictFilter, setVerdictFilter] = useState<'all' | 'GO' | 'CAUTION' | 'SKIP'>('all');
  const [expandedCardId, setExpandedCardId] = useState<string | null>(null);
  const [productPage, setProductPage] = useState(1);
  const [productPageSize, setProductPageSize] = useState(10);

  const [generatingForUrl, setGeneratingForUrl] = useState<string | null>(null);
  const [generatedListing, setGeneratedListing] = useState<GeneratedListingResult | null>(null);
  const [listingError, setListingError] = useState<string | null>(null);
  const [copiedListing, setCopiedListing] = useState(false);

  const [arbData, setArbData] = useState<{
    productTitle: string;
    referencePrice: number | null;
    summaryNote: string;
    recommendedAction: string;
    marketplaceSummary: FourMarketSummaryRow[];
    matches: Array<{ title: string; url: string; marketplace: string; price: number | null }>;
  } | null>(null);
  const [loadingArbUrl, setLoadingArbUrl] = useState<string | null>(null);
  const [loadingArbTitle, setLoadingArbTitle] = useState<string>('');
  const [titleModalOpen, setTitleModalOpen] = useState(false);
  const [titleSeedProduct, setTitleSeedProduct] = useState<WebSellerProjectProduct | null>(null);

  const availableKeywords = useMemo(() => {
    const set = new Set<string>();
    for (const p of activeProject?.products || []) {
      if (p.sourceKeyword) set.add(p.sourceKeyword);
    }
    return Array.from(set);
  }, [activeProject]);

  const verdictsById = useMemo(() => {
    const products = activeProject?.products || [];
    const prices = products.map((p) => Number(p.price) || 0).filter((p) => p > 0);
    const marketMinPrice = prices.length > 0 ? Math.min(...prices) : null;
    const officialCount = products.filter((p) => p.isOfficial).length;
    const marketOfficialSharePct = products.length > 0 ? (officialCount / products.length) * 100 : 0;

    const map = new Map<string, SellerVerdictResult>();
    for (const item of products) {
      map.set(item.id, evaluateSellerProductVerdict(item, { marketOfficialSharePct, marketMinPrice }));
    }
    return map;
  }, [activeProject]);

  const verdictCounts = useMemo(() => {
    let go = 0;
    let caution = 0;
    let skip = 0;
    for (const v of Array.from(verdictsById.values())) {
      if (v.verdict === 'GO') go += 1;
      else if (v.verdict === 'CAUTION') caution += 1;
      else skip += 1;
    }
    return { go, caution, skip, total: verdictsById.size };
  }, [verdictsById]);

  const filteredProducts = useMemo(() => {
    const list = activeProject?.products || [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((item) => {
      if (keywordFilter !== 'all' && item.sourceKeyword !== keywordFilter) return false;
      const itemVerdict = verdictsById.get(item.id)?.verdict;
      if (verdictFilter !== 'all' && itemVerdict !== verdictFilter) return false;
      if (
        q &&
        !item.title.toLowerCase().includes(q) &&
        !(item.shopName || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [activeProject, searchQuery, keywordFilter, verdictFilter, verdictsById]);

  const totalMonthlyRevenue = useMemo(
    () => filteredProducts.reduce((acc, p) => acc + (p.monthlyRevenueEst || 0), 0),
    [filteredProducts]
  );

  useEffect(() => {
    setProductPage(1);
  }, [activeProjectId, searchQuery, keywordFilter, verdictFilter]);

  const { pageItems: pagedProducts, safePage: safeProductPage } = useMemo(
    () => paginateItems(filteredProducts, productPage, productPageSize),
    [filteredProducts, productPage, productPageSize]
  );

  const avgPrice = useMemo(() => {
    if (filteredProducts.length === 0) return 0;
    return Math.round(
      filteredProducts.reduce((acc, p) => acc + (p.price || 0), 0) / filteredProducts.length
    );
  }, [filteredProducts]);

  const totalComplaintCount = useMemo(
    () => filteredProducts.reduce((acc, p) => acc + (p.lowStarReviews?.length || 0), 0),
    [filteredProducts]
  );

  useEffect(() => {
    if (!activeProject) return;
    setActivePageContext(
      buildProjectCopilotContext({
        project: activeProject,
        products: filteredProducts,
        avgMonthlyRevenue:
          filteredProducts.length > 0 ? Math.round(totalMonthlyRevenue / filteredProducts.length) : 0,
        avgPrice
      })
    );
  }, [activeProject, filteredProducts, totalMonthlyRevenue, avgPrice, setActivePageContext]);

  function handleCreateProject(e: React.FormEvent) {
    e.preventDefault();
    if (!newProjectName.trim()) return;
    createProject(newProjectName.trim());
    setNewProjectName('');
    setShowCreateForm(false);
    setKeywordFilter('all');
  }

  function handleExportJson() {
    if (!activeProject) return;
    const payload = {
      exportedAt: new Date().toISOString(),
      project: {
        id: activeProject.id,
        name: activeProject.name,
        description: activeProject.description || ''
      },
      products: filteredProducts
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `riset-produk-${activeProject.id}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function handleGenerateListing(product: WebSellerProjectProduct) {
    setGeneratingForUrl(product.url);
    setListingError(null);
    try {
      const res = await fetch('/api/ai/review-auditor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productTitle: product.title,
          marketplace: product.marketplace,
          price: product.price,
          marketMedianPrice: avgPrice || product.price,
          reviews: (product.lowStarReviews || []).map((r) => ({
            text: r.text,
            starRating: r.starRating || 2,
            variant: r.variant || null
          })),
          positiveReviews: (product.positiveReviews || []).map((r) => ({
            text: r.text,
            starRating: r.starRating || 5,
            variant: r.variant || null
          }))
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Gagal membuat optimasi judul & USP.');
      }
      setGeneratedListing({
        productTitle: product.title,
        provider: data.provider || 'deterministic',
        suggestedSeoTitle: data.suggestedSeoTitle || product.title,
        sellingPoints: Array.isArray(data.sellingPoints) ? data.sellingPoints : [],
        packagingAndSpecAdvice: Array.isArray(data.packagingAndSpecAdvice)
          ? data.packagingAndSpecAdvice
          : [],
        anomalyNote: data.anomalyNote || ''
      });
    } catch (err) {
      setListingError((err as Error).message);
    } finally {
      setGeneratingForUrl(null);
    }
  }

  async function handleCheck4Market(product: WebSellerProjectProduct) {
    setLoadingArbUrl(product.url);
    setLoadingArbTitle(product.title);
    try {
      const res = await fetch('/api/ai/arbitrage-finder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: product.title,
          mode: 'seller',
          referencePrice: product.price,
          targetCogs: product.cogsEstimate || null,
          marketplace: product.marketplace
        })
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        const matches = Array.isArray(data.matches) ? data.matches.slice(0, 6) : [];
        const spread = computeProductCrossMarketSpread(product.price, matches);
        if (activeProject && spread.offersCount > 0) {
          updateProductInProject(activeProject.id, product.id, {
            crossMarketSpread: {
              checkedAt: new Date().toISOString(),
              minPrice: spread.minPrice,
              maxPrice: spread.maxPrice,
              medianPrice: spread.medianPrice,
              spreadPct: spread.spreadPct,
              offersCount: spread.offersCount,
              marketplaces: spread.marketplaces
            }
          });
        }
        setArbData({
          productTitle: product.title,
          referencePrice: product.price || null,
          summaryNote: data.summaryNote,
          recommendedAction: data.recommendedAction,
          marketplaceSummary: Array.isArray(data.marketplaceSummary) ? data.marketplaceSummary : [],
          matches
        });
      }
    } finally {
      setLoadingArbUrl(null);
      setLoadingArbTitle('');
    }
  }

  async function handleCopyGenerated() {
    if (!generatedListing) return;
    const text = [
      `Judul SEO: ${generatedListing.suggestedSeoTitle}`,
      '',
      '5 Poin USP Penjual:',
      ...generatedListing.sellingPoints.map((s, i) => `${i + 1}. ${s}`),
      '',
      'Saran Packaging & Spesifikasi:',
      ...generatedListing.packagingAndSpecAdvice.map((s) => `- ${s}`)
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedListing(true);
      setTimeout(() => setCopiedListing(false), 2200);
    } catch {
      // Abaikan error clipboard
    }
  }

  function handleSendToCompetitorLab(product: WebSellerProjectProduct) {
    saveCompetitorLabTarget({
      productTitle: product.title,
      marketplace: product.marketplace,
      price: product.price,
      marketMedianPrice: avgPrice || product.price,
      keyword: product.sourceKeyword || activeProject?.name || '',
      url: product.url,
      shopName: product.shopName || null,
      reviews: (product.lowStarReviews || []).map((r) => ({
        text: r.text,
        rating: r.starRating || 2,
        variant: r.variant || null
      }))
    });
    router.push('/seller/competitor-lab');
  }

  return (
    <div className="space-y-5">
      {/* Unified Compact Header, Folder Selector & Inline Metrics */}
      <section className="ledger-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-0.5">
            <h1 className="text-[26px] sm:text-[30px] font-medium text-[#161615] tracking-[-0.03em]">
              Riset Produk &amp; Validasi SKU
            </h1>
            <p className="text-xs text-[#52524C]">
              Kelompokkan kandidat pesaing per folder ide bisnis, atur HPP modal, dan bandingkan harga lintas 4 marketplace.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setTitleSeedProduct(null);
                setTitleModalOpen(true);
              }}
              disabled={!activeProject}
              className="btn-secondary text-xs min-h-[40px] px-4"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#D44318]" aria-hidden="true" />
              <span>Pengaturan Generate Judul</span>
            </button>
            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className="btn-secondary text-xs min-h-[40px] px-4"
            >
              <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Project Baru</span>
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              disabled={!activeProject}
              className="btn-secondary text-xs min-h-[40px] px-4"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Export JSON</span>
            </button>
            <button
              type="button"
              onClick={() =>
                openCopilotWithPrompt(
                  `Analisis folder project "${activeProject?.name || ''}" (${filteredProducts.length} produk, harga rata-rata ${formatRp(avgPrice)}). Produk mana yang paling layak dibuat versinya beserta keunggulan pembeda?`
                )
              }
              className="btn-primary text-xs min-h-[40px] px-4"
            >
              <Bot className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Tanya AI</span>
            </button>
          </div>
        </div>

        {showCreateForm && (
          <form
            onSubmit={handleCreateProject}
            className="ledger-subcard p-3.5 flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
          >
            <input
              type="text"
              value={newProjectName}
              onChange={(e) => setNewProjectName(e.target.value)}
              placeholder="Nama folder project baru, mis. Tas Laptop Kanvas"
              aria-label="Nama folder project baru"
              className="field-input flex-1"
            />
            <button type="submit" className="btn-primary text-xs min-h-[42px]">
              Simpan Folder
            </button>
          </form>
        )}

        {/* Folder Switcher Pills */}
        {projects.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap pt-3 border-t border-[#E7E6E1]">
            {projects.map((proj) => {
              const active = proj.id === activeProjectId;
              return (
                <button
                  key={proj.id}
                  type="button"
                  onClick={() => {
                    setActiveProjectId(proj.id);
                    setKeywordFilter('all');
                    setGeneratedListing(null);
                    setArbData(null);
                  }}
                  className={`min-h-[36px] px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                    active
                      ? 'bg-[#161615] text-white border-[#161615]'
                      : 'bg-[#F7F7F5] text-[#52524C] border-[#E7E6E1] hover:text-[#161615]'
                  }`}
                >
                  {proj.name} ({proj.products.length})
                </button>
              );
            })}
            {projects.length > 1 && activeProject && (
              <button
                type="button"
                onClick={() => deleteProject(activeProject.id)}
                className="ml-auto text-xs font-medium text-[#B91C1C] hover:underline inline-flex items-center gap-1 min-h-[36px]"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Hapus Folder</span>
              </button>
            )}
          </div>
        )}

        {/* Inline 3-Stat Strip inside Header Card */}
        {activeProject && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            <div className="ledger-subcard px-4 py-3 flex items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-medium text-[#52524C]">Potensi Omzet / Bln</div>
                <div className="text-xl font-normal text-[#161615] tabular-nums">
                  ~{formatShortRp(totalMonthlyRevenue)}
                </div>
              </div>
              <span className="text-[11px] text-[#787871] tabular-nums">
                {filteredProducts.length} SKU
              </span>
            </div>

            <div className="ledger-subcard px-4 py-3 flex items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-medium text-[#52524C]">Harga Jual Rata-rata</div>
                <div className="text-xl font-normal text-[#161615] tabular-nums">
                  {formatRp(avgPrice)}
                </div>
              </div>
              <span className="text-[11px] text-[#787871]">Acuan folder</span>
            </div>

            <div className="ledger-subcard px-4 py-3 flex items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-medium text-[#52524C]">Catatan Keluhan Nyata</div>
                <div className="text-xl font-normal text-[#E8531D] tabular-nums">
                  {totalComplaintCount} Ulasan
                </div>
              </div>
              <span className="text-[11px] text-[#787871]">Bintang 1-2</span>
            </div>
          </div>
        )}
      </section>

      {!activeProject ? (
        <section className="ledger-card p-8 text-center space-y-3">
          <FolderPlus className="w-8 h-8 mx-auto text-[#E8531D]" aria-hidden="true" />
          <h2 className="text-base font-semibold text-[#161615]">Belum ada folder Riset Produk di akun Anda</h2>
          <p className="text-xs text-[#52524C] max-w-lg mx-auto leading-relaxed">
            Buat folder project pertama Anda di sini atau klik tombol <strong className="text-[#161615]">+ Riset Produk</strong> langsung pada kartu Shopee, Tokopedia, Lazada, dan Blibli.
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowCreateForm(true)}
              className="btn-primary text-xs min-h-[40px]"
            >
              <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>+ Buat Project Pertama</span>
            </button>
          </div>
        </section>
      ) : (
        <>
          {listingError && (
            <div role="alert" className="ledger-card p-4 border-red-200 bg-[#FDECEC] text-xs text-[#B91C1C]">
              {listingError}
            </div>
          )}

          {generatedListing && (
            <section className="ledger-card p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#E8531D]" aria-hidden="true" />
                    <h2 className="text-base font-semibold text-[#161615]">
                      Draf Judul SEO, 5 USP &amp; Saran Kemasan
                    </h2>
                    <span className="px-2 py-0.5 rounded-[8px] bg-[#F7F7F5] border border-[#E7E6E1] text-[10px] font-semibold uppercase text-[#52524C]">
                      {generatedListing.provider}
                    </span>
                  </div>
                  <p className="text-xs text-[#52524C] mt-0.5">Referensi: {generatedListing.productTitle}</p>
                </div>
                <button
                  type="button"
                  onClick={handleCopyGenerated}
                  className="btn-secondary text-xs min-h-[38px]"
                >
                  {copiedListing ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
                  <span>{copiedListing ? 'Tersalin' : 'Salin Draf'}</span>
                </button>
              </div>

              <div className="ledger-subcard p-3.5 text-sm font-semibold text-[#161615]">
                Judul Disarankan: {generatedListing.suggestedSeoTitle}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="ledger-subcard p-4 space-y-2">
                  <strong className="block text-[#161615]">5 Selling Points (USP) Penutup Keluhan:</strong>
                  <ul className="list-decimal pl-4 space-y-1 text-[#52524C]">
                    {generatedListing.sellingPoints.map((sp, i) => (
                      <li key={i}>{sp}</li>
                    ))}
                  </ul>
                </div>
                <div className="ledger-subcard p-4 space-y-2">
                  <strong className="block text-[#161615]">Saran Packaging &amp; Spesifikasi Fisik:</strong>
                  <ul className="list-disc pl-4 space-y-1 text-[#52524C]">
                    {generatedListing.packagingAndSpecAdvice.map((adv, i) => (
                      <li key={i}>{adv}</li>
                    ))}
                  </ul>
                  <p className="pt-2 text-[11px] text-[#52524C] border-t border-[#E7E6E1]">
                    {generatedListing.anomalyNote}
                  </p>
                </div>
              </div>
            </section>
          )}

          <MarketplaceSearchProgress active={Boolean(loadingArbUrl)} query={loadingArbTitle} />

          {arbData && (
            <section className="ledger-card p-5 space-y-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-[#161615]">
                  Perbandingan 4 Marketplace: {arbData.productTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => setArbData(null)}
                  className="text-[#52524C] hover:text-[#161615] font-semibold"
                >
                  Tutup
                </button>
              </div>
              <p className="text-[#161615]">{arbData.summaryNote}</p>
              <p className="text-[#52524C]">{arbData.recommendedAction}</p>
              <FourMarketResultsGrid
                summary={arbData.marketplaceSummary}
                referencePrice={arbData.referencePrice}
                searchQuery={arbData.productTitle}
              />
            </section>
          )}

          {/* Filter Bar + Compact 2-Column Sculpted Product Cards */}
          <section className="ledger-card p-5 sm:p-6 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                {(
                  [
                    { id: 'all', label: `Semua (${verdictCounts.total})`, activeCls: 'bg-[#161615] text-white border-[#161615]' },
                    { id: 'GO', label: `Layak Jual · GO (${verdictCounts.go})`, activeCls: 'bg-[#166534] text-white border-[#166534]' },
                    { id: 'CAUTION', label: `Perlu Cek · CAUTION (${verdictCounts.caution})`, activeCls: 'bg-[#92400E] text-white border-[#92400E]' },
                    { id: 'SKIP', label: `Risiko · SKIP (${verdictCounts.skip})`, activeCls: 'bg-[#B91C1C] text-white border-[#B91C1C]' }
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setVerdictFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-full font-semibold border transition-colors ${
                      verdictFilter === tab.id
                        ? tab.activeCls
                        : 'bg-[#F7F7F5] text-[#52524C] border-[#E7E6E1] hover:text-[#161615]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#52524C] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari produk atau toko..."
                    aria-label="Cari produk dalam project"
                    className="field-input min-h-[38px] pl-9 pr-3 py-1.5 text-xs w-48"
                  />
                </div>

                <select
                  aria-label="Filter berdasarkan keyword asal"
                  value={keywordFilter}
                  onChange={(e) => setKeywordFilter(e.target.value)}
                  className="field-input min-h-[38px] py-1.5 text-xs w-auto"
                >
                  <option value="all">Semua Keyword Asal</option>
                  {availableKeywords.map((kw) => (
                    <option key={kw} value={kw}>
                      {kw}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {filteredProducts.length === 0 ? (
              <div className="ledger-subcard p-6 text-center text-xs text-[#52524C]">
                Belum ada produk yang sesuai filter di folder ini. Gunakan tombol + Riset Produk dari Riset Pasar atau Riset Toko untuk mengisi folder ini.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                  {pagedProducts.map((item) => {
                    const evalRes = verdictsById.get(item.id) || evaluateSellerProductVerdict(item);
                    const verdictBadgeCls =
                      evalRes.verdict === 'GO'
                        ? 'bg-[#EBF7EE] text-[#166534] border-emerald-200'
                        : evalRes.verdict === 'CAUTION'
                          ? 'bg-[#FEF3C7] text-[#92400E] border-amber-200'
                          : 'bg-[#FDECEC] text-[#B91C1C] border-red-200';
                    const meterTone =
                      evalRes.verdict === 'GO'
                        ? 'emerald'
                        : evalRes.verdict === 'CAUTION'
                          ? 'amber'
                          : 'danger';
                    const isExpanded = expandedCardId === item.id;
                    const variantSignals = isExpanded
                      ? analyzeVariantDemandAndComplaints(
                          item.positiveReviews || [],
                          item.lowStarReviews || []
                        )
                      : null;

                    return (
                      <article
                        key={item.id}
                        className="rounded-[20px] bg-white border border-[#E7E6E1] p-4 flex flex-col justify-between gap-3.5"
                      >
                        {/* Top Header Row */}
                        <div className="flex items-start gap-3 min-w-0">
                          <ProductThumbnail
                            storedImageUrl={item.storedImageUrl}
                            imageUrl={item.imageUrl}
                            title={item.title}
                            marketplace={item.marketplace}
                            size="md"
                          />
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <MarketplaceBadge marketplace={item.marketplace} />
                                <span className={`px-2 py-0.5 rounded-[8px] border text-[11px] font-semibold tabular-nums ${verdictBadgeCls}`}>
                                  {evalRes.verdict} · {evalRes.score}
                                </span>
                              </div>
                              <span className="text-[11px] font-semibold text-[#52524C] tabular-nums">
                                Margin {evalRes.unitEconomics.netMarginPct}%
                              </span>
                            </div>

                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-semibold text-sm text-[#161615] hover:underline line-clamp-2 inline-flex items-start gap-1"
                            >
                              <span>{item.title}</span>
                              <ExternalLink className="w-3 h-3 shrink-0 mt-1" aria-hidden="true" />
                            </a>

                            <div className="text-[11px] text-[#52524C] truncate">
                              {item.shopName || 'Toko Marketplace'}
                              {item.sourceKeyword ? ` · Keyword: ${item.sourceKeyword}` : ''}
                            </div>
                          </div>
                        </div>

                        {/* Middle Metrics & Segmented Meter */}
                        <div className="ledger-subcard px-3.5 py-2.5 space-y-2">
                          <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
                            <div>
                              <span className="block text-[10px] text-[#787871]">Harga Jual</span>
                              <strong className="text-[#161615]">{formatRp(item.price)}</strong>
                            </div>
                            <div>
                              <span className="block text-[10px] text-[#787871]">Terjual / Bln</span>
                              <strong className="text-[#161615]">{item.monthlySoldEst || 0} pcs</strong>
                            </div>
                            <div>
                              <span className="block text-[10px] text-[#787871]">Omzet / Bln</span>
                              <strong className="text-[#E8531D]">~{formatShortRp(item.monthlyRevenueEst || 0)}</strong>
                            </div>
                          </div>

                          <SegmentedCapsuleMeter
                            percent={evalRes.score}
                            segments={14}
                            tone={meterTone}
                            rightLabel={`${evalRes.score}/100`}
                          />
                        </div>

                        {/* Clean 3-Button Action Footer */}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              disabled={loadingArbUrl === item.url}
                              onClick={() => handleCheck4Market(item)}
                              className="btn-secondary text-[11px] px-3 py-1.5 min-h-[36px]"
                            >
                              <Globe className="w-3 h-3" aria-hidden="true" />
                              <span>{loadingArbUrl === item.url ? 'Menyisir...' : 'Cek 4 MP'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                openRoasModal({
                                  productTitle: item.title,
                                  marketplace: (item.marketplace as 'shopee' | 'tokopedia' | 'lazada' | 'blibli') || 'shopee',
                                  sellingPrice: item.price,
                                  defaultCogs: item.cogsEstimate ?? null,
                                  marketMedianPrice: avgPrice || item.price,
                                  projectId: activeProject?.id,
                                  productUrl: item.id
                                })
                              }
                              className="btn-secondary text-[11px] px-3 py-1.5 min-h-[36px]"
                            >
                              <Calculator className="w-3 h-3" aria-hidden="true" />
                              <span>HPP / ROAS</span>
                            </button>
                          </div>

                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            onClick={() => setExpandedCardId((prev) => (prev === item.id ? null : item.id))}
                            className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[36px] rounded-full bg-[#161615] text-white text-[11px] font-semibold hover:bg-[#2F2F2C]"
                          >
                            <span>{isExpanded ? 'Tutup Detail' : 'Detail & HPP'}</span>
                            <ChevronDown
                              className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                              aria-hidden="true"
                            />
                          </button>
                        </div>

                        {/* Collapsible Technical Detail & Editing Drawer */}
                        {isExpanded && (
                          <div className="ledger-subcard p-3.5 space-y-3 text-xs border-[#161615]/20">
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 items-end tabular-nums">
                              <div>
                                <label htmlFor={`hpp-${item.id}`} className="block text-[10px] text-[#52524C] mb-1">
                                  HPP Modal (Rp)
                                </label>
                                <input
                                  id={`hpp-${item.id}`}
                                  type="number"
                                  min={0}
                                  step={500}
                                  defaultValue={item.cogsEstimate ?? evalRes.unitEconomics.hpp}
                                  onBlur={(e) => {
                                    const nextVal = Math.round(Number(e.target.value) || 0);
                                    if (activeProject && nextVal > 0 && nextVal !== item.cogsEstimate) {
                                      updateProductInProject(activeProject.id, item.id, { cogsEstimate: nextVal });
                                    }
                                  }}
                                  className="w-full bg-white border border-[#E7E6E1] rounded-[10px] px-2.5 py-1.5 text-xs font-semibold text-[#161615]"
                                />
                              </div>
                              <div>
                                <span className="block text-[10px] text-[#52524C]">Laba / Pcs</span>
                                <strong className={evalRes.unitEconomics.netProfitIdr >= 0 ? 'text-[#161615]' : 'text-[#B91C1C]'}>
                                  {formatRp(evalRes.unitEconomics.netProfitIdr)}
                                </strong>
                              </div>
                              <div>
                                <span className="block text-[10px] text-[#52524C]">Break-Even ROAS</span>
                                <strong className="text-[#161615]">{evalRes.unitEconomics.breakEvenRoas}x</strong>
                              </div>
                              <div>
                                <span className="block text-[10px] text-[#52524C]">Est. Laba / Bln</span>
                                <strong className="text-[#E8531D]">~{formatShortRp(evalRes.unitEconomics.estMonthlyProfitIdr)}</strong>
                              </div>
                            </div>

                            {item.crossMarketSpread && (
                              <div className="bg-white border border-[#E7E6E1] rounded-[10px] px-3 py-2 flex flex-wrap items-center gap-2 text-[11px] tabular-nums text-[#52524C]">
                                <strong className="text-[#161615]">Spread 4 MP ({item.crossMarketSpread.spreadPct}%):</strong>
                                <span>
                                  {formatRp(item.crossMarketSpread.minPrice)} - {formatRp(item.crossMarketSpread.maxPrice)}
                                </span>
                                <span>Median: {formatRp(item.crossMarketSpread.medianPrice)}</span>
                              </div>
                            )}

                            {variantSignals && variantSignals.variants.length > 0 && (
                              <div className="bg-white border border-[#E7E6E1] rounded-[10px] p-2.5 space-y-1.5">
                                <div className="text-[11px] font-semibold text-[#161615]">
                                  Sinyal Varian ({variantSignals.totalPositive} positif / {variantSignals.totalComplaints} keluhan)
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  {variantSignals.variants.slice(0, 4).map((v) => (
                                    <span
                                      key={v.variant}
                                      className="px-2 py-0.5 rounded-[8px] bg-[#F7F7F5] border border-[#E7E6E1] text-[10px] text-[#161615]"
                                    >
                                      {v.variant}: {v.sentimentRatioPct}% Positif
                                    </span>
                                  ))}
                                </div>
                              </div>
                            )}

                            <input
                              type="text"
                              defaultValue={item.notes || ''}
                              onBlur={(e) => {
                                if (activeProject && e.target.value !== (item.notes || '')) {
                                  updateProductInProject(activeProject.id, item.id, { notes: e.target.value });
                                }
                              }}
                              placeholder="Catatan pemasok atau diferensiasi produk..."
                              aria-label={`Catatan untuk ${item.title}`}
                              className="w-full bg-white border border-[#E7E6E1] rounded-[10px] px-3 py-1.5 text-xs text-[#161615]"
                            />

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={generatingForUrl === item.url}
                                  onClick={() => handleGenerateListing(item)}
                                  className="btn-secondary text-[11px] px-3 py-1.5 min-h-[34px]"
                                >
                                  <Sparkles className="w-3 h-3" aria-hidden="true" />
                                  <span>{generatingForUrl === item.url ? 'Memproses...' : 'Generate Judul & USP'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSendToCompetitorLab(item)}
                                  className="btn-secondary text-[11px] px-3 py-1.5 min-h-[34px]"
                                >
                                  <Microscope className="w-3 h-3" aria-hidden="true" />
                                  <span>Bedah Lab</span>
                                </button>
                              </div>

                              <button
                                type="button"
                                onClick={() => activeProject && removeProductFromProject(activeProject.id, item.id)}
                                aria-label={`Hapus ${item.title} dari project`}
                                className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[34px] rounded-full border border-red-200 bg-[#FDECEC] text-[11px] font-medium text-[#B91C1C]"
                              >
                                <Trash2 className="w-3 h-3" aria-hidden="true" />
                                <span>Hapus</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>

                <LedgerPagination
                  totalItems={filteredProducts.length}
                  currentPage={safeProductPage}
                  pageSize={productPageSize}
                  onPageChange={setProductPage}
                  onPageSizeChange={(sz) => {
                    setProductPageSize(sz);
                    setProductPage(1);
                  }}
                  itemLabel="produk"
                />
              </>
            )}
          </section>
        </>
      )}

      <TitleGeneratorModal
        open={titleModalOpen}
        onClose={() => setTitleModalOpen(false)}
        contextLabel={titleSeedProduct?.title || activeProject?.name || 'Riset Produk'}
        marketplace={titleSeedProduct?.marketplace || 'shopee'}
        initialTitle={titleSeedProduct?.title}
        seedTitles={filteredProducts.map((p) => p.title)}
        competitorPrices={filteredProducts.map((p) => p.price)}
      />
    </div>
  );
}
