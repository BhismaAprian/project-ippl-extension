'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, X } from 'lucide-react';
import { isDevAuthBypassEnabled } from '@/lib/supabase/client';

const NAV_ITEMS = [
  { href: '/assistant', label: 'AI Assistant' },
  { href: '/try-on', label: 'Try-On' },
  { href: '/watchlist', label: 'Watchlist' },
  { href: '/gear', label: 'My Gear' }
];

export function Navbar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const devBypass = isDevAuthBypassEnabled();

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

  return (
    <header className="sticky top-0 z-30 bg-cream border-b-2 border-black">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-3 shrink-0">
          <span
            aria-hidden="true"
            className="w-9 h-9 rounded-lg border-2 border-black bg-brutal-yellow flex items-center justify-center font-heading font-black text-base text-black"
          >
            SI
          </span>
          <span className="leading-tight">
            <span className="font-heading font-black text-base sm:text-lg tracking-tight block text-black">
              Shopping Intelligence
            </span>
            <span className="text-[11px] font-semibold text-slate-600 hidden sm:block">
              Web Command Center
            </span>
          </span>
        </Link>

        <nav aria-label="Navigasi utama" className="hidden md:flex items-center gap-1.5">
          {NAV_ITEMS.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`min-h-[40px] inline-flex items-center px-3.5 py-1.5 rounded-lg border-2 font-heading font-bold text-sm transition-colors ${
                  active
                    ? 'border-black bg-brutal-yellow text-black shadow-brutal-sm'
                    : 'border-transparent text-slateInk hover:border-black hover:bg-white'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          {devBypass && (
            <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-md border-2 border-black bg-[#F6F1E2] text-black text-[11px] font-heading font-extrabold uppercase">
              MODE UJI LOKAL
            </span>
          )}
          <Link
            href="/login"
            className="btn-secondary text-xs sm:text-sm px-3.5 py-1.5 min-h-[40px]"
          >
            Akun
          </Link>
          <button
            ref={triggerRef}
            type="button"
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-drawer"
            aria-label={mobileOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border-2 border-black bg-white text-black"
          >
            {mobileOpen ? <X className="w-5 h-5" aria-hidden="true" /> : <Menu className="w-5 h-5" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <nav
          id="mobile-nav-drawer"
          aria-label="Navigasi mobile"
          className="md:hidden border-t-2 border-black bg-[#F6F1E2] px-4 py-3 space-y-2"
        >
          {devBypass && (
            <div className="inline-flex items-center px-2.5 py-1 rounded-md border-2 border-black bg-brutal-yellow text-black text-[11px] font-heading font-extrabold uppercase">
              MODE UJI LOKAL
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            {NAV_ITEMS.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={`min-h-[44px] flex items-center justify-center px-3 py-2 rounded-lg border-2 border-black font-heading font-bold text-sm ${
                    active ? 'bg-brutal-yellow text-black' : 'bg-white text-slateInk'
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
