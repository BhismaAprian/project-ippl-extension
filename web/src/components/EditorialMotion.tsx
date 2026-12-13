'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { formatRp, formatShortRp } from '@/lib/market-analytics';

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(mq.matches);
    sync();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', sync);
      return () => mq.removeEventListener('change', sync);
    }
    return undefined;
  }, []);

  return reduced;
}

interface EditorialRevealProps {
  children: ReactNode;
  delayMs?: number;
  className?: string;
}

/**
 * Entrance bertahap ringan berbasis IntersectionObserver (420ms cubic-bezier(0.22, 1, 0.36, 1)).
 * Langsung tampil penuh tanpa gerak saat prefers-reduced-motion: reduce aktif.
 */
export function EditorialReveal({
  children,
  delayMs = 0,
  className = ''
}: EditorialRevealProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const reducedMotion = usePrefersReducedMotion();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (reducedMotion) {
      setVisible(true);
      return;
    }
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -24px 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [reducedMotion]);

  const shown = reducedMotion || visible;

  return (
    <div
      ref={ref}
      className={className}
      style={
        reducedMotion
          ? undefined
          : {
              opacity: shown ? 1 : 0,
              transform: shown ? 'translateY(0px)' : 'translateY(14px)',
              transitionProperty: 'opacity, transform',
              transitionDuration: '420ms',
              transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
              transitionDelay: `${delayMs}ms`
            }
      }
    >
      {children}
    </div>
  );
}

type MetricNumberFormat = 'int' | 'rp' | 'shortRp' | 'pct' | 'score';

interface AnimatedMetricNumberProps {
  value: number;
  format?: MetricNumberFormat;
  prefix?: string;
  suffix?: string;
  durationMs?: number;
  className?: string;
}

function formatMetricValue(val: number, format: MetricNumberFormat): string {
  const safe = Number.isFinite(val) ? Math.max(0, Math.round(val)) : 0;
  if (format === 'rp') return formatRp(safe);
  if (format === 'shortRp') return formatShortRp(safe);
  if (format === 'pct') return `${safe}%`;
  if (format === 'score') return `${safe}`;
  return safe.toLocaleString('id-ID');
}

/**
 * Animasi count-up halus menggunakan requestAnimationFrame (tabular-nums, font-weight 400).
 * Menghormati prefers-reduced-motion: reduce dengan langsung menampilkan angka akhir.
 */
export function AnimatedMetricNumber({
  value,
  format = 'int',
  prefix = '',
  suffix = '',
  durationMs = 520,
  className = ''
}: AnimatedMetricNumberProps) {
  const reducedMotion = usePrefersReducedMotion();
  const target = Number.isFinite(value) ? value : 0;
  const [displayValue, setDisplayValue] = useState<number>(target);
  const prevTargetRef = useRef<number>(target);

  useEffect(() => {
    if (reducedMotion || typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      prevTargetRef.current = target;
      setDisplayValue(target);
      return;
    }

    const from = prevTargetRef.current === target ? 0 : prevTargetRef.current;
    prevTargetRef.current = target;
    let rafId = 0;
    const startedAt = performance.now();

    const step = (now: number) => {
      const elapsed = now - startedAt;
      const progress = Math.min(1, elapsed / Math.max(120, durationMs));
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayValue(from + (target - from) * eased);
      if (progress < 1) {
        rafId = window.requestAnimationFrame(step);
      } else {
        setDisplayValue(target);
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [target, durationMs, reducedMotion]);

  return (
    <span className={`tabular-nums font-normal ${className}`}>
      {prefix}
      {formatMetricValue(reducedMotion ? target : displayValue, format)}
      {suffix}
    </span>
  );
}

interface AnimatedOpportunityArcProps {
  score: number;
  label?: string;
  sublabel?: string;
  size?: 'sm' | 'md';
}

/**
 * Busur gauge semi-lingkaran Skor Peluang (0-100) dengan transisi stroke-dashoffset halus.
 */
export function AnimatedOpportunityArc({
  score,
  label = 'Skor Peluang',
  sublabel = '/100',
  size = 'md'
}: AnimatedOpportunityArcProps) {
  const reducedMotion = usePrefersReducedMotion();
  const clamped = Math.max(0, Math.min(100, Math.round(score || 0)));
  const radius = 68;
  const circumference = Math.PI * radius;
  const targetOffset = circumference * (1 - clamped / 100);
  const [offset, setOffset] = useState<number>(reducedMotion ? targetOffset : circumference);

  useEffect(() => {
    if (reducedMotion) {
      setOffset(targetOffset);
      return;
    }
    const id = window.requestAnimationFrame(() => {
      setOffset(targetOffset);
    });
    return () => window.cancelAnimationFrame(id);
  }, [targetOffset, reducedMotion]);

  const strokeColor = clamped >= 70 ? '#D44318' : clamped >= 50 ? '#1A1918' : '#787871';
  const widthCls = size === 'sm' ? 'w-[144px]' : 'w-[172px]';

  return (
    <div className={`relative flex flex-col items-center shrink-0 ${widthCls}`}>
      <svg
        viewBox="0 0 168 96"
        className="w-full h-auto overflow-visible"
        role="img"
        aria-label={`${label}: ${clamped} dari 100`}
      >
        <path
          d="M 16 84 A 68 68 0 0 1 152 84"
          fill="none"
          stroke="#EAEAE4"
          strokeWidth="12"
          strokeLinecap="round"
        />
        <path
          d="M 16 84 A 68 68 0 0 1 152 84"
          fill="none"
          stroke={strokeColor}
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={reducedMotion ? targetOffset : offset}
          style={
            reducedMotion
              ? undefined
              : {
                  transition: 'stroke-dashoffset 680ms cubic-bezier(0.22, 1, 0.36, 1), stroke 260ms ease'
                }
          }
        />
      </svg>
      <div className="-mt-11 text-center">
        <div className="text-[28px] leading-none display-num text-[#1A1918]">
          <AnimatedMetricNumber value={clamped} format="score" />
          <span className="text-xs text-[#787871] font-medium">{sublabel}</span>
        </div>
        <div className="text-[11px] font-medium text-[#52524C] mt-1">{label}</div>
      </div>
    </div>
  );
}
