'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  ChevronDown,
  Crown,
  History,
  KeyRound,
  LogOut,
  Menu,
  MessageSquare,
  RefreshCw,
  ShoppingCart,
  Store,
  TrendingUp,
  UserCircle,
  X
} from 'lucide-react';
import { useUserRole, type UserPersonaRole } from '@/components/RoleContext';
import { useWorkspace } from '@/components/WorkspaceContext';
import { GlobalCopilotDrawer } from '@/components/GlobalCopilotDrawer';
import { ProfitRoasModal } from '@/components/ProfitRoasModal';
import { AddToProjectModal } from '@/components/AddToProjectModal';
import { UpgradeProModal } from '@/components/UpgradeProModal';

interface TopNavItem {
  href: string;
  matchPrefix?: string[];
  label: string;
  countKey?: 'sessions' | 'projects' | 'shops';
  responsiveClass?: string;
}

const PRIMARY_NAV_ITEMS: TopNavItem[] = [
  { href: '/dashboard', label: 'Ringkasan' },
  {
    href: '/riset-pasar',
    matchPrefix: ['/riset-pasar', '/seller/market-research'],
    label: 'Riset Pasar',
    countKey: 'sessions'
  },
  { href: '/riset-produk', label: 'Riset Produk', countKey: 'projects' },
  { href: '/riset-toko', label: 'Riset Toko', countKey: 'shops' },
  { href: '/seller/competitor-lab', label: 'HPP & AI', responsiveClass: 'hidden xl:inline-flex' },
  { href: '/assistant', label: 'Cek Pembeli', responsiveClass: 'hidden 2xl:inline-flex' }
];

const SECONDARY_NAV_GROUPS = [
  {
    group: 'UNTUK PENJUAL',
    items: [
      {
        href: '/tren-historis',
        label: 'Tren Historis',
        description: 'Perbandingan snapshot kata kunci dan toko',
        icon: History
      },
      {
        href: '/insight-ai',
        label: 'Insight AI',
        description: 'Banding harga lintas 4 marketplace dan SEO',
        icon: TrendingUp
      }
    ]
  },
  {
    group: 'PENDUKUNG',
    items: [
      {
        href: '/pricing',
        label: 'Paket & Harga Pro',
        description: 'Bandingkan Free vs Pro dan uji Midtrans Sandbox',
        icon: Crown
      },
      {
        href: '/settings/api',
        label: 'Pengaturan API',
        description: 'Kunci AI dan diagnostik koneksi cloud',
        icon: KeyRound
      }
    ]
  }
];

function isNavActive(pathname: string, href: string, matchPrefix?: string[]): boolean {
  if (href === '/dashboard') return pathname === '/dashboard';
  if (matchPrefix && matchPrefix.length > 0) {
    return matchPrefix.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { role, setRole } = useUserRole();
  const {
    authUser,
    cloudSyncStatus,
    realtimeConnected,
    signOutCloud,
    sessions,
    projects,
    shops,
    extensionStatus,
    isSyncing,
    syncFromExtension,
    setCopilotOpen,
    subscription
  } = useWorkspace();

  const navCounts = {
    sessions: sessions.length,
    projects: projects.length,
    shops: shops.length
  };

  const [mobileOpen, setMobileOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);

  const mobileBtnRef = useRef<HTMLButtonElement | null>(null);
  const moreRef = useRef<HTMLDivElement | null>(null);
  const accountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMobileOpen(false);
    setMoreOpen(false);
    setAccountOpen(false);
  }, [pathname]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (mobileOpen) {
          setMobileOpen(false);
          mobileBtnRef.current?.focus();
        }
        setMoreOpen(false);
        setAccountOpen(false);
      }
    }
    function onPointerDown(e: MouseEvent) {
      const target = e.target as Node;
      if (moreOpen && moreRef.current && !moreRef.current.contains(target)) {
        setMoreOpen(false);
      }
      if (accountOpen && accountRef.current && !accountRef.current.contains(target)) {
        setAccountOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onPointerDown);
    };
  }, [mobileOpen, moreOpen, accountOpen]);

  function handleSwitchRole(nextRole: UserPersonaRole) {
    setRole(nextRole);
    setAccountOpen(false);
    if (nextRole === 'buyer' && !pathname.startsWith('/assistant')) {
      router.push('/assistant');
    } else if (nextRole === 'seller' && pathname.startsWith('/assistant')) {
      router.push('/riset-pasar');
    }
  }

  const secondaryActive =
    SECONDARY_NAV_GROUPS.some((g) => g.items.some((item) => isNavActive(pathname, item.href))) ||
    isNavActive(pathname, '/seller/competitor-lab') ||
    isNavActive(pathname, '/assistant');

  const activePageTitle =
    PRIMARY_NAV_ITEMS.find((it) => isNavActive(pathname, it.href, it.matchPrefix))?.label ||
    SECONDARY_NAV_GROUPS.flatMap((g) => g.items).find((it) => isNavActive(pathname, it.href))?.label ||
    'Shopping Intelligence';

  const isCloudLive = Boolean(authUser && realtimeConnected);
  const syncStatusLabel = authUser
    ? isCloudLive
      ? 'Cloud Live'
      : cloudSyncStatus === 'syncing'
        ? 'Menyinkronkan...'
        : cloudSyncStatus === 'synced'
          ? 'Cloud Tersinkron'
          : 'Mode Offline'
    : 'Mode Tamu (Lokal)';

  const isPublicRoute = pathname === '/' || pathname === '/privacy';
  if (isPublicRoute) {
    return (
      <div className="min-h-screen flex flex-col bg-[#F4F4F2] text-[#1A1918]">
        <main id="main-content" className="flex-1 w-full">
          {children}
        </main>
        <UpgradeProModal />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F3F3F1] text-[#161615] overflow-x-hidden">
      {/* Sticky Floating Top Header: 3 Zona Flex Independen (Bebas Tabrakan di 375px - 1920px) */}
      <header className="sticky top-0 z-30 w-full max-w-[1360px] mx-auto px-3 sm:px-6 lg:px-8 pt-3 pb-1.5">
        <div className="flex items-center justify-between gap-3 w-full">
          {/* ZONA KIRI (shrink-0): Tombol Menu Mobile + Pil Brand */}
          <div className="shrink-0 flex items-center gap-2 min-w-0">
            <button
              ref={mobileBtnRef}
              type="button"
              aria-expanded={mobileOpen}
              aria-label={mobileOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
              onClick={() => setMobileOpen((prev) => !prev)}
              className="lg:hidden h-10 w-10 shrink-0 inline-flex items-center justify-center rounded-full border border-[#E6E6E0] bg-white text-[#161615] hover:border-[#161615] transition-colors"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>

            <Link
              href="/dashboard"
              aria-label="Shopping Intelligence"
              title="Shopping Intelligence"
              className="inline-flex items-center gap-2 bg-white border border-[#E6E6E0] hover:border-[#161615] rounded-full pl-1.5 pr-3 py-1.5 shadow-[0_2px_10px_rgba(22,22,21,0.04)] transition-colors shrink-0 min-h-[40px]"
            >
              <img
                src="/logo.jpeg"
                alt="Logo Shopping Intelligence"
                width={28}
                height={28}
                fetchPriority="high"
                className="w-7 h-7 rounded-full object-cover shrink-0 border border-[#E6E6E0]"
              />
              <span className="hidden sm:inline font-semibold text-[13px] text-[#161615] tracking-tight whitespace-nowrap">
                Shopping Intelligence
              </span>
            </Link>

            <span className="lg:hidden truncate max-w-[120px] sm:max-w-[180px] text-xs font-semibold text-[#52524C]">
              {activePageTitle}
            </span>
          </div>

          {/* ZONA TENGAH (min-w-0 flex-1 flex items-center justify-center): Pil Navigasi Utama */}
          <div className="hidden lg:flex min-w-0 flex-1 items-center justify-center">
            <nav
              aria-label="Menu navigasi utama"
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-full bg-white border border-[#E6E6E0] shadow-[0_2px_10px_rgba(22,22,21,0.04)]"
            >
              {PRIMARY_NAV_ITEMS.map((item) => {
                const active = isNavActive(pathname, item.href, item.matchPrefix);
                const countVal = item.countKey ? navCounts[item.countKey] : null;
                const displayCls = item.responsiveClass || 'inline-flex';
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={`${displayCls} shrink-0 whitespace-nowrap items-center gap-1 px-3 py-1.5 rounded-full text-[12.5px] transition-colors min-h-[34px] ${
                      active
                        ? 'bg-[#161615] text-white font-semibold'
                        : 'text-[#52524C] hover:text-[#161615] hover:bg-[#F3F3F1] font-medium'
                    }`}
                  >
                    <span>{item.label}</span>
                    {countVal !== null && countVal > 0 && (
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold tabular-nums ${
                          active ? 'bg-white/20 text-white' : 'bg-[#EAEAE4] text-[#52524C]'
                        }`}
                      >
                        {countVal}
                      </span>
                    )}
                  </Link>
                );
              })}

              {/* Dropdown Lainnya di dalam pil navigasi tengah dengan jarak gap-1 */}
              <div ref={moreRef} className="relative shrink-0">
                <button
                  type="button"
                  aria-expanded={moreOpen}
                  aria-haspopup="menu"
                  onClick={() => {
                    setMoreOpen((prev) => !prev);
                    setAccountOpen(false);
                  }}
                  className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[12.5px] transition-colors min-h-[34px] ${
                    secondaryActive && !isNavActive(pathname, '/dashboard')
                      ? 'bg-[#161615] text-white font-semibold'
                      : 'text-[#52524C] hover:text-[#161615] hover:bg-[#F3F3F1] font-medium'
                  }`}
                >
                  <span>Lainnya</span>
                  <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                </button>

                {moreOpen && (
                  <div
                    role="menu"
                    aria-label="Menu navigasi tambahan"
                    className="absolute right-0 top-[calc(100%+8px)] w-72 floating-shell-panel rounded-[20px] p-2.5 space-y-3 z-50"
                  >
                    {/* Item overflow otomatis pada layar 1024px - 1535px */}
                    <div className="space-y-1 2xl:hidden pb-2 border-b border-[#E6E6E0]">
                      <p className="px-2.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#787871]">
                        FITUR UTAMA
                      </p>
                      <Link
                        role="menuitem"
                        href="/seller/competitor-lab"
                        className={`xl:hidden flex items-start gap-2.5 px-3 py-2 rounded-[12px] transition-colors ${
                          isNavActive(pathname, '/seller/competitor-lab')
                            ? 'bg-[#161615] text-white'
                            : 'text-[#161615] hover:bg-[#F7F7F5]'
                        }`}
                      >
                        <Store className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                        <span className="min-w-0">
                          <span className="block text-xs font-semibold">HPP &amp; AI</span>
                          <span className="block text-[11px] opacity-80">Simulasi margin, ROAS &amp; audit ulasan</span>
                        </span>
                      </Link>
                      <Link
                        role="menuitem"
                        href="/assistant"
                        className={`flex items-start gap-2.5 px-3 py-2 rounded-[12px] transition-colors ${
                          isNavActive(pathname, '/assistant')
                            ? 'bg-[#161615] text-white'
                            : 'text-[#161615] hover:bg-[#F7F7F5]'
                        }`}
                      >
                        <ShoppingCart className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                        <span className="min-w-0">
                          <span className="block text-xs font-semibold">Cek Pembeli</span>
                          <span className="block text-[11px] opacity-80">Bandingkan 4 marketplace &amp; bundler AI</span>
                        </span>
                      </Link>
                    </div>

                    {SECONDARY_NAV_GROUPS.map((grp) => (
                      <div key={grp.group} className="space-y-1">
                        <p className="px-2.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#787871]">
                          {grp.group}
                        </p>
                        {grp.items.map((sub) => {
                          const SubIcon = sub.icon;
                          const subActive = isNavActive(pathname, sub.href);
                          return (
                            <Link
                              key={sub.href}
                              role="menuitem"
                              href={sub.href}
                              aria-current={subActive ? 'page' : undefined}
                              className={`flex items-start gap-2.5 px-3 py-2 rounded-[12px] transition-colors ${
                                subActive
                                  ? 'bg-[#161615] text-white'
                                  : 'text-[#161615] hover:bg-[#F7F7F5]'
                              }`}
                            >
                              <SubIcon className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                              <span className="min-w-0">
                                <span className="block text-xs font-semibold">{sub.label}</span>
                                <span
                                  className={`block text-[11px] leading-snug ${
                                    subActive ? 'text-[#E7E6E1]' : 'text-[#52524C]'
                                  }`}
                                >
                                  {sub.description}
                                </span>
                              </span>
                            </Link>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </nav>
          </div>

          {/* ZONA KANAN (shrink-0 flex items-center gap-2): Kontainer Independen Widget Status & Aksi */}
          <div className="shrink-0 flex items-center gap-1.5 sm:gap-2">
            {/* Lencana Tier PRO / FREE independen di Zona Kanan */}
            {subscription.isPro ? (
              <Link
                href="/pricing"
                className="shrink-0 whitespace-nowrap inline-flex items-center gap-1 px-2.5 py-1.5 h-9 rounded-full bg-[#FFF8F5] border border-[#D44318]/35 text-[#D44318] text-[11px] font-bold hover:border-[#D44318] transition-colors"
              >
                <Crown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>PRO</span>
              </Link>
            ) : (
              <Link
                href="/pricing"
                className="shrink-0 whitespace-nowrap hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 h-9 rounded-full bg-white border border-[#E6E6E0] hover:border-[#D44318] text-[#161615] text-[11px] font-semibold transition-colors"
              >
                <span className="px-1.5 py-0.5 rounded bg-[#F4F4F2] text-[10px] font-bold text-[#52524C]">FREE</span>
                <span className="hidden 2xl:inline text-[#D44318]">Upgrade Pro</span>
              </Link>
            )}

            {/* Tombol Refresh / Sinkron */}
            <button
              type="button"
              onClick={() => void syncFromExtension()}
              disabled={isSyncing}
              aria-label="Sinkronkan ulang dari ekstensi Chrome"
              title={
                extensionStatus.connected
                  ? `Ekstensi aktif v${extensionStatus.version || '1.12'}`
                  : 'Sinkronkan ulang ekstensi Chrome'
              }
              className="relative h-9 w-9 shrink-0 rounded-full bg-white border border-[#E6E6E0] hover:border-[#161615] inline-flex items-center justify-center text-[#161615] transition-colors"
            >
              <RefreshCw
                className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {extensionStatus.connected && (
                <span
                  aria-hidden="true"
                  className="w-2 h-2 rounded-full bg-[#00AA5B] absolute top-1 right-1 border border-white"
                />
              )}
            </button>

            {/* Tombol Utama Tanya AI */}
            <button
              type="button"
              onClick={() => setCopilotOpen(true)}
              aria-label="Buka asisten tanya jawab produk dan pasar"
              title="Tanya AI"
              className="shrink-0 whitespace-nowrap inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-full bg-[#161615] text-white hover:bg-[#2F2F2C] text-xs font-semibold transition-colors"
            >
              <MessageSquare className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Tanya AI</span>
            </button>

            {/* Menu Profil Akun Google */}
            <div ref={accountRef} className="relative shrink-0">
              <button
                type="button"
                aria-expanded={accountOpen}
                aria-haspopup="dialog"
                title={authUser ? (authUser.fullName || authUser.email) : 'Mode Tamu (Lokal)'}
                onClick={() => {
                  setAccountOpen((prev) => !prev);
                  setMoreOpen(false);
                }}
                className="shrink-0 inline-flex items-center gap-1.5 bg-white border border-[#E6E6E0] hover:border-[#161615] rounded-full pl-1 pr-2 py-1 h-9 transition-colors"
              >
                <span className="relative w-7 h-7 rounded-full bg-[#161615] text-white text-xs font-semibold inline-flex items-center justify-center uppercase shrink-0">
                  {authUser ? (authUser.fullName || authUser.email || 'U').slice(0, 1) : 'T'}
                  {isCloudLive && (
                    <span
                      aria-hidden="true"
                      className="w-2 h-2 rounded-full bg-[#00AA5B] absolute -bottom-0.5 -right-0.5 border border-white"
                    />
                  )}
                </span>
                <span className="hidden 2xl:block text-left min-w-0 leading-tight">
                  <span className="block text-xs font-semibold text-[#161615] max-w-[130px] truncate">
                    {authUser ? (authUser.fullName || authUser.email) : 'Mode Tamu'}
                  </span>
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-[#52524C] shrink-0" aria-hidden="true" />
              </button>

              {accountOpen && (
                <div
                  role="dialog"
                  aria-label="Status akun, peran, dan sinkronisasi"
                  className="absolute right-0 top-[calc(100%+8px)] w-72 max-w-[calc(100vw-24px)] floating-shell-panel rounded-[20px] p-4 space-y-3.5 z-50 text-xs"
                >
                  <div className="space-y-1 pb-3 border-b border-[#E7E6E1]">
                    <div className="font-semibold text-[#161615] truncate">
                      {authUser ? (authUser.fullName || authUser.email) : 'Mode Tamu (Lokal)'}
                    </div>
                    {authUser?.fullName && authUser?.email && (
                      <div className="text-[11px] text-[#52524C] truncate">{authUser.email}</div>
                    )}
                    <div className="flex items-center justify-between text-[11px] text-[#52524C]">
                      <span>Supabase Cloud</span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[8px] font-semibold ${
                          isCloudLive || (authUser && cloudSyncStatus === 'synced')
                            ? 'bg-[#EBF7EE] text-[#166534]'
                            : 'bg-[#F7F7F5] text-[#52524C]'
                        }`}
                      >
                        {isCloudLive && (
                          <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-[#00AA5B]" />
                        )}
                        <span>{syncStatusLabel}</span>
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[#52524C]">
                      <span>Ekstensi Chrome</span>
                      <span className="font-semibold text-[#161615]">
                        {extensionStatus.connected ? `Aktif v${extensionStatus.version || '1.12'}` : 'Mode Lokal'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[#52524C]">
                      <span>Paket Aktif</span>
                      {subscription.isPro ? (
                        <Link
                          href="/pricing"
                          onClick={() => setAccountOpen(false)}
                          className="px-2 py-0.5 rounded-[8px] font-bold bg-[#FFF8F5] text-[#D44318] hover:underline"
                        >
                          PRO
                        </Link>
                      ) : (
                        <Link
                          href="/pricing"
                          onClick={() => setAccountOpen(false)}
                          className="font-semibold text-[#D44318] hover:underline"
                        >
                          FREE · Upgrade ke Pro
                        </Link>
                      )}
                    </div>
                  </div>

                  {/* Role Toggle */}
                  <div className="space-y-1.5">
                    <span className="block text-[10px] font-semibold uppercase tracking-[0.06em] text-[#787871]">
                      Fokus Ruang Kerja
                    </span>
                    <div
                      role="group"
                      aria-label="Sakelar Peran"
                      className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[#F7F7F5] border border-[#E7E6E1]"
                    >
                      <button
                        type="button"
                        aria-pressed={role === 'seller'}
                        onClick={() => handleSwitchRole('seller')}
                        className={`min-h-[34px] inline-flex items-center justify-center gap-1 rounded-full text-[11px] font-semibold transition-colors ${
                          role === 'seller' ? 'bg-[#161615] text-white' : 'text-[#52524C] hover:text-[#161615]'
                        }`}
                      >
                        <Store className="w-3 h-3" aria-hidden="true" />
                        <span>Mode Penjual</span>
                      </button>
                      <button
                        type="button"
                        aria-pressed={role === 'buyer'}
                        onClick={() => handleSwitchRole('buyer')}
                        className={`min-h-[34px] inline-flex items-center justify-center gap-1 rounded-full text-[11px] font-semibold transition-colors ${
                          role === 'buyer' ? 'bg-[#161615] text-white' : 'text-[#52524C] hover:text-[#161615]'
                        }`}
                      >
                        <ShoppingCart className="w-3 h-3" aria-hidden="true" />
                        <span>Mode Pembeli</span>
                      </button>
                    </div>
                  </div>

                  {/* Auth Actions */}
                  <div className="pt-2 border-t border-[#E7E6E1] flex items-center justify-between gap-2">
                    {authUser ? (
                      <button
                        type="button"
                        onClick={() => void signOutCloud()}
                        aria-label="Keluar dari akun Google"
                        className="btn-secondary w-full text-xs min-h-[38px]"
                      >
                        <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Keluar</span>
                      </button>
                    ) : (
                      <Link
                        href={`/login?next=${encodeURIComponent(pathname || '/dashboard')}`}
                        className="btn-primary w-full text-xs min-h-[38px]"
                      >
                        <UserCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Masuk Google</span>
                      </Link>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Mobile & Tablet Slide-Over Navigation Drawer (< 1024px) */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex justify-start p-3 bg-black/40 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setMobileOpen(false);
              mobileBtnRef.current?.focus();
            }
          }}
        >
          <nav
            aria-label="Navigasi seluler"
            className="w-[300px] max-w-[88vw] floating-shell-panel rounded-[22px] h-full overflow-y-auto p-4 flex flex-col justify-between gap-4"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E7E6E1]">
                <div className="flex items-center gap-2 min-w-0">
                  <img
                    src="/logo.jpeg"
                    alt="Logo Shopping Intelligence"
                    width={24}
                    height={24}
                    className="w-6 h-6 rounded-full object-cover shrink-0 border border-[#E7E6E1]"
                  />
                  <span className="font-semibold text-sm text-[#161615] truncate">Shopping Intelligence</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    mobileBtnRef.current?.focus();
                  }}
                  aria-label="Tutup menu navigasi"
                  className="min-h-[40px] min-w-[40px] shrink-0 inline-flex items-center justify-center rounded-full border border-[#E7E6E1] bg-white text-[#161615]"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="space-y-1">
                <p className="px-2 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#787871]">
                  UNTUK PENJUAL
                </p>
                {PRIMARY_NAV_ITEMS.map((item) => {
                  const active = isNavActive(pathname, item.href, item.matchPrefix);
                  const countVal = item.countKey ? navCounts[item.countKey] : null;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? 'page' : undefined}
                      className={`flex items-center justify-between px-3.5 py-2.5 rounded-[12px] text-sm font-semibold min-h-[44px] ${
                        active ? 'bg-[#161615] text-white' : 'text-[#52524C] hover:bg-[#F7F7F5] hover:text-[#161615]'
                      }`}
                    >
                      <span>{item.label}</span>
                      {countVal !== null && (
                        <span className="text-xs tabular-nums opacity-80">{countVal}</span>
                      )}
                    </Link>
                  );
                })}
              </div>

              {SECONDARY_NAV_GROUPS.map((grp) => (
                <div key={grp.group} className="space-y-1 pt-2 border-t border-[#E7E6E1]">
                  <p className="px-2 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#787871]">
                    {grp.group}
                  </p>
                  {grp.items.map((sub) => {
                    const active = isNavActive(pathname, sub.href);
                    return (
                      <Link
                        key={sub.href}
                        href={sub.href}
                        aria-current={active ? 'page' : undefined}
                        className={`flex items-center justify-between px-3.5 py-2.5 rounded-[12px] text-sm font-semibold min-h-[44px] ${
                          active ? 'bg-[#161615] text-white' : 'text-[#52524C] hover:bg-[#F7F7F5] hover:text-[#161615]'
                        }`}
                      >
                        <span>{sub.label}</span>
                      </Link>
                    );
                  })}
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-[#E7E6E1] text-xs space-y-2">
              <div className="flex items-center justify-between px-2 py-1 text-[11px] text-[#52524C]">
                <span>Status Cloud</span>
                <span className="font-semibold text-[#161615]">{syncStatusLabel}</span>
              </div>
              {authUser ? (
                <button
                  type="button"
                  onClick={() => void signOutCloud()}
                  className="btn-secondary w-full text-xs min-h-[44px]"
                >
                  <LogOut className="w-4 h-4" aria-hidden="true" />
                  <span>Keluar</span>
                </button>
              ) : (
                <Link
                  href={`/login?next=${encodeURIComponent(pathname || '/dashboard')}`}
                  className="btn-primary w-full text-xs min-h-[44px]"
                >
                  <UserCircle className="w-4 h-4" aria-hidden="true" />
                  <span>Masuk Google</span>
                </Link>
              )}
            </div>
          </nav>
        </div>
      )}

      {/* Main Content */}
      <main id="main-content" className="min-w-0 flex-1 overflow-x-hidden w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6">
        {children}
      </main>

      {/* Clean Matte Footer */}
      <footer className="border-t border-[#E7E6E1] bg-white mt-8">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-[#52524C]">
          <p className="font-semibold text-[#161615]">Shopping Intelligence · v1.13.0</p>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/" className="hover:text-[#161615] transition-colors">Beranda</Link>
            <Link href="/privacy" className="hover:text-[#161615] transition-colors">Kebijakan Privasi</Link>
            <span>Validasi harga, riset pasar, dan margin berbasis bukti nyata.</span>
          </div>
        </div>
      </footer>

      <GlobalCopilotDrawer />
      <ProfitRoasModal />
      <AddToProjectModal />
      <UpgradeProModal />
    </div>
  );
}
