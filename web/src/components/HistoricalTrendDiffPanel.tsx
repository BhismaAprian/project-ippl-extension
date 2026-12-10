'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { Camera, ExternalLink, TrendingUp } from 'lucide-react';
import type { KeywordHistorySnapshot, ShopHistorySnapshot } from '@/lib/extension-bridge';
import {
  buildHistoricalTrendSeries,
  computeKeywordSnapshotDiff,
  computeShopSnapshotDiff,
  formatRp,
  formatShortRp,
  type SnapshotDiffRow
} from '@/lib/market-analytics';
import { MarketplaceBadge } from '@/components/MarketplaceBadge';
import { LedgerPagination, paginateItems } from '@/components/LedgerPagination';

interface HistoricalTrendDiffPanelProps {
  mode: 'keyword' | 'shop';
  title: string;
  snapshots: Array<KeywordHistorySnapshot | ShopHistorySnapshot>;
  onCaptureSnapshot?: () => void;
}

function formatSnapDate(iso: string): string {
  const dt = new Date(iso);
  if (!Number.isFinite(dt.getTime())) return iso.slice(0, 16);
  return dt.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function formatSignedPct(val: number): string {
  const sign = val > 0 ? '+' : '';
  return `${sign}${val}%`;
}

function formatSignedIdr(val: number): string {
  const absTxt = formatShortRp(Math.abs(val));
  if (val > 0) return `+${absTxt}`;
  if (val < 0) return `-${absTxt}`;
  return 'Rp 0';
}

export function HistoricalTrendDiffPanel({
  mode,
  title,
  snapshots,
  onCaptureSnapshot
}: HistoricalTrendDiffPanelProps) {
  const sorted = useMemo(
    () =>
      [...(snapshots || [])].sort((a, b) =>
        String(b.capturedAt || '').localeCompare(String(a.capturedAt || ''))
      ),
    [snapshots]
  );

  const [currIdx, setCurrIdx] = useState(0);
  const [prevIdx, setPrevIdx] = useState(1);
  const [diffPage, setDiffPage] = useState(1);
  const [diffPageSize, setDiffPageSize] = useState(10);

  useEffect(() => {
    setDiffPage(1);
  }, [currIdx, prevIdx, title, snapshots.length]);

  useEffect(() => {
    setCurrIdx(0);
    setPrevIdx(sorted.length > 1 ? 1 : 0);
  }, [sorted.length, title]);

  const hasEnoughSnapshots = sorted.length >= 2;
  const safeCurrIdx = hasEnoughSnapshots ? Math.min(currIdx, sorted.length - 1) : 0;
  const safePrevIdx = hasEnoughSnapshots ? Math.min(prevIdx, sorted.length - 1) : 0;
  const currSnap = hasEnoughSnapshots ? sorted[safeCurrIdx] : null;
  const prevSnap = hasEnoughSnapshots ? sorted[safePrevIdx] : null;

  const keywordDiff =
    hasEnoughSnapshots && currSnap && prevSnap && mode === 'keyword'
      ? computeKeywordSnapshotDiff(
          currSnap as KeywordHistorySnapshot,
          prevSnap as KeywordHistorySnapshot
        )
      : null;
  const shopDiff =
    hasEnoughSnapshots && currSnap && prevSnap && mode === 'shop'
      ? computeShopSnapshotDiff(
          currSnap as ShopHistorySnapshot,
          prevSnap as ShopHistorySnapshot
        )
      : null;

  const series = useMemo(
    () => (hasEnoughSnapshots ? buildHistoricalTrendSeries(sorted) : []),
    [hasEnoughSnapshots, sorted]
  );
  const rows: SnapshotDiffRow[] = useMemo(
    () => keywordDiff?.rows || shopDiff?.rows || [],
    [keywordDiff, shopDiff]
  );
  const { pageItems: pagedRows, safePage: safeDiffPage } = useMemo(
    () => paginateItems(rows, diffPage, diffPageSize),
    [rows, diffPage, diffPageSize]
  );

  // Empty state bersih sesuai DESIGN.md ketika snapshot < 2 (tanpa merender Recharts)
  if (sorted.length < 2) {
    return (
      <section className="ledger-card p-6 space-y-4" aria-label={`Tren Historis ${title}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#1A1918]">
              Tren Historis &amp; Perbandingan Snapshot ({sorted.length} sesi)
            </h2>
            <p className="text-xs text-[#52524C]">{title}</p>
          </div>
          {onCaptureSnapshot && (
            <button
              type="button"
              onClick={onCaptureSnapshot}
              className="btn-primary text-xs min-h-[38px]"
            >
              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Ambil Snapshot Baru</span>
            </button>
          )}
        </div>

        <div className="bg-[#F9F9F7] border border-[#E6E6E0] rounded-[14px] p-6 text-center space-y-2">
          <TrendingUp className="w-6 h-6 mx-auto text-[#52524C]" aria-hidden="true" />
          <p className="text-sm font-semibold text-[#1A1918]">
            Butuh minimal 2 snapshot untuk menampilkan tren &amp; diff peringkat
          </p>
          <p className="text-xs text-[#52524C] max-w-xl mx-auto">
            Saat ini tersimpan {sorted.length} snapshot lokal. Lakukan pemindaian ulang di hari lain atau klik &quot;Ambil Snapshot Baru&quot; untuk membandingkan perubahan omzet, harga, dan pergeseran peringkat Top 20.
          </p>
        </div>
      </section>
    );
  }

  const risingStarsCount = keywordDiff?.risingStarsCount ?? shopDiff?.risingStarsCount ?? 0;

  const priceDeltaIdr = keywordDiff
    ? keywordDiff.medianPriceDeltaIdr
    : (shopDiff?.avgPriceDeltaIdr ?? 0);
  const priceDeltaPct = keywordDiff
    ? keywordDiff.medianPriceDeltaPct
    : (shopDiff?.avgPriceDeltaPct ?? 0);
  const revDeltaIdr = keywordDiff
    ? keywordDiff.revenueDeltaIdr
    : (shopDiff?.revenueDeltaIdr ?? 0);
  const revDeltaPct = keywordDiff
    ? keywordDiff.revenueDeltaPct
    : (shopDiff?.revenueDeltaPct ?? 0);
  const soldDelta = keywordDiff
    ? keywordDiff.soldDelta
    : (shopDiff?.soldDelta ?? 0);
  const soldDeltaPct = keywordDiff
    ? keywordDiff.soldDeltaPct
    : (shopDiff?.soldDeltaPct ?? 0);

  return (
    <section className="ledger-card p-6 space-y-5" aria-label={`Tren Historis ${title}`}>
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base font-bold text-[#1A1918]">
              Tren Historis &amp; Snapshot Diff ({sorted.length} sesi)
            </h2>
            {risingStarsCount > 0 && (
              <span className="px-2.5 py-0.5 rounded-full bg-[#EBF7EE] text-[#166534] text-[11px] font-semibold tabular-nums">
                {risingStarsCount} Rising Stars
              </span>
            )}
          </div>
          <p className="text-xs text-[#52524C] mt-0.5">
            {title} · Bandingkan perubahan harga, peringkat, dan penjualan dari waktu ke waktu.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="inline-flex items-center gap-1.5 text-[#52524C]">
            <span>Terbaru:</span>
            <select
              aria-label="Pilih snapshot utama"
              value={safeCurrIdx}
              onChange={(e) => setCurrIdx(Number(e.target.value))}
              className="field-input py-1.5 px-2.5 text-xs min-h-[36px] w-auto"
            >
              {sorted.map((s, idx) => (
                <option key={s.snapshotId} value={idx}>
                  {formatSnapDate(s.capturedAt)}
                </option>
              ))}
            </select>
          </label>

          <label className="inline-flex items-center gap-1.5 text-[#52524C]">
            <span>Pembanding:</span>
            <select
              aria-label="Pilih snapshot pembanding"
              value={safePrevIdx}
              onChange={(e) => setPrevIdx(Number(e.target.value))}
              className="field-input py-1.5 px-2.5 text-xs min-h-[36px] w-auto"
            >
              {sorted.map((s, idx) => (
                <option key={s.snapshotId} value={idx}>
                  {formatSnapDate(s.capturedAt)}
                </option>
              ))}
            </select>
          </label>

          {onCaptureSnapshot && (
            <button
              type="button"
              onClick={onCaptureSnapshot}
              className="btn-secondary text-xs min-h-[36px] px-3 py-1.5"
            >
              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Ambil Snapshot Baru</span>
            </button>
          )}
        </div>
      </div>

      {/* 4 Delta Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="ledger-subcard p-4 space-y-1">
          <span className="text-xs text-[#52524C] font-medium">Delta Omzet / Bln</span>
          <div className={`text-xl sm:text-2xl display-num ${revDeltaIdr >= 0 ? 'text-[#166534]' : 'text-[#B91C1C]'}`}>
            {formatSignedIdr(revDeltaIdr)}
          </div>
          <p className="text-[11px] text-[#52524C] tabular-nums">{formatSignedPct(revDeltaPct)} vs pembanding</p>
        </div>

        <div className="ledger-subcard p-4 space-y-1">
          <span className="text-xs text-[#52524C] font-medium">
            {mode === 'keyword' ? 'Delta Harga Median' : 'Delta Harga Rata-rata'}
          </span>
          <div className="text-xl sm:text-2xl display-num text-[#1A1918]">
            {formatSignedIdr(priceDeltaIdr)}
          </div>
          <p className="text-[11px] text-[#52524C] tabular-nums">{formatSignedPct(priceDeltaPct)} vs pembanding</p>
        </div>

        <div className="ledger-subcard p-4 space-y-1">
          <span className="text-xs text-[#52524C] font-medium">Delta Terjual / Bln</span>
          <div className={`text-xl sm:text-2xl display-num ${soldDelta >= 0 ? 'text-[#166534]' : 'text-[#B91C1C]'}`}>
            {soldDelta > 0 ? `+${soldDelta.toLocaleString('id-ID')}` : soldDelta.toLocaleString('id-ID')}
          </div>
          <p className="text-[11px] text-[#52524C] tabular-nums">{formatSignedPct(soldDeltaPct)} unit bulanan</p>
        </div>

        <div className="ledger-subcard p-4 space-y-1">
          <span className="text-xs text-[#52524C] font-medium">
            {mode === 'keyword' ? 'Kompetitor & Porsi Mall' : 'Produk Aktif Toko'}
          </span>
          <div className="text-xl sm:text-2xl display-num text-[#1A1918]">
            {keywordDiff
              ? `${keywordDiff.totalProductsDelta >= 0 ? '+' : ''}${keywordDiff.totalProductsDelta} SKU`
              : `${(shopDiff?.activeProductsDelta ?? 0) >= 0 ? '+' : ''}${shopDiff?.activeProductsDelta ?? 0} SKU`}
          </div>
          <p className="text-[11px] text-[#52524C] tabular-nums">
            {keywordDiff
              ? `Porsi Mall: ${keywordDiff.officialShareDeltaPp >= 0 ? '+' : ''}${keywordDiff.officialShareDeltaPp} pp`
              : 'Perubahan katalog aktif'}
          </p>
        </div>
      </div>

      {/* Dual-Axis Recharts Trend */}
      <div className="ledger-subcard p-4 space-y-2">
        <div className="flex items-center justify-between text-xs text-[#52524C]">
          <strong className="text-[#1A1918]">Grafik Pergerakan Omzet Bulanan vs Harga</strong>
          <span>{series.length} titik waktu</span>
        </div>
        <div className="w-full h-[260px] min-w-0">
          <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={180}>
            <ComposedChart data={series} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#E6E6E0" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="dateLabel" tick={{ fill: '#52524C', fontSize: 11 }} />
              <YAxis
                yAxisId="left"
                tickFormatter={(v) => formatShortRp(Number(v))}
                tick={{ fill: '#52524C', fontSize: 11 }}
                width={74}
              />
              <YAxis
                yAxisId="right"
                orientation="right"
                tickFormatter={(v) => formatShortRp(Number(v))}
                tick={{ fill: '#52524C', fontSize: 11 }}
                width={74}
              />
              <Tooltip
                formatter={(value, name) => [formatRp(Number(value)), String(name)]}
                contentStyle={{
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #E6E6E0',
                  borderRadius: '10px',
                  fontSize: '12px'
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Bar
                yAxisId="left"
                dataKey="estMonthlyRevenueIdr"
                name="Estimasi Omzet/Bln"
                fill="#D44318"
                radius={[6, 6, 0, 0]}
                barSize={28}
              />
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="priceIndicatorIdr"
                name={mode === 'keyword' ? 'Harga Median' : 'Harga Rata-rata'}
                stroke="#1A1918"
                strokeWidth={2}
                dot={{ r: 3, fill: '#1A1918' }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Top 20 Snapshot Diff Table */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <strong className="text-[#1A1918]">Perbandingan Top {rows.length} Produk Antar Snapshot</strong>
          <span className="text-[#52524C]">Pergeseran peringkat, harga &amp; momentum terjual</span>
        </div>

        <div className="overflow-x-auto border border-[#E6E6E0] rounded-[12px]">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F9F9F7] border-b border-[#E6E6E0] text-[#52524C]">
                <th className="p-3 font-semibold w-16">Rank</th>
                <th className="p-3 font-semibold w-28">Status</th>
                <th className="p-3 font-semibold">Produk</th>
                <th className="p-3 font-semibold text-right">Harga &amp; Delta</th>
                <th className="p-3 font-semibold text-right">Terjual &amp; Delta</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E6E0]">
              {pagedRows.map((r) => {
                const rankBadge =
                  r.status === 'BARU'
                    ? 'bg-sky-50 text-sky-800 border-sky-200'
                    : r.status === 'NAIK'
                      ? 'bg-[#EBF7EE] text-[#166534] border-emerald-200'
                      : r.status === 'TURUN'
                        ? 'bg-[#FDECEC] text-[#B91C1C] border-red-200'
                        : 'bg-[#F9F9F7] text-[#52524C] border-[#E6E6E0]';
                const statusTxt =
                  r.status === 'BARU'
                    ? 'BARU'
                    : r.status === 'NAIK'
                      ? `▲ +${r.rankChange}`
                      : r.status === 'TURUN'
                        ? `▼ ${r.rankChange}`
                        : '= Tetap';

                return (
                  <tr key={r.itemKey} className="hover:bg-[#F9F9F7]/70">
                    <td className="p-3 font-semibold tabular-nums text-[#1A1918]">#{r.currentRank}</td>
                    <td className="p-3">
                      <span className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-bold tabular-nums ${rankBadge}`}>
                        {statusTxt}
                      </span>
                    </td>
                    <td className="p-3 min-w-[240px]">
                      <div className="flex items-center gap-2 flex-wrap">
                        <MarketplaceBadge marketplace={r.marketplace} />
                        {r.isRisingStar && (
                          <span className="px-1.5 py-0.5 rounded bg-[#D44318]/10 text-[#D44318] text-[10px] font-semibold">
                            Rising Star
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 font-medium text-[#1A1918]">
                        <span className="line-clamp-1">{r.title}</span>
                        {r.productUrl && (
                          <a
                            href={r.productUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Buka ${r.title}`}
                            className="text-[#52524C] hover:text-[#1A1918] shrink-0"
                          >
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    </td>
                    <td className="p-3 text-right tabular-nums whitespace-nowrap">
                      <div className="font-semibold text-[#1A1918]">{formatRp(r.currentPrice)}</div>
                      {r.priceDeltaIdr !== 0 && (
                        <div className={`text-[10px] ${r.priceDeltaIdr < 0 ? 'text-[#166534]' : 'text-[#B91C1C]'}`}>
                          {formatSignedIdr(r.priceDeltaIdr)} ({formatSignedPct(r.priceDeltaPct)})
                        </div>
                      )}
                    </td>
                    <td className="p-3 text-right tabular-nums whitespace-nowrap">
                      <div className="font-semibold text-[#1A1918]">{r.currentSold.toLocaleString('id-ID')}</div>
                      {r.soldDelta !== 0 && (
                        <div className={`text-[10px] ${r.soldDelta > 0 ? 'text-[#166534]' : 'text-[#B91C1C]'}`}>
                          {r.soldDelta > 0 ? `+${r.soldDelta.toLocaleString('id-ID')}` : r.soldDelta.toLocaleString('id-ID')}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <LedgerPagination
          totalItems={rows.length}
          currentPage={safeDiffPage}
          pageSize={diffPageSize}
          onPageChange={setDiffPage}
          onPageSizeChange={(sz) => {
            setDiffPageSize(sz);
            setDiffPage(1);
          }}
          itemLabel="perbandingan produk"
        />
      </div>
    </section>
  );
}
