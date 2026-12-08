'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Menu, ShoppingCart, Store, X } from 'lucide-react';
import { isDevAuthBypassEnabled } from '@/lib/supabase/client';
import { useUserRole, type UserPersonaRole } from '@/components/RoleContext';

const SELLER_NAV = [
  { href: '/seller/market-research', label: 'Riset Pasar' },
  { href: '/seller/competitor-lab', label: 'Bedah Kompetitor & Margin' }
];

const BUYER_NAV = [{ href: '/assistant', label: 'AI Concierge & Bundler' }];

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { role, setRole } = useUserRole();
  const [mobileOpen, setMobileOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const devBypass = isDevAuthBypassEnabled();

  const navItems = role === 'seller' ? SELLER_NAV : BUYER_NAV;

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setMobileOpen(false);
        triggerRef.current?.focus();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  function handleSwitchRole(nextRole: UserPersonaRole) {
    setRole(nextRole);
    if (nextRole === 'seller' && !pathname.startsWith('/seller')) {
      router.push('/seller/market-research');
    } else if (nextRole === 'buyer' && !pathname.startsWith('/assistant')) {
      router.push('/assistant');
    }
  }

  return (
    <header className="sticky top-0 z-30 bg-[#F4F4F2] border-b border-[#E6E6E0]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <Link href="/" className="flex items-center gap-2.5 shrink-0">
          <span
            aria-hidden="true"
            className="w-9 h-9 rounded-[10px] bg-[#D44318] flex items-center justify-center font-bold text-sm text-white"
          >
            SI
          </span>
          <span className="leading-tight">
            <span className="font-bold text-base tracking-tight block text-[#1A1918]">
              Shopping Intelligence
            </span>
            <span className="text-[11px] font-medium text-[#52524C] hidden lg:block">
              Command Center v1.4
            </span>
          </span>
        </Link>

        <div
          role="group"
          aria-label="Sakelar Peran Global"
          className="hidden sm:inline-flex items-center p-1 rounded-full border border-[#E6E6E0] bg-white gap-1"
        >
          <button
            type="button"
            aria-pressed={role === 'buyer'}
            onClick={() => handleSwitchRole('buyer')}
            className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-semibold text-xs transition-colors ${
              role === 'buyer' ? 'bg-[#1A1918] text-white' : 'text-[#52524C] hover:text-[#1A1918]'
            }`}
          >
            <ShoppingCart className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Mode Pembeli</span>
          </button>
          <button
            type="button"
            aria-pressed={role === 'seller'}
            onClick={() => handleSwitchRole('seller')}
            className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-semibold text-xs transition-colors ${
              role === 'seller' ? 'bg-[#D44318] text-white' : 'text-[#52524C] hover:text-[#1A1918]'
            }`}
          >
            <Store className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Mode Penjual</span>
          </button>
        </div>

        <nav aria-label="Navigasi utama" className="hidden md:flex items-center gap-1.5">
          {navItems.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`min-h-[40px] inline-flex items-center px-3.5 py-1.5 rounded-full text-sm font-medium transition-colors ${
                  active ? 'bg-[#1A1918] text-white' : 'text-[#52524C] hover:bg-white hover:text-[#1A1918]'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          {devBypass && (
            <span className="hidden xl:inline-flex items-center px-2.5 py-1 rounded-full border border-[#E6E6E0] bg-white text-[#1A1918] text-[11px] font-semibold">
              MODE UJI LOKAL
            </span>
          )}
          <Link href="/login" className="btn-secondary text-xs sm:text-sm px-3.5 py-1.5 min-h-[40px]">
            Akun
          </Link>
          <button
            ref={triggerRef}
            type="button"
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-drawer"
            aria-label={mobileOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full border border-[#E6E6E0] bg-white text-[#1A1918]"
          >
            {mobileOpen ? <X className="w-5 h-5" aria-hidden="true" /> : <Menu className="w-5 h-5" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <nav
          id="mobile-nav-drawer"
          aria-label="Navigasi mobile"
          className="md:hidden border-t border-[#E6E6E0] bg-white px-4 py-3 space-y-3"
        >
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleSwitchRole('buyer')}
              className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-full border border-[#E6E6E0] font-semibold text-xs ${
                role === 'buyer' ? 'bg-[#1A1918] text-white' : 'bg-[#F9F9F7] text-[#1A1918]'
              }`}
            >
              <ShoppingCart className="w-4 h-4" aria-hidden="true" />
              <span>Mode Pembeli</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchRole('seller')}
              className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-full border border-[#E6E6E0] font-semibold text-xs ${
                role === 'seller' ? 'bg-[#D44318] text-white' : 'bg-[#F9F9F7] text-[#1A1918]'
              }`}
            >
              <Store className="w-4 h-4" aria-hidden="true" />
              <span>Mode Penjual</span>
            </button>
          </div>
          <div className="flex flex-col gap-2">
            {navItems.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={`min-h-[44px] flex items-center justify-center px-3 py-2 rounded-full border border-[#E6E6E0] font-semibold text-sm ${
                    active ? 'bg-[#1A1918] text-white' : 'bg-white text-[#1A1918]'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
        </nav>
      )}
    </header>
  );
}
