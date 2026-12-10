'use client';

import { useEffect, useMemo, useState } from 'react';
import { Package } from 'lucide-react';
import { getMarketplaceBrand } from '@/lib/marketplace-brand';

export function ProductThumbnail({
  storedImageUrl,
  imageUrl,
  title,
  marketplace,
  size = 'md',
  className = ''
}: {
  storedImageUrl?: string | null;
  imageUrl?: string | null;
  title: string;
  marketplace?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const candidates = useMemo(() => {
    const out: string[] = [];
    for (const raw of [storedImageUrl, imageUrl]) {
      const s = String(raw || '').trim();
      if (/^https?:\/\//i.test(s) && !out.includes(s)) {
        out.push(s);
      }
    }
    return out;
  }, [storedImageUrl, imageUrl]);

  const [idx, setIdx] = useState(0);

  useEffect(() => {
    setIdx(0);
  }, [storedImageUrl, imageUrl]);

  const brand = getMarketplaceBrand(marketplace || '');
  const sizeCls =
    size === 'sm'
      ? 'w-10 h-10 rounded-[10px]'
      : size === 'lg'
        ? 'w-20 h-20 rounded-[14px]'
        : 'w-14 h-14 rounded-[12px]';

  const activeSrc = candidates[idx] || null;
  const initials = String(title || 'SI')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('') || 'SI';

  if (!activeSrc) {
    return (
      <div
        aria-hidden="true"
        className={`${sizeCls} shrink-0 border flex flex-col items-center justify-center select-none ${className}`}
        style={{
          backgroundColor: brand.softBg,
          borderColor: brand.border,
          color: brand.softText
        }}
      >
        {size === 'sm' ? (
          <Package className="w-4 h-4" />
        ) : (
          <>
            <Package className="w-4 h-4 opacity-80" />
            <span className="text-[10px] font-bold mt-0.5 tracking-tight">{initials}</span>
          </>
        )}
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={activeSrc}
      alt={title || 'Foto produk'}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setIdx((prev) => prev + 1)}
      className={`${sizeCls} shrink-0 object-cover border border-[#E6E6E0] bg-[#F9F9F7] ${className}`}
    />
  );
}
