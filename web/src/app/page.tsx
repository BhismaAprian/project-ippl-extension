'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  FolderKanban,
  Search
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
    sessions,
    activeSession,
    setActiveSessionId,
    projects,
    shops,
    setActiveShopId,
    pdpAudit,
    extensionStatus,
    setActivePageContext
  } = useWorkspace();

  const [sessionSearch, setSessionSearch] = useState('');
  const [sessionPage, setSessionPage] = useState(1);
  const [sessionPageSize, setSessionPageSize] = useState(5);
  const [selectedQuickIdx, setSelectedQuickIdx] = useState(0);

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

  const quickEntities = useMemo(() => {
    const out: Array<{
      id: string;
      kind: 'keyword' | 'shop';
      tag: string;
      title: string;
      marketplace: string;
      metricPrimary: string;
      metricSecondary: string;
      href: string;
    }> = [];

    for (const s of sessions.slice(0, 3)) {
      const sk = computeDashboardKpis(s.items || [], s.excludedIds || []);
      out.push({
        id: s.id,
        kind: 'keyword',
        tag: 'Pasar',
        title: s.keyword,
        marketplace: s.marketplace,
        metricPrimary: `Omzet ~${formatShortRp(sk.marketSizeEst30d)}`,
        metricSecondary: `Median ${formatRp(sk.medianPrice)} · ${sk.totalAnalyzed} SKU`,
        href: '/riset-pasar'
      });
    }
    for (const sh of shops.slice(0, 2)) {
      out.push({
        id: sh.id,
        kind: 'shop',
        tag: 'Toko',
        title: sh.shopName,
        marketplace: sh.marketplace,
        metricPrimary: `Omzet ~${formatShortRp(sh.estMonthlyRevenueIdr)}`,
        metricSecondary: `${sh.totalActiveProducts} produk · OOS ${sh.outOfStockCount || 0}`,
        href: '/riset-toko'
      });
    }
    return out.slice(0, 5);
  }, [sessions, shops]);

  useEffect(() => {
    if (selectedQuickIdx >= quickEntities.length) {
      setSelectedQuickIdx(0);
    }
  }, [quickEntities.length, selectedQuickIdx]);

  const activeQuick = quickEntities[selectedQuickIdx] || null;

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

  return (
    <div className="space-y-6">
      {/* Compact Header Strip (No Eyebrow Above H1) */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-0.5">
          <h1 className="text-[28px] sm:text-[34px] font-medium text-[#161615] tracking-[-0.03em] leading-tight">
            Ringkasan
          </h1>
          <p className="text-sm text-[#52524C]">
            Halo {authUser?.fullName || (role === 'seller' ? 'Penjual' : 'Pembeli')}, pantau hasil riset pasar, folder produk, dan toko pesaing dari sini.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <span className="px-3.5 py-2 rounded-full bg-white border border-[#E7E6E1] text-xs font-medium text-[#52524C] tabular-nums">
            Aktif: {sessions.length} Pasar · {shops.length} Toko
          </span>
          <Link href="/riset-pasar" className="btn-primary text-xs min-h-[42px]">
            <span>Buka Riset Pasar</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>
      </section>

      {/* Main Asymmetric 12-Col Workspace */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 8 Cols: Market Analytics + Ring + Folder Projects */}
        <div className="lg:col-span-8 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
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

          {/* Folder Riset Produk (Compact 3-Col Row) */}
          <div className="ledger-card p-5 sm:p-6 space-y-4">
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
                      className="ledger-subcard p-4 hover:border-[#161615] transition-colors flex flex-col justify-between gap-3"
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
          </div>
        </div>

        {/* Right 4 Cols: Two-Tone Panel (Quick Entities + Carbon Readiness Checklist) */}
        <div className="lg:col-span-4 ledger-card p-5 space-y-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-[#161615] tracking-tight">
                  Sesi &amp; Toko Terkini
                </h2>
                <p className="text-xs text-[#52524C]">Pilih data terbaru untuk pratinjau cepat</p>
              </div>
            </div>

            {quickEntities.length === 0 ? (
              <div className="ledger-subcard p-4 text-xs text-[#52524C]">
                Belum ada sesi atau snapshot toko. Mulai panen halaman pasar atau toko dengan ekstensi Chrome.
              </div>
            ) : (
              <>
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {quickEntities.map((item, idx) => {
                    const selected = idx === selectedQuickIdx;
                    return (
                      <button
                        key={`${item.kind}-${item.id}`}
                        type="button"
                        onClick={() => setSelectedQuickIdx(idx)}
                        className={`px-3 py-2 rounded-[14px] text-left transition-colors shrink-0 min-w-[92px] max-w-[130px] border ${
                          selected
                            ? 'bg-[#E8531D] text-white border-[#E8531D]'
                            : 'bg-[#F7F7F5] text-[#161615] border-[#E7E6E1] hover:border-[#161615]'
                        }`}
                      >
                        <span
                          className={`block text-[10px] font-medium uppercase ${
                            selected ? 'text-white/85' : 'text-[#787871]'
                          }`}
                        >
                          {item.tag}
                        </span>
                        <span className="block text-xs font-semibold truncate">{item.title}</span>
                      </button>
                    );
                  })}
                </div>

                {activeQuick && (
                  <div className="ledger-subcard p-3.5 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-[#161615] truncate">
                        {activeQuick.metricPrimary}
                      </div>
                      <div className="text-[11px] text-[#52524C] truncate">
                        {activeQuick.metricSecondary}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (activeQuick.kind === 'keyword') {
                          setActiveSessionId(activeQuick.id);
                        } else {
                          setActiveShopId(activeQuick.id);
                        }
                        router.push(activeQuick.href);
                      }}
                      className="btn-secondary text-[11px] px-3 py-1.5 min-h-[34px] shrink-0"
                    >
                      Buka
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Carbon Readiness Anchor Card (One per Screen) */}
          <div className="carbon-focus-card p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-white">Kesiapan Data Riset</h2>
              <span className="text-xs font-semibold text-white/80 tabular-nums">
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
        </div>
      </section>

      {/* Compact Paginated Sessions Ledger */}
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
    </div>
  );
}
