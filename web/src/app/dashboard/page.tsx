'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  ArrowUpRight,
  Calculator,
  Check,
  ChevronDown,
  FolderKanban,
  Search,
  Store
} from 'lucide-react';
import {
  computeDashboardKpis,
  evaluateSellerProductVerdict,
  formatRp,
  formatShortRp
} from '@/lib/market-analytics';
import { useUserRole } from '@/components/RoleContext';
import { useWorkspace } from '@/components/WorkspaceContext';
import { MarketplaceBadge } from '@/components/MarketplaceBadge';
import { ProductThumbnail } from '@/components/ProductThumbnail';
import { LedgerPagination, paginateItems } from '@/components/LedgerPagination';
import {
  AnimatedMetricNumber,
  EditorialReveal
} from '@/components/EditorialMotion';
import {
  AnalyticsPillBarChart,
  MarketplaceSegmentedRing,
  SegmentedCapsuleMeter,
  type MarketplaceSliceItem
} from '@/components/BentoCharts';

export default function CommandCenterDashboardPage() {
  const router = useRouter();
  const { role } = useUserRole();
  const {
    authUser,
    cloudSyncStatus,
    sessions,
    activeSession,
    setActiveSessionId,
    projects,
    shops,
    pdpAudit,
    extensionStatus,
    setActivePageContext
  } = useWorkspace();

  const [sessionSearch, setSessionSearch] = useState('');
  const [sessionPage, setSessionPage] = useState(1);
  const [sessionPageSize, setSessionPageSize] = useState(8);
  const [activeHomeTab, setActiveHomeTab] = useState<'overview' | 'sessions'>('overview');
  const [guideOpen, setGuideOpen] = useState(false);

  const activeKpis = useMemo(
    () => computeDashboardKpis(activeSession?.items || [], activeSession?.excludedIds || []),
    [activeSession]
  );

  const totalSavedProducts = useMemo(
    () => projects.reduce((acc, p) => acc + (p.products?.length || 0), 0),
    [projects]
  );

  useEffect(() => {
    setSessionPage(1);
  }, [sessionSearch, sessionPageSize, sessions.length]);

  useEffect(() => {
    setActivePageContext({
      pageType: 'dashboard',
      role,
      keyword: activeSession?.keyword || '',
      kpis: activeKpis,
      projectCount: projects.length,
      totalSavedProducts,
      shopCount: shops.length
    });
  }, [role, activeSession?.keyword, activeKpis, projects.length, totalSavedProducts, shops.length, setActivePageContext]);

  const mpBreakdown = useMemo(() => {
    const counts: Record<'shopee' | 'tokopedia' | 'lazada' | 'blibli', number> = {
      shopee: 0,
      tokopedia: 0,
      lazada: 0,
      blibli: 0
    };
    const revs: Record<'shopee' | 'tokopedia' | 'lazada' | 'blibli', number> = {
      shopee: 0,
      tokopedia: 0,
      lazada: 0,
      blibli: 0
    };

    for (const s of sessions) {
      const sk = computeDashboardKpis(s.items || [], s.excludedIds || []);
      const mp =
        s.marketplace === 'tokopedia' || s.marketplace === 'lazada' || s.marketplace === 'blibli'
          ? s.marketplace
          : 'shopee';
      counts[mp] += sk.totalAnalyzed || s.items?.length || 0;
      revs[mp] += sk.marketSizeEst30d || 0;
    }

    const items: MarketplaceSliceItem[] = [
      { key: 'shopee', label: 'Shopee', count: counts.shopee, revenueIdr: revs.shopee },
      { key: 'tokopedia', label: 'Tokopedia', count: counts.tokopedia, revenueIdr: revs.tokopedia },
      { key: 'lazada', label: 'Lazada', count: counts.lazada, revenueIdr: revs.lazada },
      { key: 'blibli', label: 'Blibli', count: counts.blibli, revenueIdr: revs.blibli }
    ];

    const totalRev = Object.values(revs).reduce((a, b) => a + b, 0);
    return { items, totalRev };
  }, [sessions]);

  const pillBars = useMemo(() => {
    return sessions.slice(0, 6).map((s) => {
      const sk = computeDashboardKpis(s.items || [], s.excludedIds || []);
      return {
        key: s.id,
        label: s.keyword,
        value: sk.marketSizeEst30d,
        formatted: formatShortRp(sk.marketSizeEst30d)
      };
    });
  }, [sessions]);

  const projectSummaries = useMemo(() => {
    return projects.slice(0, 3).map((proj) => {
      const list = proj.products || [];
      const prices = list.map((p) => Number(p.price) || 0).filter((p) => p > 0);
      const minP = prices.length > 0 ? Math.min(...prices) : null;
      const officialCount = list.filter((p) => p.isOfficial).length;
      const officialShare = list.length > 0 ? (officialCount / list.length) * 100 : 0;

      let goCount = 0;
      let estRev = 0;
      for (const item of list) {
        const res = evaluateSellerProductVerdict(item, {
          marketOfficialSharePct: officialShare,
          marketMinPrice: minP
        });
        if (res.verdict === 'GO') goCount += 1;
        estRev += Number(item.monthlyRevenueEst) || 0;
      }

      const goPct = list.length > 0 ? Math.round((goCount / list.length) * 100) : 0;
      const cover = list.find((p) => p.storedImageUrl || p.imageUrl) || list[0] || null;
      return {
        project: proj,
        count: list.length,
        goPct,
        estRev,
        cover
      };
    });
  }, [projects]);

  const readinessTasks = useMemo(
    () => [
      {
        label: 'Hubungkan ekstensi Chrome',
        meta: extensionStatus.connected ? `Aktif v${extensionStatus.version || '1.12'}` : 'Buka halaman toko/pencarian',
        done: extensionStatus.connected,
        href: '/settings/api'
      },
      {
        label: 'Panen sesi riset kata kunci',
        meta: `${sessions.length} sesi tersimpan`,
        done: sessions.length > 0,
        href: '/riset-pasar'
      },
      {
        label: 'Simpan kandidat ke folder produk',
        meta: `${totalSavedProducts} SKU tersimpan`,
        done: totalSavedProducts > 0,
        href: '/riset-produk'
      },
      {
        label: 'Analisa katalog toko kompetitor',
        meta: `${shops.length} toko dianalisa`,
        done: shops.length > 0,
        href: '/riset-toko'
      },
      {
        label: 'Cek kelayakan produk pembeli',
        meta: pdpAudit?.product ? pdpAudit.product.title.slice(0, 28) : 'Belum ada audit PDP',
        done: Boolean(pdpAudit?.product),
        href: '/assistant'
      }
    ],
    [extensionStatus.connected, extensionStatus.version, sessions.length, totalSavedProducts, shops.length, pdpAudit?.product]
  );

  const completedTasks = readinessTasks.filter((t) => t.done).length;

  const filteredSessions = useMemo(() => {
    const q = sessionSearch.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter(
      (s) => s.keyword.toLowerCase().includes(q) || s.marketplace.toLowerCase().includes(q)
    );
  }, [sessions, sessionSearch]);

  const { pageItems: pagedSessions, safePage } = useMemo(
    () => paginateItems(filteredSessions, sessionPage, sessionPageSize),
    [filteredSessions, sessionPage, sessionPageSize]
  );

  const syncLabel = authUser
    ? cloudSyncStatus === 'syncing'
      ? 'Menyinkronkan...'
      : cloudSyncStatus === 'synced'
        ? 'Cloud Tersinkron'
        : 'Mode Offline'
    : 'Mode Tamu (Lokal)';

  return (
    <div className="space-y-6">
      {/* Greeting & Quick-Action Strip */}
      <EditorialReveal delayMs={0}>
        <section className="ledger-card p-5 sm:p-6 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border ${
                    extensionStatus.connected
                      ? 'bg-[#EBF7EE] text-[#166534] border-emerald-200'
                      : 'bg-[#F9F9F7] text-[#52524C] border-[#E6E6E0]'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`w-1.5 h-1.5 rounded-full ${extensionStatus.connected ? 'bg-[#00AA5B]' : 'bg-[#787871]'}`}
                  />
                  <span>
                    {extensionStatus.connected ? `Ekstensi Aktif v${extensionStatus.version || '1.12'}` : 'Ekstensi Mode Lokal'}
                  </span>
                </span>
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#F9F9F7] border border-[#E6E6E0] text-[#52524C]">
                  {syncLabel}
                </span>
              </div>
              <h1 className="text-[26px] sm:text-[32px] font-medium text-[#161615] tracking-[-0.03em] leading-tight">
                Ringkasan
              </h1>
              <p className="text-sm text-[#52524C]">
                Halo {authUser?.fullName || (role === 'seller' ? 'Penjual' : 'Pembeli')}, pantau ukuran pasar, folder produk, dan pergerakan toko pesaing dari satu layar.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Link href="/riset-pasar" className="btn-primary text-xs min-h-[40px]">
                <span>Buka Riset Pasar</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
              <Link href="/riset-toko" className="btn-secondary text-xs min-h-[40px]">
                <Store className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Bedah Toko Pesaing</span>
              </Link>
              <Link href="/seller/competitor-lab" className="btn-secondary text-xs min-h-[40px]">
                <Calculator className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Hitung HPP &amp; Margin</span>
              </Link>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#E7E6E1]">
            <div
              role="tablist"
              aria-label="Tampilan Ringkasan"
              className="inline-flex items-center p-1 rounded-full bg-[#F7F7F5] border border-[#E7E6E1]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeHomeTab === 'overview'}
                onClick={() => setActiveHomeTab('overview')}
                className={`min-h-[34px] px-4 py-1 rounded-full text-xs font-semibold transition-colors ${
                  activeHomeTab === 'overview'
                    ? 'bg-[#161615] text-white'
                    : 'text-[#52524C] hover:text-[#161615]'
                }`}
              >
                Ringkasan Visual
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeHomeTab === 'sessions'}
                onClick={() => setActiveHomeTab('sessions')}
                className={`min-h-[34px] px-4 py-1 rounded-full text-xs font-semibold transition-colors ${
                  activeHomeTab === 'sessions'
                    ? 'bg-[#161615] text-white'
                    : 'text-[#52524C] hover:text-[#161615]'
                }`}
              >
                Daftar Sesi ({sessions.length})
              </button>
            </div>

            <button
              type="button"
              aria-expanded={guideOpen}
              onClick={() => setGuideOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#52524C] hover:text-[#161615] transition-colors"
            >
              <span>Alur Riset 3 Langkah</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-200 ${guideOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>
          </div>

          {guideOpen && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1 text-xs">
              <div className="ledger-subcard p-3.5 space-y-1">
                <div className="font-bold text-[#161615]">1. Panen Kata Kunci atau Toko</div>
                <p className="text-[#52524C]">
                  Buka Shopee, Tokopedia, Lazada, atau Blibli lalu klik tombol panen pada overlay ekstensi.
                </p>
              </div>
              <div className="ledger-subcard p-3.5 space-y-1">
                <div className="font-bold text-[#161615]">2. Simpan SKU &amp; Ulasan</div>
                <p className="text-[#52524C]">
                  Kumpulkan kandidat terbaik ke folder Riset Produk untuk membedah keluhan bintang 1-2.
                </p>
              </div>
              <div className="ledger-subcard p-3.5 space-y-1">
                <div className="font-bold text-[#161615]">3. Hitung Margin &amp; Judul SEO</div>
                <p className="text-[#52524C]">
                  Validasi HPP, Break-Even ROAS, dan buat judul SEO 95-255 karakter sebelum meluncurkan produk.
                </p>
              </div>
            </div>
          )}
        </section>
      </EditorialReveal>

      {/* 4 Animated KPI Bento Cards */}
      <section aria-label="Ringkasan Metrik Utama" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <EditorialReveal delayMs={0}>
          <div className="bg-white border border-[#E6E6E0] border-l-[3px] border-l-[#D44318] rounded-[18px] p-5 editorial-card-lift space-y-1">
            <div className="text-xs font-medium text-[#52524C]">Estimasi Ukuran Pasar</div>
            <div className="text-[28px] leading-tight display-num text-[#1A1918]">
              <AnimatedMetricNumber value={mpBreakdown.totalRev} format="shortRp" />
            </div>
            <p className="text-[11px] text-[#787871]">Total omzet bulanan dari seluruh sesi riset</p>
          </div>
        </EditorialReveal>

        <EditorialReveal delayMs={80}>
          <div className="bg-white border border-[#E6E6E0] rounded-[18px] p-5 editorial-card-lift space-y-1">
            <div className="text-xs font-medium text-[#52524C]">Total Sesi Riset</div>
            <div className="text-[28px] leading-tight display-num text-[#1A1918]">
              <AnimatedMetricNumber value={sessions.length} format="int" />
            </div>
            <p className="text-[11px] text-[#787871]">Kata kunci pasar yang sudah dianalisis</p>
          </div>
        </EditorialReveal>

        <EditorialReveal delayMs={160}>
          <div className="bg-white border border-[#E6E6E0] rounded-[18px] p-5 editorial-card-lift space-y-1">
            <div className="text-xs font-medium text-[#52524C]">Folder Riset Produk</div>
            <div className="text-[28px] leading-tight display-num text-[#1A1918]">
              <AnimatedMetricNumber value={projects.length} format="int" />
            </div>
            <p className="text-[11px] text-[#787871] tabular-nums">{totalSavedProducts} produk kandidat tersimpan</p>
          </div>
        </EditorialReveal>

        <EditorialReveal delayMs={240}>
          <div className="bg-white border border-[#E6E6E0] rounded-[18px] p-5 editorial-card-lift space-y-1">
            <div className="text-xs font-medium text-[#52524C]">Snapshot Toko</div>
            <div className="text-[28px] leading-tight display-num text-[#1A1918]">
              <AnimatedMetricNumber value={shops.length} format="int" />
            </div>
            <p className="text-[11px] text-[#787871]">Katalog &amp; kesehatan toko pesaing</p>
          </div>
        </EditorialReveal>
      </section>

      {activeHomeTab === 'overview' ? (
        <>
          {/* Main Asymmetric 12-Col Workspace (Focused 1-Viewport View) */}
          <EditorialReveal delayMs={120}>
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <div className="lg:col-span-8 grid grid-cols-1 md:grid-cols-12 gap-5">
              <div className="md:col-span-7">
                <AnalyticsPillBarChart
                  title="Statistik Omzet Pasar"
                  subtitle="Estimasi penjualan bulanan dari sesi kata kunci tersimpan"
                  highlightValue={
                    activeSession
                      ? `${activeKpis.opportunityScore}/100`
                      : `${sessions.length} Sesi`
                  }
                  highlightCaption={
                    activeSession
                      ? `Skor peluang "${activeSession.keyword}" dengan harga median ${formatRp(activeKpis.medianPrice)}`
                      : 'Buka pencarian Shopee, Tokopedia, Lazada, atau Blibli lalu klik panen di ekstensi.'
                  }
                  bars={pillBars}
                  actionSlot={
                    <Link
                      href="/riset-pasar"
                      className="px-3 py-1.5 rounded-full border border-[#E7E6E1] bg-[#F7F7F5] hover:border-[#161615] text-[11px] font-semibold text-[#161615] shrink-0"
                    >
                      Detail
                    </Link>
                  }
                  emptyMessage="Belum ada sesi kata kunci. Kumpulkan data lewat pencarian marketplace di Chrome Extension."
                />
              </div>

              <div className="md:col-span-5">
                <MarketplaceSegmentedRing
                  items={mpBreakdown.items}
                  title="Sebaran Marketplace"
                  subtitle="Proporsi produk riset antar kanal"
                  totalLabel="Produk"
                  headerAction={
                    <Link
                      href="/riset-pasar"
                      aria-label="Buka rincian sebaran pasar"
                      className="w-9 h-9 rounded-full border border-[#E7E6E1] bg-white hover:border-[#161615] inline-flex items-center justify-center text-[#161615] shrink-0"
                    >
                      <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                    </Link>
                  }
                />
              </div>
            </div>

            {/* Right 4 Cols: Standalone Carbon Readiness Checklist (Calm Anchor) */}
            <div className="lg:col-span-4 carbon-focus-card p-5 sm:p-6 flex flex-col justify-between gap-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-white">Kesiapan Data Riset</h2>
                  <p className="text-[11px] text-white/65 mt-0.5">Progres sumber data aktif</p>
                </div>
                <span className="text-xs font-semibold text-white/85 tabular-nums px-2.5 py-1 rounded-full bg-white/10">
                  {completedTasks}/{readinessTasks.length}
                </span>
              </div>

              <div className="space-y-2">
                {readinessTasks.map((task) => (
                  <Link
                    key={task.label}
                    href={task.href}
                    className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-[14px] bg-white/[0.06] hover:bg-white/[0.11] transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-white truncate">{task.label}</div>
                      <div className="text-[11px] text-white/65 truncate">{task.meta}</div>
                    </div>
                    <span
                      aria-hidden="true"
                      className={`w-5 h-5 rounded-full inline-flex items-center justify-center shrink-0 ${
                        task.done
                          ? 'bg-[#E8531D] text-white'
                          : 'border border-white/25 bg-transparent'
                      }`}
                    >
                      {task.done && <Check className="w-3 h-3" />}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          </section>
          </EditorialReveal>

          {/* Row 2: Folder Riset Produk (Compact 3-Col Row) */}
          <EditorialReveal delayMs={160}>
          <section className="ledger-card p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-[#161615] tracking-tight">
                  Folder Riset Produk
                </h2>
                <p className="text-xs text-[#52524C] mt-0.5 tabular-nums">
                  {projects.length} folder · {totalSavedProducts} produk kandidat tersimpan
                </p>
              </div>
              <Link
                href="/riset-produk"
                className="btn-secondary text-xs min-h-[38px] px-3.5 py-1.5"
              >
                <FolderKanban className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Kelola Semua</span>
              </Link>
            </div>

            {projectSummaries.length === 0 ? (
              <div className="ledger-subcard p-6 text-center space-y-2">
                <p className="text-xs text-[#52524C]">
                  Belum ada folder riset produk. Simpan produk pesaing lewat tombol + Riset Produk untuk membandingkan margin dan keluhan.
                </p>
                <Link href="/riset-produk" className="btn-primary text-xs min-h-[38px]">
                  + Buat Folder Pertama
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                {projectSummaries.map((entry) => {
                  const tone =
                    entry.goPct >= 60 ? 'vermilion' : entry.goPct >= 30 ? 'amber' : 'carbon';
                  return (
                    <Link
                      key={entry.project.id}
                      href="/riset-produk"
                      className="ledger-subcard p-4 editorial-card-lift flex flex-col justify-between gap-3"
                    >
                      <div className="flex items-start gap-2.5">
                        <ProductThumbnail
                          storedImageUrl={entry.cover?.storedImageUrl}
                          imageUrl={entry.cover?.imageUrl}
                          title={entry.project.name}
                          marketplace={entry.cover?.marketplace || 'shopee'}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-[#161615] truncate">
                            {entry.project.name}
                          </div>
                          <div className="text-[11px] text-[#52524C] tabular-nums">
                            {entry.count} produk · ~{formatShortRp(entry.estRev)}/bln
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="text-[11px] text-[#52524C]">Rasio Layak Jual (GO)</div>
                        <SegmentedCapsuleMeter
                          percent={entry.goPct}
                          segments={12}
                          tone={tone}
                          rightLabel={`${entry.goPct}%`}
                        />
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>
          </EditorialReveal>
        </>
      ) : (
        /* Dedicated Sessions Table Tab */
        <section className="ledger-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#161615] tracking-tight">
              Daftar Sesi Riset Pasar ({filteredSessions.length})
            </h2>
            <p className="text-xs text-[#52524C] mt-0.5">
              Klik kata kunci untuk membuka grafik pita harga dan tabel produk lengkapnya.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-[#52524C] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={sessionSearch}
                onChange={(e) => setSessionSearch(e.target.value)}
                placeholder="Cari kata kunci..."
                aria-label="Cari sesi riset"
                className="field-input min-h-[38px] pl-9 pr-3 py-1.5 text-xs w-48"
              />
            </div>
            <Link href="/riset-pasar" className="btn-secondary text-xs min-h-[38px] px-3.5 py-1.5">
              Kelola Riset Pasar
            </Link>
          </div>
        </div>

        {filteredSessions.length === 0 ? (
          <div className="ledger-subcard p-6 text-center text-xs text-[#52524C] space-y-2">
            <p>
              Belum ada sesi Riset Pasar yang cocok. Buka pencarian Shopee, Tokopedia, Lazada, atau Blibli untuk memanen data pertama.
            </p>
            <Link href="/riset-pasar" className="inline-block font-semibold text-[#161615] underline">
              Buka halaman Riset Pasar
            </Link>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto border border-[#E7E6E1] rounded-[16px]">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F7F7F5] border-b border-[#E7E6E1] text-[#52524C]">
                    <th className="p-3 font-semibold">Kata Kunci</th>
                    <th className="p-3 font-semibold">Marketplace</th>
                    <th className="p-3 font-semibold text-right">Produk</th>
                    <th className="p-3 font-semibold text-right">Harga Tengah</th>
                    <th className="p-3 font-semibold text-right">Estimasi Omzet/Bln</th>
                    <th className="p-3 font-semibold text-right">Skor Peluang</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7E6E1]">
                  {pagedSessions.map((s) => {
                    const sk = computeDashboardKpis(s.items || [], s.excludedIds || []);
                    return (
                      <tr
                        key={s.id}
                        className="bg-white hover:bg-[#F7F7F5] transition-colors cursor-pointer"
                        onClick={() => {
                          setActiveSessionId(s.id);
                          router.push('/riset-pasar');
                        }}
                      >
                        <td className="p-3 font-semibold text-[#161615]">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveSessionId(s.id);
                              router.push('/riset-pasar');
                            }}
                            className="text-left hover:underline"
                          >
                            {s.keyword}
                          </button>
                        </td>
                        <td className="p-3">
                          <MarketplaceBadge marketplace={s.marketplace} />
                        </td>
                        <td className="p-3 text-right tabular-nums text-[#52524C]">
                          {sk.totalAnalyzed}
                        </td>
                        <td className="p-3 text-right tabular-nums text-[#161615]">
                          {formatRp(sk.medianPrice)}
                        </td>
                        <td className="p-3 text-right font-semibold tabular-nums text-[#161615]">
                          ~{formatShortRp(sk.marketSizeEst30d)}
                        </td>
                        <td className="p-3 text-right tabular-nums">
                          <span className="inline-flex px-2 py-0.5 rounded-[8px] bg-[#F7F7F5] border border-[#E7E6E1] font-semibold text-[#161615]">
                            {sk.opportunityScore}/100
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <LedgerPagination
              totalItems={filteredSessions.length}
              currentPage={safePage}
              pageSize={sessionPageSize}
              onPageChange={setSessionPage}
              onPageSizeChange={(sz) => {
                setSessionPageSize(sz);
                setSessionPage(1);
              }}
              itemLabel="sesi riset"
            />
          </>
        )}
        </section>
      )}
    </div>
  );
}
