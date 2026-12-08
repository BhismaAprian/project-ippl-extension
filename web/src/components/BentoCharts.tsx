'use client';

import { useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';

export interface MarketplaceSliceItem {
  key: 'shopee' | 'tokopedia' | 'lazada' | 'blibli';
  label: string;
  count: number;
  revenueIdr?: number;
}

const SLICE_COLORS: Record<MarketplaceSliceItem['key'], string> = {
  shopee: '#E85324',
  tokopedia: '#1A1918',
  lazada: '#787871',
  blibli: '#D6D6CE'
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
  variant?: 'vermilion' | 'carbon' | 'muted';
}

export function StripedProgressList({ entries }: { entries: StripedBarEntry[] }) {
  return (
    <div className="space-y-3.5">
      {entries.map((item) => {
        const clamped = Math.max(0, Math.min(100, Math.round(item.pct)));
        const accentColor =
          item.variant === 'vermilion'
            ? '#D44318'
            : item.variant === 'muted'
              ? '#8B8B84'
              : '#1A1918';
        const fillClass =
          item.variant === 'vermilion'
            ? 'hatch-vermilion'
            : item.variant === 'muted'
              ? 'bg-[#8B8B84]'
              : 'hatch-carbon';

        return (
          <div key={item.key} className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#1A1918]">
              <span
                className="w-[3px] h-3.5 rounded-full shrink-0"
                style={{ backgroundColor: accentColor }}
                aria-hidden="true"
              />
              <span>{item.label}</span>
            </div>
            <div className="h-3.5 w-full rounded-[6px] overflow-hidden hatch-neutral border border-[#E6E6E0]/70">
              <div
                className={`h-full rounded-[5px] transition-all duration-150 ${fillClass}`}
                style={{ width: `${clamped}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs tabular-nums">
              <span className="font-bold text-[#1A1918]">{clamped}%</span>
              <span className="text-[#52524C]">{item.valueText}</span>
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
      ) : (
        <div className="h-[190px] w-full">
          <ResponsiveContainer width="100%" height="100%">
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
