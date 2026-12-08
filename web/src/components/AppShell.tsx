'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BarChart3,
  Bot,
  FolderKanban,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Microscope,
  RefreshCw,
  ShoppingCart,
  Sparkles,
  Store,
  UserCircle,
  X
} from 'lucide-react';
import { useUserRole, type UserPersonaRole } from '@/components/RoleContext';
import { useWorkspace } from '@/components/WorkspaceContext';
import { GlobalCopilotDrawer } from '@/components/GlobalCopilotDrawer';
import { ProfitRoasModal } from '@/components/ProfitRoasModal';

interface NavSection {
  group: string;
  items: Array<{
    href: string;
    matchPrefix?: string[];
    label: string;
    icon: typeof LayoutDashboard;
    countKey?: 'sessions' | 'projects' | 'shops';
  }>;
}

const NAV_SECTIONS: NavSection[] = [
  {
    group: 'UNTUK PENJUAL',
    items: [
      { href: '/', label: 'Ringkasan', icon: LayoutDashboard },
      {
        href: '/riset-pasar',
        matchPrefix: ['/riset-pasar', '/seller/market-research'],
        label: 'Riset Pasar',
        icon: BarChart3,
        countKey: 'sessions'
      },
      { href: '/riset-produk', label: 'Riset Produk', icon: FolderKanban, countKey: 'projects' },
      { href: '/riset-toko', label: 'Riset Toko', icon: Store, countKey: 'shops' },
      { href: '/seller/competitor-lab', label: 'Hitung Margin & Kompetitor', icon: Microscope }
    ]
  },
  {
    group: 'UNTUK PEMBELI',
    items: [{ href: '/assistant', label: 'Cek Produk & Asisten Belanja', icon: ShoppingCart }]
  },
  {
    group: 'PENDUKUNG',
    items: [
      { href: '/insight-ai', label: 'Insight AI', icon: Sparkles },
      { href: '/settings/api', label: 'Pengaturan API', icon: KeyRound },
      { href: '/login', label: 'Akun', icon: UserCircle }
    ]
  }
];

function isNavActive(pathname: string, href: string, matchPrefix?: string[]): boolean {
  if (href === '/') return pathname === '/';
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
    setCopilotOpen
  } = useWorkspace();

  const navCounts = {
    sessions: sessions.length,
    projects: projects.length,
    shops: shops.length
  };

  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setMobileOpen(false);
        mobileBtnRef.current?.focus();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  function handleSwitchRole(nextRole: UserPersonaRole) {
    setRole(nextRole);
    if (nextRole === 'buyer' && !pathname.startsWith('/assistant')) {
      router.push('/assistant');
    } else if (nextRole === 'seller' && pathname.startsWith('/assistant')) {
      router.push('/riset-pasar');
    }
  }

  const sidebarContent = (
    <div className="flex flex-col h-full justify-between p-4 gap-6">
      <div className="space-y-6">
        <Link href="/" className="flex items-center gap-3 px-2 py-1">
          <span
            aria-hidden="true"
            className="w-9 h-9 rounded-[10px] bg-[#1A1918] text-white flex items-center justify-center font-bold text-sm shrink-0 relative"
          >
            SI
            <span className="w-2 h-2 rounded-full bg-[#D44318] absolute -top-0.5 -right-0.5 border border-white" />
          </span>
          <span className="min-w-0">
            <span className="block font-bold text-sm text-[#1A1918] tracking-tight truncate">
              Shopping Intelligence
            </span>
            <span className="block text-[11px] font-medium text-[#52524C]">
              Command Center v1.9
            </span>
          </span>
        </Link>

        <nav aria-label="Menu navigasi utama" className="space-y-5">
          {NAV_SECTIONS.map((section) => (
            <div key={section.group} className="space-y-1">
              <p className="px-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#52524C]">
                {section.group}
              </p>
              <ul className="space-y-0.5">
                {section.items.map((item) => {
                  const active = isNavActive(pathname, item.href, item.matchPrefix);
                  const Icon = item.icon;
                  const countVal = item.countKey ? navCounts[item.countKey] : null;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={active ? 'page' : undefined}
                        className={`min-h-[40px] flex items-center justify-between gap-2 px-3 py-2 rounded-[12px] text-[13px] font-medium transition-colors ${
                          active
                            ? 'bg-[#1A1918] text-white font-semibold'
                            : 'text-[#52524C] hover:bg-[#F4F4F2] hover:text-[#1A1918]'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {countVal !== null && (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold tabular-nums ${
                              active ? 'bg-white/20 text-white' : 'bg-[#EFEFEA] text-[#52524C]'
                            }`}
                          >
                            {countVal}
                          </span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
      </div>

      <div className="ledger-subcard p-3.5 space-y-2.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-[#1A1918]">Ekstensi Chrome</span>
          <span
            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${
              extensionStatus.connected
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-[#EAEAE4] text-[#52524C]'
            }`}
          >
            {extensionStatus.connected ? `Aktif v${extensionStatus.version || '1.9'}` : 'Mode Lokal'}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-[#1A1918]">Supabase Cloud</span>
          <span
            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${
              authUser && cloudSyncStatus === 'synced'
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-[#EAEAE4] text-[#52524C]'
            }`}
          >
            {authUser
              ? (cloudSyncStatus === 'syncing' ? 'Menyinkronkan…' : cloudSyncStatus === 'synced' ? 'Cloud Live' : 'Offline')
              : 'Mode Tamu'}
          </span>
        </div>
        <p className="text-[11px] text-[#52524C] leading-snug tabular-nums">
          {sessions.length} pasar · {projects.length} project · {shops.length} toko
        </p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F4F4F2] text-[#1A1918]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 border-r border-[#E6E6E0] bg-white sticky top-0 h-screen overflow-y-auto">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden flex bg-black/40"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileOpen(false);
          }}
        >
          <aside className="w-64 max-w-[85vw] bg-white h-full border-r border-[#E6E6E0] overflow-y-auto relative">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Tutup menu"
              className="absolute top-3 right-3 min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full border border-[#E6E6E0] bg-white text-[#1A1918]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-[#F4F4F2]/95 backdrop-blur-sm border-b border-[#E6E6E0]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                ref={mobileBtnRef}
                type="button"
                aria-expanded={mobileOpen}
                aria-label={mobileOpen ? 'Tutup menu samping' : 'Buka menu samping'}
                onClick={() => setMobileOpen((prev) => !prev)}
                className="lg:hidden min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full border border-[#E6E6E0] bg-white text-[#1A1918]"
              >
                <Menu className="w-5 h-5" aria-hidden="true" />
              </button>

              <div
                role="group"
                aria-label="Sakelar Peran"
                className="inline-flex items-center p-1 rounded-full border border-[#E6E6E0] bg-white gap-1"
              >
                <button
                  type="button"
                  aria-pressed={role === 'buyer'}
                  onClick={() => handleSwitchRole('buyer')}
                  className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                    role === 'buyer'
                      ? 'bg-[#1A1918] text-white'
                      : 'text-[#52524C] hover:text-[#1A1918]'
                  }`}
                >
                  <ShoppingCart className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Mode Pembeli</span>
                </button>
                <button
                  type="button"
                  aria-pressed={role === 'seller'}
                  onClick={() => handleSwitchRole('seller')}
                  className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                    role === 'seller'
                      ? 'bg-[#1A1918] text-white'
                      : 'text-[#52524C] hover:text-[#1A1918]'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${role === 'seller' ? 'bg-[#D44318]' : 'bg-[#787871]'}`}
                    aria-hidden="true"
                  />
                  <Store className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Mode Penjual</span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {authUser ? (
                <div className="flex items-center gap-1.5">
                  <span
                    className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold ${
                      cloudSyncStatus === 'synced'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-white border-[#E6E6E0] text-[#52524C]'
                    }`}
                  >
                    <span className="w-4 h-4 rounded-full bg-[#1A1918] text-white text-[9px] font-bold inline-flex items-center justify-center uppercase">
                      {(authUser.fullName || authUser.email || 'U').slice(0, 1)}
                    </span>
                    <span className="max-w-[110px] truncate">
                      {authUser.fullName || authUser.email}
                    </span>
                    <span className="text-[10px] font-medium opacity-80">
                      ·{' '}
                      {cloudSyncStatus === 'syncing'
                        ? 'Menyinkronkan…'
                        : cloudSyncStatus === 'synced'
                          ? 'Cloud Tersinkron'
                          : 'Mode Offline'}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void signOutCloud()}
                    aria-label="Keluar dari akun Google"
                    className="btn-secondary text-xs px-3 py-1.5 min-h-[40px]"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Keluar</span>
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  <span className="hidden md:inline-flex items-center px-2.5 py-1.5 rounded-full border border-[#E6E6E0] bg-white text-[11px] font-medium text-[#52524C]">
                    Mode Tamu (Lokal)
                  </span>
                  <Link
                    href={`/login?next=${encodeURIComponent(pathname || '/')}`}
                    className="btn-secondary text-xs px-3 py-1.5 min-h-[40px]"
                  >
                    <UserCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Masuk Google</span>
                  </Link>
                </div>
              )}

              <span className="hidden xl:inline-flex items-center px-3 py-1.5 rounded-full border border-[#E6E6E0] bg-white text-xs font-medium text-[#52524C] tabular-nums">
                {sessions.length} Keyword Tersimpan
              </span>

              <button
                type="button"
                onClick={() => void syncFromExtension()}
                disabled={isSyncing}
                aria-label="Sinkronkan ulang dari ekstensi Chrome"
                className="btn-secondary text-xs px-3.5 py-1.5 min-h-[40px]"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span className="hidden sm:inline">{isSyncing ? 'Menyinkronkan…' : 'Refresh'}</span>
              </button>

              <button
                type="button"
                onClick={() => setCopilotOpen(true)}
                className="btn-primary text-xs px-4 py-1.5 min-h-[40px]"
              >
                <Bot className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Tanya AI</span>
              </button>
            </div>
          </div>
        </header>

        <main id="main-content" className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
          {children}
        </main>

        <footer className="border-t border-[#E6E6E0] bg-white mt-10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-[#52524C]">
            <p className="font-semibold text-[#1A1918]">
              Shopping Intelligence · Command Center v1.9.0
            </p>
            <p>Asistif & transparan: validasi harga, riset pasar, dan margin dalam satu ruang kerja.</p>
          </div>
        </footer>
      </div>

      <GlobalCopilotDrawer />
      <ProfitRoasModal />
    </div>
  );
}
