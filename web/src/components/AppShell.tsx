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
  { href: '/seller/competitor-lab', label: 'HPP & AI' },
  { href: '/assistant', label: 'Cek Pembeli' }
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
    signOutCloud,
    sessions,
    projects,
    shops,
    extensionStatus,
    isSyncing,
    syncFromExtension,
    setCopilotOpen,
    subscription,
    openUpgradeModal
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

  const secondaryActive = SECONDARY_NAV_GROUPS.some((g) =>
    g.items.some((item) => isNavActive(pathname, item.href))
  );

  const syncStatusLabel = authUser
    ? cloudSyncStatus === 'syncing'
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
    <div className="min-h-screen flex flex-col bg-[#F3F3F1] text-[#161615]">
      {/* Sticky Floating Top Pill Header */}
      <header className="sticky top-0 z-30 w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 pt-3 pb-1">
        <div className="flex items-center justify-between gap-3">
          {/* Left Brand Pill */}
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2.5 bg-white border border-[#E7E6E1] hover:border-[#161615] rounded-full pl-2 pr-4 py-1.5 shadow-[0_2px_10px_rgba(22,22,21,0.04)] transition-colors shrink-0 min-h-[44px]"
          >
            <img
              src="/logo.jpeg"
              alt="Logo Shopping Intelligence"
              width={28}
              height={28}
              fetchPriority="high"
              className="w-7 h-7 rounded-full object-cover shrink-0 border border-[#E7E6E1]"
            />
            <span className="font-semibold text-sm text-[#161615] tracking-tight whitespace-nowrap">
              Shopping Intelligence
            </span>
          </Link>

          {/* Center Floating Pill Nav Rail (Desktop) */}
          <nav
            aria-label="Menu navigasi utama"
            className="hidden lg:flex items-center gap-1 floating-shell-panel rounded-full p-1.5"
          >
            {PRIMARY_NAV_ITEMS.map((item) => {
              const active = isNavActive(pathname, item.href, item.matchPrefix);
              const countVal = item.countKey ? navCounts[item.countKey] : null;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-[13px] transition-colors whitespace-nowrap min-h-[38px] ${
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

            {/* Secondary Routes Dropdown */}
            <div ref={moreRef} className="relative">
              <button
                type="button"
                aria-expanded={moreOpen}
                aria-haspopup="menu"
                onClick={() => {
                  setMoreOpen((prev) => !prev);
                  setAccountOpen(false);
                }}
                className={`inline-flex items-center gap-1 px-3.5 py-2 rounded-full text-[13px] transition-colors whitespace-nowrap min-h-[38px] ${
                  secondaryActive
                    ? 'bg-[#161615] text-white font-semibold'
                    : 'text-[#52524C] hover:text-[#161615] hover:bg-[#F3F3F1] font-medium'
                }`}
              >
                <span>Lainnya</span>
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              </button>

              {moreOpen && (
                <div
                  role="menu"
                  aria-label="Menu navigasi tambahan"
                  className="absolute right-0 top-[calc(100%+8px)] w-72 floating-shell-panel rounded-[20px] p-2.5 space-y-3 z-40"
                >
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

          {/* Right Circular Utility Controls & Account Pill */}
          <div className="flex items-center gap-2 shrink-0">
            {subscription.isPro ? (
              <Link
                href="/pricing"
                className="hidden sm:inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#FFF8F5] border border-[#D44318]/35 text-[#D44318] text-[11px] font-bold hover:border-[#D44318] transition-colors"
              >
                <Crown className="w-3.5 h-3.5" aria-hidden="true" />
                <span>PRO</span>
              </Link>
            ) : (
              <Link
                href="/pricing"
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-[#E7E6E1] hover:border-[#D44318] text-[#161615] text-[11px] font-semibold min-h-[38px] transition-colors"
              >
                <span className="px-1.5 py-0.5 rounded bg-[#F4F4F2] text-[10px] font-bold text-[#52524C]">FREE</span>
                <span className="text-[#D44318]">Upgrade Pro</span>
              </Link>
            )}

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
              className="relative w-11 h-11 rounded-full bg-white border border-[#E7E6E1] hover:border-[#161615] inline-flex items-center justify-center text-[#161615] transition-colors"
            >
              <RefreshCw
                className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {extensionStatus.connected && (
                <span
                  aria-hidden="true"
                  className="w-2 h-2 rounded-full bg-[#00AA5B] absolute top-2 right-2 border border-white"
                />
              )}
            </button>

            <button
              type="button"
              onClick={() => setCopilotOpen(true)}
              aria-label="Buka asisten tanya jawab produk dan pasar"
              title="Tanya Asisten"
              className="w-11 h-11 rounded-full bg-white border border-[#E7E6E1] hover:border-[#161615] inline-flex items-center justify-center text-[#161615] transition-colors"
            >
              <MessageSquare className="w-4 h-4" aria-hidden="true" />
            </button>

            {/* Account & Cloud Status Pill + Popover */}
            <div ref={accountRef} className="relative">
              <button
                type="button"
                aria-expanded={accountOpen}
                aria-haspopup="dialog"
                onClick={() => {
                  setAccountOpen((prev) => !prev);
                  setMoreOpen(false);
                }}
                className="inline-flex items-center gap-2 bg-white border border-[#E7E6E1] hover:border-[#161615] rounded-full pl-1.5 pr-3 py-1.5 min-h-[44px] transition-colors"
              >
                <span className="w-7 h-7 rounded-full bg-[#161615] text-white text-xs font-semibold inline-flex items-center justify-center uppercase shrink-0">
                  {authUser ? (authUser.fullName || authUser.email || 'U').slice(0, 1) : 'T'}
                </span>
                <span className="hidden xl:block text-left min-w-0 leading-tight">
                  <span className="block text-xs font-semibold text-[#161615] max-w-[120px] truncate">
                    {authUser ? (authUser.fullName || authUser.email) : 'Mode Tamu (Lokal)'}
                  </span>
                  <span className="block text-[10px] text-[#52524C]">{syncStatusLabel}</span>
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-[#52524C]" aria-hidden="true" />
              </button>

              {accountOpen && (
                <div
                  role="dialog"
                  aria-label="Status akun, peran, dan sinkronisasi"
                  className="absolute right-0 top-[calc(100%+8px)] w-72 floating-shell-panel rounded-[20px] p-4 space-y-3.5 z-40 text-xs"
                >
                  <div className="space-y-1 pb-3 border-b border-[#E7E6E1]">
                    <div className="font-semibold text-[#161615]">
                      {authUser ? (authUser.fullName || authUser.email) : 'Mode Tamu (Lokal)'}
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[#52524C]">
                      <span>Supabase Cloud</span>
                      <span
                        className={`px-2 py-0.5 rounded-[8px] font-semibold ${
                          authUser && cloudSyncStatus === 'synced'
                            ? 'bg-[#EBF7EE] text-[#166534]'
                            : 'bg-[#F7F7F5] text-[#52524C]'
                        }`}
                      >
                        {syncStatusLabel}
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

            {/* Mobile Drawer Trigger */}
            <button
              ref={mobileBtnRef}
              type="button"
              aria-expanded={mobileOpen}
              aria-label={mobileOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
              onClick={() => setMobileOpen((prev) => !prev)}
              className="lg:hidden min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full border border-[#E7E6E1] bg-white text-[#161615]"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Navigation Sheet */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden flex justify-end p-3 bg-black/40"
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
                <span className="font-semibold text-sm text-[#161615]">Navigasi</span>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    mobileBtnRef.current?.focus();
                  }}
                  aria-label="Tutup menu navigasi"
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full border border-[#E7E6E1] bg-white text-[#161615]"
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
      <main id="main-content" className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6">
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
