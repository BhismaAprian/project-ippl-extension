'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  FolderKanban,
  KeyRound,
  Microscope,
  Search,
  ShoppingCart,
  Sparkles,
  Store
} from 'lucide-react';
import { computeDashboardKpis, formatRp, formatShortRp } from '@/lib/market-analytics';
import { useUserRole } from '@/components/RoleContext';
import { useWorkspace } from '@/components/WorkspaceContext';
import { MarketplaceBadge } from '@/components/MarketplaceBadge';
import { LedgerPagination, paginateItems } from '@/components/LedgerPagination';
import {
  MarketplaceSemiDonut,
  SmoothTrendLineCard,
  StripedProgressList,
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
    pdpAudit,
    extensionStatus,
    setActivePageContext
  } = useWorkspace();

  const [sessionSearch, setSessionSearch] = useState('');
  const [sessionPage, setSessionPage] = useState(1);
  const [sessionPageSize, setSessionPageSize] = useState(10);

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
      const mp = s.marketplace === 'tokopedia' || s.marketplace === 'lazada' || s.marketplace === 'blibli'
        ? s.marketplace
        : 'shopee';
      counts[mp] += sk.totalAnalyzed || s.items?.length || 0;
      revs[mp] += sk.marketSizeEst30d || 0;
    }

    const totalRev = Object.values(revs).reduce((a, b) => a + b, 0);
    const items: MarketplaceSliceItem[] = [
      { key: 'shopee', label: 'Shopee', count: counts.shopee, revenueIdr: revs.shopee },
      { key: 'tokopedia', label: 'Tokopedia', count: counts.tokopedia, revenueIdr: revs.tokopedia },
      { key: 'lazada', label: 'Lazada', count: counts.lazada, revenueIdr: revs.lazada },
      { key: 'blibli', label: 'Blibli', count: counts.blibli, revenueIdr: revs.blibli }
    ];

    const bars = [
      {
        key: 'shopee',
        label: 'Shopee',
        pct: totalRev > 0 ? Math.round((revs.shopee / totalRev) * 100) : 0,
        valueText: formatShortRp(revs.shopee),
        variant: 'vermilion' as const
      },
      {
        key: 'tokopedia',
        label: 'Tokopedia',
        pct: totalRev > 0 ? Math.round((revs.tokopedia / totalRev) * 100) : 0,
        valueText: formatShortRp(revs.tokopedia),
        variant: 'carbon' as const
      },
      {
        key: 'lazada',
        label: 'Lazada & Blibli',
        pct: totalRev > 0 ? Math.round(((revs.lazada + revs.blibli) / totalRev) * 100) : 0,
        valueText: formatShortRp(revs.lazada + revs.blibli),
        variant: 'muted' as const
      }
    ];

    return { items, bars, totalRev };
  }, [sessions]);

  const trendPoints = useMemo(() => {
    return sessions
      .slice()
      .reverse()
      .map((s) => {
        const sk = computeDashboardKpis(s.items || [], s.excludedIds || []);
        return {
          label: s.keyword.slice(0, 12),
          value: sk.marketSizeEst30d
        };
      });
  }, [sessions]);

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
      {/* Executive Header */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#D44318]">
            Ringkasan {role === 'seller' ? 'Penjual' : 'Pembeli'}
          </p>
          <h1 className="text-2xl sm:text-[30px] font-bold text-[#1A1918] tracking-tight">
            Pusat Pantau Riset &amp; Keputusan Belanja
          </h1>
          <p className="text-sm text-[#52524C] max-w-2xl">
            Lihat ukuran pasar, bandingkan peluang produk, dan cek kelayakan harga dalam tampilan yang mudah dibaca.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link href="/riset-pasar" className="btn-primary text-xs min-h-[40px]">
            <span>Buka Riset Pasar</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
          <Link href="/assistant" className="btn-secondary text-xs min-h-[40px]">
            <ShoppingCart className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Cek Produk Pembeli</span>
          </Link>
        </div>
      </section>

      {/* New Cloud Account Empty Guidance */}
      {authUser && sessions.length === 0 && projects.length === 0 && shops.length === 0 && (
        <section className="ledger-card p-6 space-y-3" aria-label="Panduan Mulai Cepat Akun Baru">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#1A1918]">
                Akun Google Anda Terhubung. Siap Menerima Panen Data Nyata
              </h2>
              <p className="text-xs text-[#52524C] mt-0.5">
                Data contoh disembunyikan agar akun Anda bersih. Mulai cari produk dari ekstensi untuk mengisi laporan ini.
              </p>
            </div>
            <Link href="/riset-produk" className="btn-primary text-xs min-h-[38px] shrink-0">
              Buat Folder Riset Pertama
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-[#52524C]">
            <div className="ledger-subcard p-3.5">
              <strong className="text-[#1A1918] block mb-1">1. Riset Pasar (SRP)</strong>
              Cari kata kunci di 4 marketplace lalu klik tombol + Muat lebih banyak.
            </div>
            <div className="ledger-subcard p-3.5">
              <strong className="text-[#1A1918] block mb-1">2. Riset Produk &amp; Toko</strong>
              Klik + Riset Produk atau Analisa Toko Ini untuk menyimpan data ke cloud.
            </div>
            <div className="ledger-subcard p-3.5">
              <strong className="text-[#1A1918] block mb-1">3. Cek Produk Pembeli</strong>
              Buka Side Panel di halaman produk untuk cek skor kelayakan dan perbandingan harga.
            </div>
          </div>
        </section>
      )}

      {/* Tier 1 Bento Row: Semi-Donut + Market Size & Striped Progress + Trend Chart */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 ledger-card p-6">
          <MarketplaceSemiDonut
            items={mpBreakdown.items}
            totalLabel="Produk Tersimpan"
            subtitle="Sebaran produk hasil riset di 4 marketplace"
          />
        </div>

        <div className="lg:col-span-8 ledger-card p-6 flex flex-col justify-between gap-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-[#E6E6E0]">
            <div className="space-y-1">
              <span className="text-xs font-semibold text-[#52524C]">
                Estimasi Omzet Pasar (30 Hari) · {activeSession?.keyword || 'Semua Sesi'}
              </span>
              <div className="text-[32px] leading-none display-num text-[#1A1918]">
                ~{formatShortRp(activeSession ? activeKpis.marketSizeEst30d : mpBreakdown.totalRev)}
              </div>
              <p className="text-xs text-[#52524C]">
                Perkiraan total penjualan seluruh toko dalam sebulan (Median {formatRp(activeKpis.medianPrice)})
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="px-2.5 py-1 rounded-[8px] bg-[#F9F9F7] border border-[#E6E6E0] text-xs font-semibold text-[#1A1918] tabular-nums">
                Skor Peluang {activeKpis.opportunityScore}/100
              </span>
              <Link href="/riset-pasar" className="btn-secondary text-xs min-h-[36px] px-3 py-1.5">
                Rincian
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
            <div className="md:col-span-5">
              <StripedProgressList entries={mpBreakdown.bars} />
            </div>
            <div className="md:col-span-7">
              <SmoothTrendLineCard
                points={trendPoints}
                title="Perkembangan Omzet Kata Kunci"
                subtitle="Perbandingan estimasi omzet antar sesi riset"
                valueFormatter={(v) => formatShortRp(v)}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Tier 2 Bento Row: 3 Clean Summary Cards (Zero Full-Orange Block) */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="ledger-card ledger-highlight-card p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#52524C]">Folder Riset Produk</span>
            <FolderKanban className="w-4 h-4 text-[#D44318]" aria-hidden="true" />
          </div>
          <div>
            <div className="text-[28px] leading-none display-num text-[#1A1918]">
              {totalSavedProducts} Produk
            </div>
            <p className="text-xs text-[#52524C] mt-1.5">
              Tersimpan rapi dalam {projects.length} folder validasi ide jualan.
            </p>
          </div>
          <Link href="/riset-produk" className="text-xs font-semibold text-[#1A1918] hover:text-[#D44318]">
            Kelola folder riset &rarr;
          </Link>
        </div>

        <div className="ledger-card p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#52524C]">Riset Toko Kompetitor</span>
            <Store className="w-4 h-4 text-[#1A1918]" aria-hidden="true" />
          </div>
          <div>
            <div className="text-[28px] leading-none display-num text-[#1A1918]">
              {shops.length} Toko
            </div>
            <p className="text-xs text-[#52524C] mt-1.5">
              Lihat stok habis dan produk andalan dari toko kompetitor.
            </p>
          </div>
          <Link href="/riset-toko" className="text-xs font-semibold text-[#1A1918] hover:text-[#D44318]">
            Buka analisis toko &rarr;
          </Link>
        </div>

        <div className="ledger-card p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#52524C]">Status Ekstensi &amp; Alat Cepat</span>
            <Sparkles className="w-4 h-4 text-[#D44318]" aria-hidden="true" />
          </div>
          <div>
            <div className="text-lg font-bold text-[#1A1918]">
              {extensionStatus.connected ? `Terhubung (v${extensionStatus.version || '1.9'})` : 'Mode Lokal Siap'}
            </div>
            <p className="text-xs text-[#52524C] mt-1">
              {pdpAudit?.product
                ? `Audit terakhir: ${pdpAudit.product.title.slice(0, 42)}...`
                : 'Buka halaman produk di browser untuk menarik skor kelayakan.'}
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs font-semibold">
            <Link href="/seller/competitor-lab" className="text-[#1A1918] hover:text-[#D44318] inline-flex items-center gap-1">
              <Microscope className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Hitung Margin</span>
            </Link>
            <Link href="/settings/api" className="text-[#52524C] hover:text-[#1A1918] inline-flex items-center gap-1">
              <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Pengaturan API</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Tier 3 Bento Row: Paginated Research Sessions Table */}
      <section className="ledger-card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#1A1918]">Daftar Sesi Riset Pasar Tersimpan</h2>
            <p className="text-xs text-[#52524C] mt-0.5">
              Klik salah satu kata kunci untuk membuka grafik sebaran harga dan tabel produk lengkapnya.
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
            <Link href="/riset-pasar" className="btn-secondary text-xs min-h-[38px] px-3 py-1.5">
              Kelola Riset Pasar
            </Link>
          </div>
        </div>

        {filteredSessions.length === 0 ? (
          <div className="ledger-subcard p-6 text-center text-xs text-[#52524C] space-y-2">
            <p>
              Belum ada sesi Riset Pasar yang cocok. Buka pencarian Shopee, Tokopedia, Lazada, atau Blibli untuk memanen data pertama.
            </p>
            <Link href="/riset-pasar" className="inline-block font-semibold text-[#1A1918] underline">
              Buka halaman Riset Pasar
            </Link>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto border border-[#E6E6E0] rounded-[12px]">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F9F9F7] border-b border-[#E6E6E0] text-[#52524C]">
                    <th className="p-3 font-semibold">Kata Kunci</th>
                    <th className="p-3 font-semibold">Marketplace</th>
                    <th className="p-3 font-semibold text-right">Produk</th>
                    <th className="p-3 font-semibold text-right">Harga Tengah</th>
                    <th className="p-3 font-semibold text-right">Estimasi Omzet/Bln</th>
                    <th className="p-3 font-semibold text-right">Skor Peluang</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E6E0]">
                  {pagedSessions.map((s) => {
                    const sk = computeDashboardKpis(s.items || [], s.excludedIds || []);
                    return (
                      <tr
                        key={s.id}
                        className="bg-white hover:bg-[#F9F9F7] transition-colors cursor-pointer"
                        onClick={() => {
                          setActiveSessionId(s.id);
                          router.push('/riset-pasar');
                        }}
                      >
                        <td className="p-3 font-semibold text-[#1A1918]">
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
                        <td className="p-3 text-right tabular-nums text-[#1A1918]">
                          {formatRp(sk.medianPrice)}
                        </td>
                        <td className="p-3 text-right font-semibold tabular-nums text-[#1A1918]">
                          ~{formatShortRp(sk.marketSizeEst30d)}
                        </td>
                        <td className="p-3 text-right tabular-nums">
                          <span className="inline-flex px-2 py-0.5 rounded-[8px] bg-[#F9F9F7] border border-[#E6E6E0] font-semibold text-[#1A1918]">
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
