'use client';

import { useEffect, useState, type ReactNode } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';

import { MARKETPLACE_BRANDS, type MarketplaceBrandKey } from '@/lib/marketplace-brand';

export interface MarketplaceSliceItem {
  key: 'shopee' | 'tokopedia' | 'lazada' | 'blibli';
  label: string;
  count: number;
  revenueIdr?: number;
}

const SLICE_COLORS: Record<MarketplaceSliceItem['key'], string> = {
  shopee: MARKETPLACE_BRANDS.shopee.solidBg,
  tokopedia: MARKETPLACE_BRANDS.tokopedia.solidBg,
  lazada: MARKETPLACE_BRANDS.lazada.solidBg,
  blibli: MARKETPLACE_BRANDS.blibli.solidBg
};

export function MarketplaceSemiDonut({
  items,
  totalLabel = 'Total Produk',
  subtitle = 'Sebaran produk tersimpan di 4 marketplace'
}: {
  items: MarketplaceSliceItem[];
  totalLabel?: string;
  subtitle?: string;
}) {
  const total = items.reduce((acc, it) => acc + Math.max(0, it.count), 0);
  const cx = 110;
  const cy = 104;
  const radius = 82;
  const circumference = Math.PI * radius;

  let cumulativeOffset = 0;
  const segments = items.map((it) => {
    const frac = total > 0 ? Math.max(0, it.count) / total : 0;
    const len = frac * circumference;
    const seg = {
      ...it,
      pct: total > 0 ? Math.round(frac * 100) : 0,
      color: SLICE_COLORS[it.key],
      dashArray: `${Math.max(0, len - 2)} ${circumference}`,
      dashOffset: -cumulativeOffset
    };
    cumulativeOffset += len;
    return seg;
  });

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-bold text-[#1A1918]">Pangsa Marketplace</h2>
        <p className="text-xs text-[#52524C] mt-0.5">{subtitle}</p>
      </div>

      <div className="relative flex flex-col items-center justify-center pt-1">
        <svg viewBox="0 0 220 120" className="w-full max-w-[230px] overflow-visible" aria-hidden="true">
          <path
            d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
            fill="none"
            stroke="#EAEAE4"
            strokeWidth="22"
            strokeLinecap="round"
          />
          {total > 0 &&
            segments.map((seg) =>
              seg.count > 0 ? (
                <path
                  key={seg.key}
                  d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="22"
                  strokeDasharray={seg.dashArray}
                  strokeDashoffset={seg.dashOffset}
                />
              ) : null
            )}
        </svg>

        <div className="text-center -mt-12 space-y-0.5">
          <div className="text-3xl leading-none display-num text-[#1A1918]">
            {total.toLocaleString('id-ID')}
          </div>
          <div className="text-xs font-medium text-[#52524C]">{totalLabel}</div>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2.5 pt-2">
        {segments.map((seg) => (
          <div
            key={seg.key}
            className="ledger-subcard px-3 py-2.5 flex flex-col items-start gap-1"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#52524C]">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: seg.color }}
                aria-hidden="true"
              />
              <span>{seg.label}</span>
            </div>
            <div className="text-sm font-bold text-[#1A1918] tabular-nums">
              {seg.pct}% <span className="font-normal text-[#52524C]">({seg.count})</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export interface StripedBarEntry {
  key: string;
  label: string;
  pct: number;
  valueText: string;
  variant?: 'vermilion' | 'carbon' | 'muted' | MarketplaceBrandKey;
}

export function StripedProgressList({ entries }: { entries: StripedBarEntry[] }) {
  return (
    <div className="space-y-3">
      {entries.map((item) => {
        const clamped = Math.max(0, Math.min(100, Math.round(item.pct)));
        const brandMatch =
          item.variant === 'shopee' ||
          item.variant === 'tokopedia' ||
          item.variant === 'lazada' ||
          item.variant === 'blibli'
            ? MARKETPLACE_BRANDS[item.variant]
            : null;
        const accentColor = brandMatch
          ? brandMatch.solidBg
          : item.variant === 'vermilion'
            ? '#D44318'
            : item.variant === 'muted'
              ? '#8B8B84'
              : '#1A1918';
        const fillClass = brandMatch
          ? ''
          : item.variant === 'vermilion'
            ? 'hatch-vermilion'
            : item.variant === 'muted'
              ? 'bg-[#8B8B84]'
              : 'hatch-carbon';

        return (
          <div key={item.key} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-semibold text-[#1A1918]">
                <span
                  className="w-[3px] h-3.5 rounded-full shrink-0"
                  style={{ backgroundColor: accentColor }}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </div>
              <span className="font-bold text-[#1A1918] tabular-nums">{clamped}%</span>
            </div>
            <div className="h-3 w-full rounded-[6px] overflow-hidden hatch-neutral border border-[#E6E6E0]/70">
              <div
                className={`h-full rounded-[5px] transition-all duration-150 ${fillClass}`}
                style={{
                  width: `${clamped}%`,
                  ...(brandMatch ? { backgroundColor: brandMatch.solidBg } : {})
                }}
              />
            </div>
            <div className="flex items-center justify-end text-[11px] text-[#52524C] tabular-nums">
              <span>{item.valueText}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export interface TrendPoint {
  label: string;
  value: number;
  count?: number;
}

export function SmoothTrendLineCard({
  points,
  title = 'Tren Aktivitas Riset',
  subtitle = 'Perkembangan nilai riset yang tersimpan',
  valueFormatter
}: {
  points: TrendPoint[];
  title?: string;
  subtitle?: string;
  valueFormatter?: (v: number) => string;
}) {
  const [period, setPeriod] = useState<'Harian' | 'Mingguan' | 'Bulanan'>('Bulanan');
  const [chartMounted, setChartMounted] = useState(false);

  useEffect(() => {
    setChartMounted(true);
  }, []);

  const displayPoints =
    period === 'Harian'
      ? points.slice(-7)
      : period === 'Mingguan'
        ? points.slice(-10)
        : points;

  const formatVal = valueFormatter || ((v: number) => `Rp ${Math.round(v).toLocaleString('id-ID')}`);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-[#1A1918]">{title}</h3>
          <p className="text-xs text-[#52524C] mt-0.5">{subtitle}</p>
        </div>
        <div
          role="group"
          aria-label="Pilih rentang tren"
          className="inline-flex items-center p-1 rounded-full border border-[#E6E6E0] bg-[#F9F9F7] gap-1"
        >
          {(['Harian', 'Mingguan', 'Bulanan'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setPeriod(tab)}
              aria-pressed={period === tab}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                period === tab ? 'bg-[#1A1918] text-white' : 'text-[#52524C] hover:text-[#1A1918]'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {displayPoints.length < 2 ? (
        <div className="ledger-subcard p-5 text-center text-xs text-[#52524C]">
          Kumpulkan minimal 2 sesi atau snapshot riset untuk melihat grafik perkembangan tren.
        </div>
      ) : !chartMounted ? (
        <div className="h-[190px] w-full rounded-[12px] bg-[#F9F9F7] border border-[#E6E6E0] animate-pulse" />
      ) : (
        <div className="h-[190px] w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={180}>
            <AreaChart data={displayPoints} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="vermilionSoftFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#E85324" stopOpacity={0.22} />
                  <stop offset="100%" stopColor="#E85324" stopOpacity={0.01} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="#E6E6E0" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#787871' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis hide />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#1A1918',
                  borderColor: '#1A1918',
                  borderRadius: '12px',
                  color: '#FFFFFF',
                  fontSize: '12px'
                }}
                labelStyle={{ color: '#EAEAE4', fontWeight: 600, marginBottom: '2px' }}
                itemStyle={{ color: '#FFFFFF' }}
                formatter={(val: unknown) => [formatVal(Number(val) || 0), 'Estimasi']}
              />
              <Area
                type="monotone"
                dataKey="value"
                stroke="#D44318"
                strokeWidth={2.2}
                fill="url(#vermilionSoftFill)"
                activeDot={{ r: 5, fill: '#D44318', stroke: '#FFFFFF', strokeWidth: 2 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

export interface PillBarItem {
  key: string;
  label: string;
  value: number;
  formatted: string;
}

export function AnalyticsPillBarChart({
  title,
  subtitle,
  highlightValue,
  highlightCaption,
  bars,
  actionSlot,
  emptyMessage = 'Belum ada data riset tersimpan untuk grafik ini.'
}: {
  title: string;
  subtitle: string;
  highlightValue: string;
  highlightCaption: string;
  bars: PillBarItem[];
  actionSlot?: ReactNode;
  emptyMessage?: string;
}) {
  const safeBars = Array.isArray(bars) ? bars.slice(0, 7) : [];
  const maxVal = safeBars.reduce((m, b) => Math.max(m, Number(b.value) || 0), 0);
  const sortedVals = safeBars.map((b) => Number(b.value) || 0).sort((a, b) => b - a);
  const peakVal = sortedVals[0] || 0;
  const secondVal = sortedVals[1] || 0;

  const svgW = 360;
  const svgH = 186;
  const plotTop = 32;
  const plotBottom = 152;
  const plotH = plotBottom - plotTop;
  const count = Math.max(1, safeBars.length);
  const stepX = svgW / count;
  const barW = Math.min(28, Math.max(18, stepX * 0.5));

  const coords = safeBars.map((b, i) => {
    const val = Math.max(0, Number(b.value) || 0);
    const ratio = maxVal > 0 ? val / maxVal : 0;
    const h = Math.max(18, Math.round(ratio * plotH));
    const cx = stepX * i + stepX / 2;
    const y = plotBottom - h;
    return { ...b, cx, x: cx - barW / 2, y, h, val };
  });

  const splinePath =
    coords.length >= 2
      ? coords
          .map((pt, idx) => {
            if (idx === 0) return `M ${pt.cx} ${pt.y - 6}`;
            const prev = coords[idx - 1];
            const midX = (prev.cx + pt.cx) / 2;
            return `C ${midX} ${prev.y - 6}, ${midX} ${pt.y - 6}, ${pt.cx} ${pt.y - 6}`;
          })
          .join(' ')
      : '';

  const peakBar = coords.find((c) => peakVal > 0 && c.val === peakVal) || null;

  return (
    <div className="ledger-card p-5 sm:p-6 flex flex-col justify-between gap-4 h-full">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-[#161615] tracking-tight">{title}</h2>
          <p className="text-xs text-[#52524C] mt-0.5">{subtitle}</p>
        </div>
        {actionSlot}
      </div>

      {safeBars.length === 0 || maxVal <= 0 ? (
        <div className="ledger-subcard p-6 text-center text-xs text-[#52524C]">
          {emptyMessage}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
          <div className="sm:col-span-4 ledger-subcard p-4 space-y-1.5">
            <div className="text-[26px] leading-none font-normal tracking-tight text-[#161615] tabular-nums">
              {highlightValue}
            </div>
            <p className="text-[11px] leading-relaxed text-[#52524C]">{highlightCaption}</p>
          </div>

          <div className="sm:col-span-8 w-full min-w-0">
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              className="w-full h-[186px] overflow-visible"
              role="img"
              aria-label={title}
            >
              {splinePath && (
                <path
                  d={splinePath}
                  fill="none"
                  stroke="#E8531D"
                  strokeWidth="1.75"
                  strokeOpacity="0.65"
                />
              )}

              {coords.map((bar) => {
                const isPeak = peakBar && bar.key === peakBar.key;
                const isSecond = !isPeak && secondVal > 0 && bar.val === secondVal;
                const fill = isPeak ? '#E8531D' : isSecond ? '#161615' : '#DEDED8';
                return (
                  <g key={bar.key}>
                    <title>{`${bar.label}: ${bar.formatted}`}</title>
                    <rect
                      x={bar.x}
                      y={bar.y}
                      width={barW}
                      height={bar.h}
                      rx={barW / 2}
                      fill={fill}
                    />
                    <text
                      x={bar.cx}
                      y={plotBottom + 18}
                      textAnchor="middle"
                      fontSize="10.5"
                      fill={isPeak ? '#161615' : '#787871'}
                      fontWeight={isPeak ? '600' : '500'}
                    >
                      {bar.label.slice(0, 9)}
                    </text>
                  </g>
                );
              })}

              {peakBar && (
                <g transform={`translate(${peakBar.cx}, ${Math.max(14, peakBar.y - 16)})`}>
                  <rect
                    x="-34"
                    y="-12"
                    width="68"
                    height="20"
                    rx="10"
                    fill="#161615"
                  />
                  <text
                    x="0"
                    y="1.5"
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="600"
                    fill="#FFFFFF"
                  >
                    {peakBar.formatted.slice(0, 10)}
                  </text>
                </g>
              )}
            </svg>
          </div>
        </div>
      )}
    </div>
  );
}

export function MarketplaceSegmentedRing({
  items,
  title = 'Sebaran Marketplace',
  subtitle = 'Proporsi produk tersimpan tiap platform',
  totalLabel = 'Total Produk',
  headerAction
}: {
  items: MarketplaceSliceItem[];
  title?: string;
  subtitle?: string;
  totalLabel?: string;
  headerAction?: ReactNode;
}) {
  const total = items.reduce((acc, it) => acc + Math.max(0, it.count), 0);
  const cx = 92;
  const cy = 92;
  const radius = 70;
  const circumference = 2 * Math.PI * radius;

  const activeItems = items.filter((it) => it.count > 0);
  const gapPx = activeItems.length > 1 ? 8 : 0;
  let offset = 0;

  const segments = items.map((it) => {
    const frac = total > 0 ? Math.max(0, it.count) / total : 0;
    const rawLen = frac * circumference;
    const drawLen = rawLen > 0 ? Math.max(6, rawLen - gapPx) : 0;
    const seg = {
      ...it,
      pct: total > 0 ? Math.round(frac * 100) : 0,
      color: SLICE_COLORS[it.key],
      dashArray: `${drawLen} ${circumference}`,
      dashOffset: -offset
    };
    offset += rawLen;
    return seg;
  });

  return (
    <div className="ledger-card p-5 sm:p-6 flex flex-col justify-between gap-4 h-full">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-[#161615] tracking-tight">{title}</h2>
          <p className="text-xs text-[#52524C] mt-0.5">{subtitle}</p>
        </div>
        {headerAction}
      </div>

      <div className="relative flex items-center justify-center py-1">
        <svg viewBox="0 0 184 184" className="w-[172px] h-[172px] -rotate-90" aria-hidden="true">
          <circle
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke="#EAEAE4"
            strokeWidth="18"
          />
          {total > 0 &&
            segments.map((seg) =>
              seg.count > 0 ? (
                <circle
                  key={seg.key}
                  cx={cx}
                  cy={cy}
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="18"
                  strokeLinecap="round"
                  strokeDasharray={seg.dashArray}
                  strokeDashoffset={seg.dashOffset}
                />
              ) : null
            )}
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
          <span className="text-2xl leading-none font-normal text-[#161615] tabular-nums">
            {total.toLocaleString('id-ID')}
          </span>
          <span className="text-[11px] font-medium text-[#52524C] mt-1">{totalLabel}</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 pt-1 text-[11px] text-[#52524C]">
        {segments.map((seg) => (
          <div key={seg.key} className="inline-flex items-center gap-1.5 tabular-nums">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: seg.color }}
              aria-hidden="true"
            />
            <span className="font-medium text-[#161615]">{seg.label}</span>
            <span>{seg.pct}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SegmentedCapsuleMeter({
  percent,
  segments = 14,
  tone = 'vermilion',
  rightLabel
}: {
  percent: number;
  segments?: number;
  tone?: 'vermilion' | 'emerald' | 'amber' | 'danger' | 'carbon';
  rightLabel?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const activeCount = Math.round((clamped / 100) * segments);
  const activeColor =
    tone === 'emerald'
      ? '#00AA5B'
      : tone === 'amber'
        ? '#D97706'
        : tone === 'danger'
          ? '#DC2626'
          : tone === 'carbon'
            ? '#161615'
            : '#E8531D';

  return (
    <div className="flex items-center justify-between gap-2.5 w-full">
      <div className="flex items-center gap-[3px]" aria-hidden="true">
        {Array.from({ length: segments }).map((_, idx) => (
          <span
            key={idx}
            className="w-[6px] h-[15px] rounded-full transition-colors"
            style={{ backgroundColor: idx < activeCount ? activeColor : '#E5E5DF' }}
          />
        ))}
      </div>
      {rightLabel && (
        <span className="text-xs font-semibold text-[#161615] tabular-nums shrink-0">
          {rightLabel}
        </span>
      )}
    </div>
  );
}
