'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Bot,
  Calculator,
  Check,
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
  const [activeVariantDrawerId, setActiveVariantDrawerId] = useState<string | null>(null);
  const [productPage, setProductPage] = useState(1);
  const [productPageSize, setProductPageSize] = useState(10);

  const [generatingForUrl, setGeneratingForUrl] = useState<string | null>(null);
  const [generatedListing, setGeneratedListing] = useState<GeneratedListingResult | null>(null);
  const [listingError, setListingError] = useState<string | null>(null);
  const [copiedListing, setCopiedListing] = useState(false);

  const [arbData, setArbData] = useState<{
    productTitle: string;
    summaryNote: string;
    recommendedAction: string;
    matches: Array<{ title: string; url: string; marketplace: string; price: number | null }>;
  } | null>(null);
  const [loadingArbUrl, setLoadingArbUrl] = useState<string | null>(null);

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

  useEffect(() => {
    setActivePageContext({
      pageType: 'project',
      projectName: activeProject?.name || '',
      productCount: filteredProducts.length,
      avgMonthlyRevenue:
        filteredProducts.length > 0 ? Math.round(totalMonthlyRevenue / filteredProducts.length) : 0,
      topProductTitle: filteredProducts[0]?.title || ''
    });
  }, [activeProject?.name, filteredProducts, totalMonthlyRevenue, setActivePageContext]);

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
          summaryNote: data.summaryNote,
          recommendedAction: data.recommendedAction,
          matches
        });
      }
    } finally {
      setLoadingArbUrl(null);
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
      ...generatedListing.packagingAndSpecAdvice.map((s, i) => `- ${s}`)
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedListing(true);
      setTimeout(() => setCopiedListing(false), 2200);
    } catch {
      // Abaikan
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
    <div className="space-y-6">
      {/* Header & Folder Project Controls */}
      <section className="ledger-card p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-[28px] font-bold text-[#1A1918] tracking-tight">
              Riset Produk &amp; Validasi Kompetitor
            </h1>
            <p className="text-sm text-[#52524C]">
              Kelompokkan shortlist kompetitor per ide bisnis, simpan estimasi HPP, dan hasilkan judul SEO serta 5 poin pembeda berbasis ulasan 1-2 bintang.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className="btn-secondary text-xs min-h-[40px]"
            >
              <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Project Baru</span>
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              disabled={!activeProject}
              className="btn-secondary text-xs min-h-[40px]"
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
              className="btn-accent text-xs min-h-[40px]"
            >
              <Bot className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Analisis dengan AI / Gemini</span>
            </button>
          </div>
        </div>

        {showCreateForm && (
          <form
            onSubmit={handleCreateProject}
            className="ledger-subcard p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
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

        {/* Project Tabs */}
        <div className="flex items-center gap-2 flex-wrap pt-2 border-t border-[#E6E6E0]">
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
                className={`min-h-[38px] px-4 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                  active
                    ? 'bg-[#1A1918] text-white border-[#1A1918]'
                    : 'bg-[#F9F9F7] text-[#52524C] border-[#E6E6E0] hover:text-[#1A1918]'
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
              className="ml-auto text-xs font-medium text-red-700 hover:underline inline-flex items-center gap-1 min-h-[36px]"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Hapus Project Ini</span>
            </button>
          )}
        </div>
      </section>

      {/* Project KPI Row (Single Focus Card) */}
      {!activeProject ? (
        <section className="ledger-card p-8 text-center space-y-3">
          <FolderPlus className="w-8 h-8 mx-auto text-[#D44318]" aria-hidden="true" />
          <h2 className="text-base font-bold text-[#1A1918]">Belum ada folder Riset Produk di akun Anda</h2>
          <p className="text-xs text-[#52524C] max-w-lg mx-auto leading-relaxed">
            Buat folder project pertama Anda di sini atau klik tombol <strong className="text-[#1A1918]">+ Riset Produk</strong> langsung pada kartu Shopee, Tokopedia, Lazada, dan Blibli.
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
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="ledger-highlight-card p-5 space-y-1.5">
          <span className="text-xs text-[#52524C] font-semibold">Potensi Omzet Bulanan</span>
          <div className="text-2xl sm:text-[30px] leading-none display-num text-[#1A1918]">
            ~{formatShortRp(totalMonthlyRevenue)}
          </div>
          <p className="text-xs text-[#52524C]">Perkiraan total penjualan {filteredProducts.length} produk terpilih per bulan</p>
        </div>

        <div className="ledger-card p-5 space-y-1.5">
          <span className="text-xs text-[#52524C] font-semibold">Harga Jual Rata-rata</span>
          <div className="text-2xl sm:text-[30px] leading-none display-num text-[#1A1918]">
            {formatRp(avgPrice)}
          </div>
          <p className="text-xs text-[#52524C]">Patokan harga pasaran produk di folder ini</p>
        </div>

        <div className="ledger-card p-5 space-y-1.5">
          <span className="text-xs text-[#52524C] font-semibold">Catatan Keluhan Pembeli</span>
          <div className="text-2xl sm:text-[30px] leading-none display-num text-[#1A1918]">
            {filteredProducts.reduce((acc, p) => acc + (p.lowStarReviews?.length || 0), 0)} Keluhan
          </div>
          <p className="text-xs text-[#52524C]">Kumpulan ulasan bintang 1-2 untuk perbaikan produk Anda</p>
        </div>
      </section>

      {/* AI Generated Listing & Packaging Result */}
      {listingError && (
        <div role="alert" className="ledger-card p-4 border-red-200 bg-red-50 text-xs text-red-800">
          {listingError}
        </div>
      )}

      {generatedListing && (
        <section className="ledger-card p-6 space-y-4 border-[#D44318]/40">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#D44318]" aria-hidden="true" />
                <h2 className="text-base font-bold text-[#1A1918]">
                  Draf Judul SEO, 5 USP &amp; Saran Kemasan
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-[#F9F9F7] border border-[#E6E6E0] text-[10px] font-semibold uppercase text-[#52524C]">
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
              <span>{copiedListing ? 'Tersalin' : 'Salin Semua Draf'}</span>
            </button>
          </div>

          <div className="ledger-subcard p-4 text-sm font-bold text-[#1A1918]">
            Judul Disarankan: {generatedListing.suggestedSeoTitle}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="ledger-subcard p-4 space-y-2">
              <strong className="block text-[#1A1918]">5 Selling Points (USP) Penutup Keluhan:</strong>
              <ul className="list-decimal pl-4 space-y-1 text-[#52524C]">
                {generatedListing.sellingPoints.map((sp, i) => (
                  <li key={i}>{sp}</li>
                ))}
              </ul>
            </div>
            <div className="ledger-subcard p-4 space-y-2">
              <strong className="block text-[#1A1918]">Saran Packaging &amp; Spesifikasi Fisik:</strong>
              <ul className="list-disc pl-4 space-y-1 text-[#52524C]">
                {generatedListing.packagingAndSpecAdvice.map((adv, i) => (
                  <li key={i}>{adv}</li>
                ))}
              </ul>
              <p className="pt-2 text-[11px] text-[#52524C] border-t border-[#E6E6E0]">
                {generatedListing.anomalyNote}
              </p>
            </div>
          </div>
        </section>
      )}

      {arbData && (
        <section className="ledger-card p-6 space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#1A1918]">
              Perbandingan 4 Marketplace: {arbData.productTitle}
            </h2>
            <button
              type="button"
              onClick={() => setArbData(null)}
              className="text-[#52524C] hover:text-[#1A1918] font-semibold"
            >
              Tutup
            </button>
          </div>
          <p className="text-[#1A1918]">{arbData.summaryNote}</p>
          <p className="text-[#52524C]">{arbData.recommendedAction}</p>
          {arbData.matches.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
              {arbData.matches.map((m, idx) => (
                <a
                  key={idx}
                  href={m.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ledger-subcard p-3 hover:border-[#1A1918] space-y-1 block"
                >
                  <div className="flex items-center justify-between">
                    <MarketplaceBadge marketplace={m.marketplace} />
                    {m.price && <span className="font-bold text-[#D44318] tabular-nums">{formatRp(m.price)}</span>}
                  </div>
                  <p className="font-medium text-[#1A1918] line-clamp-2">{m.title}</p>
                </a>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Product Shortlist Table */}
      <section className="ledger-card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[#1A1918]">
              Daftar Produk di &quot;{activeProject?.name || 'Project'}&quot; ({filteredProducts.length})
            </h2>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {(
                [
                  { id: 'all', label: `Semua (${verdictCounts.total})`, activeCls: 'bg-[#1A1918] text-white border-[#1A1918]' },
                  { id: 'GO', label: `Layak Jual · GO (${verdictCounts.go})`, activeCls: 'bg-emerald-700 text-white border-emerald-700' },
                  { id: 'CAUTION', label: `Perlu Cek · CAUTION (${verdictCounts.caution})`, activeCls: 'bg-amber-700 text-white border-amber-700' },
                  { id: 'SKIP', label: `Risiko Tinggi · SKIP (${verdictCounts.skip})`, activeCls: 'bg-red-700 text-white border-red-700' }
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setVerdictFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-full font-semibold border transition-colors ${
                    verdictFilter === tab.id
                      ? tab.activeCls
                      : 'bg-[#F9F9F7] text-[#52524C] border-[#E6E6E0] hover:text-[#1A1918]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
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
                className="field-input min-h-[40px] pl-9 pr-3 py-1.5 text-xs w-48"
              />
            </div>

            <select
              aria-label="Filter berdasarkan keyword asal"
              value={keywordFilter}
              onChange={(e) => setKeywordFilter(e.target.value)}
              className="field-input min-h-[40px] py-1.5 text-xs w-auto"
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
          <div className="ledger-subcard p-8 text-center space-y-2">
            <p className="text-sm font-semibold text-[#1A1918]">Belum ada produk pada filter ini</p>
            <p className="text-xs text-[#52524C]">
              Tambahkan produk langsung dari halaman Shopee, Tokopedia, Lazada, atau Blibli melalui tombol &quot;+ Riset Produk&quot;, atau dari tabel Riset Pasar.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {pagedProducts.map((item) => {
              const evalRes = verdictsById.get(item.id) || evaluateSellerProductVerdict(item);
              const verdictBadgeCls =
                evalRes.verdict === 'GO'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : evalRes.verdict === 'CAUTION'
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-red-50 text-red-800 border-red-200';
              const variantSignals = analyzeVariantDemandAndComplaints(
                item.positiveReviews || [],
                item.lowStarReviews || []
              );
              const drawerOpen = activeVariantDrawerId === item.id;

              return (
              <article
                key={item.id}
                className="ledger-subcard p-4 flex flex-col lg:flex-row lg:items-start justify-between gap-4"
              >
                <div className="space-y-2.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <MarketplaceBadge marketplace={item.marketplace} />
                    <span className={`px-2 py-0.5 rounded-full border text-[11px] font-bold tabular-nums ${verdictBadgeCls}`}>
                      {evalRes.verdict} | Skor {evalRes.score}
                    </span>
                    {item.sourceKeyword && (
                      <span className="px-2 py-0.5 rounded-full bg-white border border-[#E6E6E0] text-[11px] text-[#52524C]">
                        Keyword: {item.sourceKeyword}
                      </span>
                    )}
                    {item.shopName && (
                      <span className="text-xs text-[#52524C]">{item.shopName}</span>
                    )}
                    {evalRes.riskFlags.map((flag) => (
                      <span
                        key={flag}
                        className="px-2 py-0.5 rounded-md bg-white border border-[#E6E6E0] text-[10px] font-semibold text-[#52524C]"
                      >
                        {flag.replace(/_/g, ' ')}
                      </span>
                    ))}
                  </div>

                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-bold text-sm text-[#1A1918] hover:underline inline-flex items-center gap-1"
                  >
                    <span>{item.title}</span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  </a>

                  <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums text-[#52524C]">
                    <span>
                      Harga: <strong className="text-[#1A1918]">{formatRp(item.price)}</strong>
                    </span>
                    <span>
                      Terjual/Bln: <strong className="text-[#1A1918]">{item.monthlySoldEst || 0}</strong>
                    </span>
                    <span>
                      Omzet/Bln: <strong className="text-[#D44318]">~{formatShortRp(item.monthlyRevenueEst || 0)}</strong>
                    </span>
                    {item.rating && <span>Rating: {item.rating}/5</span>}
                  </div>

                  {/* Inline Unit Economics & HPP Matrix */}
                  <div className="bg-white border border-[#E6E6E0] rounded-[12px] p-3 grid grid-cols-2 sm:grid-cols-5 gap-3 items-center text-xs tabular-nums">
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
                        className="w-full bg-[#F9F9F7] border border-[#E6E6E0] rounded-[8px] px-2 py-1 text-xs font-semibold text-[#1A1918]"
                      />
                    </div>
                    <div>
                      <span className="block text-[10px] text-[#52524C]">Margin Bersih</span>
                      <strong className={evalRes.unitEconomics.netProfitIdr >= 0 ? 'text-[#1A1918]' : 'text-red-700'}>
                        {formatRp(evalRes.unitEconomics.netProfitIdr)} ({evalRes.unitEconomics.netMarginPct}%)
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[10px] text-[#52524C]">Break-Even ROAS</span>
                      <strong className="text-[#1A1918]">{evalRes.unitEconomics.breakEvenRoas}x</strong>
                    </div>
                    <div>
                      <span className="block text-[10px] text-[#52524C]">Est. Laba / Bln</span>
                      <strong className="text-[#D44318]">~{formatShortRp(evalRes.unitEconomics.estMonthlyProfitIdr)}</strong>
                    </div>
                    <div>
                      <span className="block text-[10px] text-[#52524C]">Fee MP ({evalRes.unitEconomics.feePct}%)</span>
                      <span className="text-[#52524C]">{evalRes.reasons[0]}</span>
                    </div>
                  </div>

                  {item.crossMarketSpread && (
                    <div className="bg-white border border-[#E6E6E0] rounded-[10px] px-3 py-2 flex flex-wrap items-center gap-3 text-[11px] tabular-nums text-[#52524C]">
                      <strong className="text-[#1A1918]">Spread 4 MP ({item.crossMarketSpread.spreadPct}%):</strong>
                      <span>
                        {formatRp(item.crossMarketSpread.minPrice)} - {formatRp(item.crossMarketSpread.maxPrice)}
                      </span>
                      <span>Median: {formatRp(item.crossMarketSpread.medianPrice)}</span>
                      <span>({item.crossMarketSpread.marketplaces.join(', ')})</span>
                    </div>
                  )}

                  {drawerOpen && (
                    <div className="bg-white border border-[#E6E6E0] rounded-[12px] p-3 space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <strong className="text-[#1A1918]">Sinyal Minat (Bintang 4-5) vs Keluhan (Bintang 1-2)</strong>
                        <span className="text-[11px] text-[#52524C]">
                          {variantSignals.totalPositive} positif / {variantSignals.totalComplaints} keluhan
                        </span>
                      </div>
                      {variantSignals.variants.length === 0 ? (
                        <p className="text-[#52524C] text-[11px]">
                          Belum ada ulasan bervarian tersimpan. Buka halaman produk di ekstensi lalu klik &quot;+ Tambahkan ke Riset Produk&quot;.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {variantSignals.variants.slice(0, 6).map((v) => (
                            <div key={v.variant} className="ledger-subcard p-2.5 space-y-1">
                              <div className="flex items-center justify-between font-semibold text-[#1A1918]">
                                <span>Varian: {v.variant}</span>
                                <span className="tabular-nums text-[11px] text-[#D44318]">{v.sentimentRatioPct}% Positif</span>
                              </div>
                              <div className="text-[11px] text-[#52524C] tabular-nums">
                                Minat: {v.demandSignals} ulasan | Keluhan: {v.complaintSignals} ulasan
                              </div>
                              {v.topComplaints[0] && (
                                <p className="text-[11px] text-red-700 truncate">Keluhan: {v.topComplaints[0]}</p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="pt-1">
                    <input
                      type="text"
                      defaultValue={item.notes || ''}
                      onBlur={(e) => {
                        if (activeProject && e.target.value !== (item.notes || '')) {
                          updateProductInProject(activeProject.id, item.id, { notes: e.target.value });
                        }
                      }}
                      placeholder="Tambah catatan diferensiasi atau pemasok (otomatis tersimpan)..."
                      aria-label={`Catatan untuk ${item.title}`}
                      className="w-full bg-white border border-[#E6E6E0] rounded-[10px] px-3 py-1.5 text-xs text-[#1A1918]"
                    />
                  </div>
                </div>

                {/* Product Actions */}
                <div className="flex flex-wrap items-center gap-1.5 shrink-0 lg:w-80 lg:justify-end">
                  <button
                    type="button"
                    disabled={generatingForUrl === item.url}
                    onClick={() => handleGenerateListing(item)}
                    className="btn-accent text-[11px] px-3 py-1.5 min-h-[36px]"
                  >
                    <Sparkles className="w-3 h-3" aria-hidden="true" />
                    <span>{generatingForUrl === item.url ? 'Memproses…' : 'Generate Judul & USP'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveVariantDrawerId((prev) => (prev === item.id ? null : item.id))}
                    className="btn-secondary text-[11px] px-3 py-1.5 min-h-[36px]"
                  >
                    <span>{drawerOpen ? 'Tutup Varian' : 'Minat vs Keluhan'}</span>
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

                  <button
                    type="button"
                    disabled={loadingArbUrl === item.url}
                    onClick={() => handleCheck4Market(item)}
                    className="btn-secondary text-[11px] px-3 py-1.5 min-h-[36px]"
                  >
                    <Globe className="w-3 h-3" aria-hidden="true" />
                    <span>{loadingArbUrl === item.url ? 'Menyisir…' : 'Cek 4 MP'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSendToCompetitorLab(item)}
                    className="btn-secondary text-[11px] px-3 py-1.5 min-h-[36px]"
                  >
                    <Microscope className="w-3 h-3" aria-hidden="true" />
                    <span>Bedah Varian</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => activeProject && removeProductFromProject(activeProject.id, item.id)}
                    aria-label={`Hapus ${item.title} dari project`}
                    className="btn-secondary text-[11px] px-2.5 py-1.5 min-h-[36px] text-red-700"
                  >
                    <Trash2 className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>
              </article>
              );
            })}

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
          </div>
        )}
      </section>
        </>
      )}
    </div>
  );
}
