'use client';

import { useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  BarChart3,
  Bot,
  FolderKanban,
  KeyRound,
  Microscope,
  ShoppingCart,
  Sparkles,
  Store
} from 'lucide-react';
import { computeDashboardKpis, formatRp, formatShortRp } from '@/lib/market-analytics';
import { useUserRole } from '@/components/RoleContext';
import { useWorkspace } from '@/components/WorkspaceContext';
import { MarketplaceBadge } from '@/components/MarketplaceBadge';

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
    openCopilotWithPrompt,
    setActivePageContext
  } = useWorkspace();

  const activeKpis = useMemo(
    () => computeDashboardKpis(activeSession?.items || [], activeSession?.excludedIds || []),
    [activeSession]
  );

  const totalSavedProducts = useMemo(
    () => projects.reduce((acc, p) => acc + (p.products?.length || 0), 0),
    [projects]
  );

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

  return (
    <div className="space-y-6">
      {/* Executive Header */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#D44318]">
            Shopping Intelligence • Ekosistem {role === 'seller' ? 'Penjual' : 'Pembeli'}
          </p>
          <h1 className="text-2xl sm:text-[32px] font-bold text-[#1A1918] tracking-tight">
            Before you buy / before you sell, understand the deal.
          </h1>
          <p className="text-sm text-[#52524C] max-w-2xl">
            Satukan riset keyword SRP, shortlist produk per project, analisis toko kompetitor, kalkulator HPP/ROAS, dan pembanding 4 marketplace dalam satu Command Center.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link href="/riset-pasar" className="btn-primary text-xs min-h-[40px]">
            <span>Buka Riset Pasar</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
          <Link href="/assistant" className="btn-secondary text-xs min-h-[40px]">
            <ShoppingCart className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Audit &amp; Bundler Pembeli</span>
          </Link>
        </div>
      </section>

      {/* Top Grid: Single Vermilion Focus Card + 3 Summary Ledger Cards */}
      {authUser && sessions.length === 0 && projects.length === 0 && shops.length === 0 && (
        <section className="ledger-card p-6 space-y-3" aria-label="Panduan Mulai Cepat Akun Baru">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#1A1918]">
                Akun Google Anda Terhubung — Siap Menerima Panen Data Nyata
              </h2>
              <p className="text-xs text-[#52524C] mt-0.5">
                Data contoh disembunyikan agar ruang kerja akun Anda tetap bersih. Mulai panen dari Chrome Extension untuk mengisi dashboard ini secara otomatis.
              </p>
            </div>
            <Link href="/riset-produk" className="btn-primary text-xs min-h-[38px] shrink-0">
              Buat Folder Riset Pertama
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs text-[#52524C]">
            <div className="ledger-subcard p-3.5">
              <strong className="text-[#1A1918] block mb-1">1. Riset Pasar (SRP)</strong>
              Cari kata kunci di Shopee, Tokopedia, Lazada, atau Blibli lalu klik <strong>+ Muat lebih banyak</strong> di overlay in-page.
            </div>
            <div className="ledger-subcard p-3.5">
              <strong className="text-[#1A1918] block mb-1">2. Riset Produk &amp; Toko</strong>
              Klik <strong>+ Riset Produk</strong> atau <strong>Analisa Toko Ini</strong> untuk menyimpan SKU &amp; audit Pareto ke Supabase.
            </div>
            <div className="ledger-subcard p-3.5">
              <strong className="text-[#1A1918] block mb-1">3. Audit PDP Pembeli</strong>
              Buka Side Panel di halaman produk untuk mencatat Deal Score &amp; membandingkan 4 marketplace.
            </div>
          </div>
        </section>
      )}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="ledger-focus-card p-6 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-white/85">
              Pasar Aktif: {activeSession?.keyword || 'Belum dipilih'}
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-white/20 text-[11px] font-semibold">
              Skor {activeKpis.opportunityScore}/100
            </span>
          </div>
          <div>
            <div className="text-[32px] leading-none display-num text-white">
              ~{formatShortRp(activeKpis.marketSizeEst30d)}
            </div>
            <p className="text-xs text-white/85 mt-1.5">
              Estimasi omzet 30 hari · Median {formatRp(activeKpis.medianPrice)}
            </p>
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-white/20 text-xs">
            <span>{activeKpis.totalAnalyzed} produk aktif</span>
            <Link href="/riset-pasar" className="font-semibold underline underline-offset-4">
              Bedah keyword
            </Link>
          </div>
        </div>

        <div className="ledger-card p-6 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#52524C]">Riset Produk Tersimpan</span>
            <FolderKanban className="w-4 h-4 text-[#D44318]" aria-hidden="true" />
          </div>
          <div>
            <div className="text-[32px] leading-none display-num text-[#1A1918]">
              {totalSavedProducts}
            </div>
            <p className="text-xs text-[#52524C] mt-1.5">
              Tersebar di {projects.length} folder project validasi
            </p>
          </div>
          <Link href="/riset-produk" className="text-xs font-semibold text-[#D44318] hover:underline">
            Kelola folder project
          </Link>
        </div>

        <div className="ledger-card p-6 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#52524C]">Riset Toko Kompetitor</span>
            <Store className="w-4 h-4 text-[#D44318]" aria-hidden="true" />
          </div>
          <div>
            <div className="text-[32px] leading-none display-num text-[#1A1918]">
              {shops.length}
            </div>
            <p className="text-xs text-[#52524C] mt-1.5">
              Snapshot toko Shopee &amp; Tokopedia siap dianalisa
            </p>
          </div>
          <Link href="/riset-toko" className="text-xs font-semibold text-[#D44318] hover:underline">
            Buka analisis toko
          </Link>
        </div>

        <div className="ledger-card p-6 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#52524C]">Ekstensi &amp; Mesin AI</span>
            <Sparkles className="w-4 h-4 text-[#D44318]" aria-hidden="true" />
          </div>
          <div>
            <div className="text-lg font-bold text-[#1A1918]">
              {extensionStatus.connected ? `Tersambung (v${extensionStatus.version || '1.8'})` : 'Mode Tamu / Lokal'}
            </div>
            <p className="text-xs text-[#52524C] mt-1">
              Gemini 2.5 Flash, Groq &amp; Exa siap dijalankan dari server API.
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs font-semibold">
            <Link href="/insight-ai" className="text-[#1A1918] hover:underline">
              Insight AI
            </Link>
            <Link href="/settings/api" className="text-[#D44318] hover:underline">
              Kelola API
            </Link>
          </div>
        </div>
      </section>

      {/* Main Content Split: Recent Market Sessions + Projects & Buyer Snapshot */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 ledger-card p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#1A1918]">Sesi Riset Pasar Terakhir</h2>
              <p className="text-xs text-[#52524C]">
                Pilih keyword untuk langsung membuka grafik omzet, rentang harga, dan tabel 200+ item.
              </p>
            </div>
            <Link href="/riset-pasar" className="btn-secondary text-xs min-h-[36px] px-3 py-1.5">
              Semua Riset
            </Link>
          </div>

          <div className="space-y-2.5">
            {sessions.length === 0 ? (
              <div className="ledger-subcard p-5 text-xs text-[#52524C] space-y-2">
                <p>
                  Belum ada sesi Riset Pasar di akun Anda. Buka pencarian Shopee, Tokopedia, Lazada, atau Blibli dengan ekstensi aktif untuk menarik data keyword pertama.
                </p>
                <Link href="/riset-pasar" className="inline-block font-semibold text-[#1A1918] underline">
                  Lihat panduan Riset Pasar
                </Link>
              </div>
            ) : (
              sessions.slice(0, 5).map((s) => {
                const sk = computeDashboardKpis(s.items || [], s.excludedIds || []);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setActiveSessionId(s.id);
                      router.push('/riset-pasar');
                    }}
                    className="w-full text-left ledger-subcard p-4 hover:border-[#1A1918] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-[#1A1918] truncate">{s.keyword}</span>
                        <MarketplaceBadge marketplace={s.marketplace} />
                        <span className="text-[11px] text-[#52524C]">{sk.totalAnalyzed} produk</span>
                      </div>
                      <p className="text-xs text-[#52524C]">
                        Median {formatRp(sk.medianPrice)} · {sk.uniqueShopCount} toko berbeda
                      </p>
                    </div>
                    <div className="text-left sm:text-right shrink-0">
                      <div className="text-base font-semibold text-[#1A1918] tabular-nums">
                        ~{formatShortRp(sk.marketSizeEst30d)}/bln
                      </div>
                      <div className="text-[11px] font-semibold text-[#D44318]">
                        Skor Peluang {sk.opportunityScore}/100
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-5">
          {/* Quick Workflows */}
          <div className="ledger-card p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#1A1918]">Pintasan Alur Kerja</h2>
              <button
                type="button"
                onClick={() =>
                  openCopilotWithPrompt(
                    `Dari ${sessions.length} riset pasar dan ${projects.length} project produk yang tersimpan, peluang mana yang paling masuk akal dijalankan lebih dulu?`
                  )
                }
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D44318] hover:underline"
              >
                <Bot className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Tanya Copilot</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <Link href="/riset-produk" className="ledger-subcard p-3.5 hover:border-[#1A1918] space-y-1">
                <FolderKanban className="w-4 h-4 text-[#D44318]" aria-hidden="true" />
                <div className="font-bold text-[#1A1918]">Folder Riset Produk</div>
                <p className="text-[#52524C]">Generate judul SEO &amp; 5 USP dari keluhan kompetitor</p>
              </Link>
              <Link href="/riset-toko" className="ledger-subcard p-3.5 hover:border-[#1A1918] space-y-1">
                <Store className="w-4 h-4 text-[#D44318]" aria-hidden="true" />
                <div className="font-bold text-[#1A1918]">Audit Toko Kompetitor</div>
                <p className="text-[#52524C]">Cek omzet toko, rentang harga, &amp; kategori andalan</p>
              </Link>
              <Link href="/seller/competitor-lab" className="ledger-subcard p-3.5 hover:border-[#1A1918] space-y-1">
                <Microscope className="w-4 h-4 text-[#1A1918]" aria-hidden="true" />
                <div className="font-bold text-[#1A1918]">Bedah Margin &amp; Varian</div>
                <p className="text-[#52524C]">Simulasi HPP, Break-Even ROAS, &amp; keluhan varian</p>
              </Link>
              <Link href="/settings/api" className="ledger-subcard p-3.5 hover:border-[#1A1918] space-y-1">
                <KeyRound className="w-4 h-4 text-[#1A1918]" aria-hidden="true" />
                <div className="font-bold text-[#1A1918]">Diagnostik API</div>
                <p className="text-[#52524C]">Verifikasi status Gemini, Groq, Exa &amp; Magpie</p>
              </Link>
            </div>
          </div>

          {/* Buyer PDP Snapshot if available */}
          <div className="ledger-card p-6 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#1A1918]">Audit Pembeli Terakhir</h2>
              <BarChart3 className="w-4 h-4 text-[#52524C]" aria-hidden="true" />
            </div>
            {pdpAudit?.product ? (
              <div className="ledger-subcard p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <MarketplaceBadge marketplace={pdpAudit.marketplace} />
                  {pdpAudit.deal && (
                    <span className="text-xs font-bold text-[#D44318]">
                      {pdpAudit.deal.verdict} · {pdpAudit.deal.dealScore}/100
                    </span>
                  )}
                </div>
                <p className="text-sm font-semibold text-[#1A1918] line-clamp-2">
                  {pdpAudit.product.title}
                </p>
                <div className="text-base font-semibold text-[#1A1918] tabular-nums">
                  {formatRp(pdpAudit.product.price)}
                </div>
                <Link href="/assistant" className="inline-block text-xs font-semibold text-[#D44318] hover:underline">
                  Buka AI Concierge &amp; Bandingkan 4 Marketplace
                </Link>
              </div>
            ) : (
              <div className="ledger-subcard p-4 space-y-2 text-xs text-[#52524C]">
                <p>
                  Belum ada audit PDP yang dikirim dari ekstensi. Buka halaman produk Shopee, Tokopedia, Lazada, atau Blibli lalu klik &quot;Audit Deal &amp; Ulasan&quot;, atau langsung pakai AI Concierge Pembeli.
                </p>
                <Link href="/assistant" className="inline-block font-semibold text-[#1A1918] underline">
                  Masuk ke AI Concierge Pembeli
                </Link>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
