'use client';

import { useEffect, useMemo, useState } from 'react';
import { Bot, Calculator, Check, Copy, FlaskConical, ShieldAlert, Sparkles } from 'lucide-react';
import {
  calculateMarginAndRoas,
  formatRp,
  MARKETPLACE_FEE_PRESETS,
  type MarginSimulationInput,
  type VariantComplaintReport
} from '@/lib/market-analytics';
import {
  loadCompetitorLabTarget,
  loadLocalKeywordSessions,
  type CompetitorLabTarget
} from '@/lib/session-store';
import { useWorkspace } from '@/components/WorkspaceContext';

interface ReviewAuditResult {
  provider: string;
  variantReport: VariantComplaintReport;
  anomalyNote: string;
  improvementOpportunities: string[];
  suggestedSeoTitle: string;
  sellingPoints: string[];
  packagingAndSpecAdvice?: string[];
}

const DEFAULT_SAMPLE_REVIEWS = [
  'Variasi: Hitam 115cm | Bahannya agak tipis dan menerawang saat dipakai di luar ruangan, tidak sesuai foto.',
  'Variasi: Hitam 115cm | Packing hanya plastik tipis jadi dus penyok saat sampai, pengiriman lama.',
  'Variasi: Sage 130cm | Jahitan tepi kurang rapi dan ada benang cacat robek di pojok.',
  'Variasi: Milo 115cm | Warna beda dari gambar katalog, salah kirim varian, penjual slow respon saat komplain.',
  'Variasi: Milo 115cm | Bahan adem dan nyaman dipakai seharian, kualitas oke.'
].join('\n');

export default function CompetitorLabPage() {
  const { setActivePageContext, openCopilotWithPrompt } = useWorkspace();

  const [target, setTarget] = useState<CompetitorLabTarget | null>(null);
  const [productTitle, setProductTitle] = useState('Hijab Voal Premium Laser Cut 115x115');
  const [marketMedianPrice, setMarketMedianPrice] = useState<number | null>(44000);
  const [rawReviewLines, setRawReviewLines] = useState(DEFAULT_SAMPLE_REVIEWS);

  const [auditResult, setAuditResult] = useState<ReviewAuditResult | null>(null);
  const [auditing, setAuditing] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [copiedSeo, setCopiedSeo] = useState(false);

  const [simInput, setSimInput] = useState<MarginSimulationInput>({
    marketplace: 'shopee',
    sellingPrice: 45000,
    cogs: 22000,
    adminFeePct: 8.0,
    promoFeePct: 4.0,
    packagingCost: 2000,
    otherCost: 1000,
    targetProfitMarginPct: 20
  });

  useEffect(() => {
    const saved = loadCompetitorLabTarget();
    if (saved) {
      setTarget(saved);
      setProductTitle(saved.productTitle);
      setMarketMedianPrice(saved.marketMedianPrice);
      const refPrice = saved.price || saved.marketMedianPrice || 45000;
      setSimInput((prev) => ({
        ...prev,
        sellingPrice: refPrice,
        cogs: Math.round(refPrice * 0.5)
      }));
      if (Array.isArray(saved.reviews) && saved.reviews.length > 0) {
        setRawReviewLines(
          saved.reviews
            .map((r) => `${r.variant ? `Variasi: ${r.variant} | ` : ''}${r.text}`)
            .join('\n')
        );
      }
      return;
    }

    const sessions = loadLocalKeywordSessions();
    const firstItem = sessions[0]?.items?.[0];
    if (firstItem) {
      setProductTitle(firstItem.title);
      setSimInput((prev) => ({
        ...prev,
        sellingPrice: firstItem.price || 45000,
        cogs: Math.round((firstItem.price || 45000) * 0.5)
      }));
    }
  }, []);

  const margin = useMemo(
    () => calculateMarginAndRoas(simInput, marketMedianPrice),
    [simInput, marketMedianPrice]
  );

  useEffect(() => {
    setActivePageContext({
      pageType: 'competitor-lab',
      productTitle,
      marketMedianPrice,
      margin,
      topWeaknesses: auditResult?.variantReport?.topWeaknesses || [],
      suggestedSeoTitle: auditResult?.suggestedSeoTitle || null
    });
  }, [productTitle, marketMedianPrice, margin, auditResult, setActivePageContext]);

  function handlePresetChange(mp: MarginSimulationInput['marketplace']) {
    const preset = MARKETPLACE_FEE_PRESETS[mp];
    setSimInput((prev) => ({
      ...prev,
      marketplace: mp,
      adminFeePct: preset.adminFeePct,
      promoFeePct: preset.promoFeePct
    }));
  }

  async function handleRunReviewAudit() {
    if (auditing) return;
    setAuditing(true);
    setAuditError(null);

    const parsedReviews = rawReviewLines
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const m = line.match(/^variasi\s*:\s*([^|]+)\|\s*(.+)$/i);
        const text = m ? m[2].trim() : line;
        const variant = m ? m[1].trim() : null;
        const isPositive =
          /bagus|nyaman|adem|oke|sesuai ekspektasi/i.test(text) &&
          !/tidak|kurang|cacat|rusak|salah|tipis|penyok/i.test(text);
        return {
          text,
          variant,
          rating: isPositive ? 5 : 2
        };
      });

    try {
      const res = await fetch('/api/ai/review-auditor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productTitle,
          marketplace: target?.marketplace || simInput.marketplace,
          price: simInput.sellingPrice,
          marketMedianPrice,
          reviews: parsedReviews
        })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Gagal menjalankan audit ulasan kompetitor.');
      }
      setAuditResult(data as ReviewAuditResult);
    } catch (err) {
      setAuditError((err as Error).message);
    } finally {
      setAuditing(false);
    }
  }

  async function handleCopySeoDraft() {
    if (!auditResult) return;
    const text = [
      `Judul SEO: ${auditResult.suggestedSeoTitle}`,
      '',
      'Poin Jualan Utama:',
      ...auditResult.sellingPoints.map((p, idx) => `${idx + 1}. ${p}`)
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSeo(true);
      setTimeout(() => setCopiedSeo(false), 2400);
    } catch {
      // Abaikan error clipboard
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="ledger-card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <FlaskConical className="w-5 h-5 text-[#D44318]" aria-hidden="true" />
            <h1 className="text-2xl sm:text-[28px] font-bold text-[#1A1918] tracking-tight">
              Bedah Kompetitor &amp; Simulator Margin / ROAS
            </h1>
          </div>
          <p className="text-sm text-[#52524C]">
            Petakan keluhan ulasan bintang 1-2 per varian kompetitor, uji kelayakan profit bersih, dan susun judul SEO serta 5 poin pembeda.
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            openCopilotWithPrompt(
              `Dengan harga jual ${formatRp(simInput.sellingPrice)}, HPP ${formatRp(simInput.cogs)}, dan net margin ${margin.netMarginPct}%, apakah struktur harga produk "${productTitle}" ini sehat untuk iklan?`
            )
          }
          className="btn-primary text-xs min-h-[40px] shrink-0"
        >
          <Bot className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Evaluasi Margin (AI)</span>
        </button>
      </section>

      {/* Panel 1: Simulator Margin Bersih & Break-Even ROAS */}
      <section className="ledger-card p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E6E6E0]">
          <h2 className="text-base font-bold text-[#1A1918] flex items-center gap-2">
            <Calculator className="w-4 h-4 text-[#D44318]" aria-hidden="true" />
            <span>Simulator Margin Bersih &amp; Break-Even ROAS</span>
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(MARKETPLACE_FEE_PRESETS) as Array<MarginSimulationInput['marketplace']>).map((mp) => (
              <button
                key={mp}
                type="button"
                onClick={() => handlePresetChange(mp)}
                className={`px-3 py-1.5 rounded-full border text-xs font-semibold uppercase transition-colors ${
                  simInput.marketplace === mp
                    ? 'bg-[#1A1918] text-white border-[#1A1918]'
                    : 'bg-[#F9F9F7] text-[#52524C] border-[#E6E6E0] hover:text-[#1A1918]'
                }`}
              >
                {mp}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-3.5">
            <div>
              <label htmlFor="sim-price" className="block text-xs font-semibold text-[#52524C] mb-1.5">
                Harga Jual (Rp)
              </label>
              <input
                id="sim-price"
                type="number"
                min={0}
                value={simInput.sellingPrice}
                onChange={(e) => setSimInput((p) => ({ ...p, sellingPrice: Number(e.target.value) || 0 }))}
                className="field-input tabular-nums font-semibold"
              />
            </div>
            <div>
              <label htmlFor="sim-cogs" className="block text-xs font-semibold text-[#52524C] mb-1.5">
                HPP / Modal (Rp)
              </label>
              <input
                id="sim-cogs"
                type="number"
                min={0}
                value={simInput.cogs}
                onChange={(e) => setSimInput((p) => ({ ...p, cogs: Number(e.target.value) || 0 }))}
                className="field-input tabular-nums font-semibold"
              />
            </div>
            <div>
              <label htmlFor="sim-median" className="block text-xs font-semibold text-[#52524C] mb-1.5">
                Median Pasar (Rp)
              </label>
              <input
                id="sim-median"
                type="number"
                min={0}
                value={marketMedianPrice ?? 0}
                onChange={(e) => setMarketMedianPrice(Number(e.target.value) || null)}
                className="field-input tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="sim-admin" className="block text-xs font-semibold text-[#52524C] mb-1.5">
                Biaya Admin (%)
              </label>
              <input
                id="sim-admin"
                type="number"
                step="0.5"
                min={0}
                max={50}
                value={simInput.adminFeePct}
                onChange={(e) => setSimInput((p) => ({ ...p, adminFeePct: Number(e.target.value) || 0 }))}
                className="field-input tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="sim-promo" className="block text-xs font-semibold text-[#52524C] mb-1.5">
                Biaya Promo (%)
              </label>
              <input
                id="sim-promo"
                type="number"
                step="0.5"
                min={0}
                max={50}
                value={simInput.promoFeePct}
                onChange={(e) => setSimInput((p) => ({ ...p, promoFeePct: Number(e.target.value) || 0 }))}
                className="field-input tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="sim-pack" className="block text-xs font-semibold text-[#52524C] mb-1.5">
                Kemasan &amp; Lainnya (Rp)
              </label>
              <input
                id="sim-pack"
                type="number"
                min={0}
                value={simInput.packagingCost + simInput.otherCost}
                onChange={(e) =>
                  setSimInput((p) => ({ ...p, packagingCost: Number(e.target.value) || 0, otherCost: 0 }))
                }
                className="field-input tabular-nums"
              />
            </div>
          </div>

          {/* Clean Light Bento Simulation Result Card (Zero Full-Orange Card) */}
          <div className="lg:col-span-5 ledger-highlight-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="text-xs font-semibold text-[#1A1918] block">Hasil Hitung Keuntungan Produk</span>
                <span className="text-[11px] text-[#52524C]">Perkiraan untung bersih per 1 barang terjual</span>
              </div>
              <span className="px-2.5 py-1 rounded-[8px] bg-[#F9F9F7] border border-[#E6E6E0] text-[#1A1918] font-bold text-xs">
                {margin.healthStatus}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="ledger-subcard p-3">
                <div className="text-[11px] text-[#52524C]">Untung Bersih / Pcs</div>
                <div className="text-xl display-num text-[#1A1918] mt-0.5">
                  {formatRp(margin.netContribution)}
                </div>
                <div className="text-xs font-semibold text-[#D44318] tabular-nums">
                  Margin {margin.netMarginPct}%
                </div>
              </div>
              <div className="ledger-subcard p-3">
                <div className="text-[11px] text-[#52524C]">Minimal Hasil Iklan (ROAS)</div>
                <div className="text-xl display-num text-[#1A1918] mt-0.5">
                  {margin.breakEvenRoas ? `${margin.breakEvenRoas}x` : '-'}
                </div>
                <div className="text-[11px] text-[#52524C] tabular-nums">
                  Batas biaya iklan: {formatRp(margin.maxCpaIdr)}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-[#52524C] tabular-nums">
                <span>Porsi Margin Bersih terhadap Harga Jual</span>
                <span className="font-semibold text-[#1A1918]">{Math.max(0, margin.netMarginPct)}%</span>
              </div>
              <div className="h-2.5 w-full rounded-[6px] overflow-hidden hatch-neutral border border-[#E6E6E0]/70">
                <div
                  className="h-full hatch-vermilion rounded-[5px]"
                  style={{ width: `${Math.max(4, Math.min(100, margin.netMarginPct))}%` }}
                />
              </div>
            </div>

            <div className="text-xs text-[#52524C] space-y-1 pt-1 border-t border-[#E6E6E0]">
              <div>
                <strong className="text-[#1A1918]">Potongan Marketplace ({margin.totalFeePct}%):</strong>{' '}
                {formatRp(margin.totalPlatformFee)}
              </div>
              <div>
                <strong className="text-[#1A1918]">Dibanding Harga Pasar:</strong> {margin.vsMedianLabel}
              </div>
              <p className="pt-1 text-[#52524C]">{margin.healthNote}</p>
            </div>
          </div>
        </div>
      </section>

      {/* Panel 2: Audit Keluhan Varian Bintang 1-2 & Generator Listing SEO */}
      <section className="ledger-card p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E6E6E0]">
          <h2 className="text-base font-bold text-[#1A1918] flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-[#D44318]" aria-hidden="true" />
            <span>Audit Keluhan Varian Bintang 1-2 &amp; Generator Listing SEO</span>
          </h2>
          <button
            type="button"
            onClick={handleRunReviewAudit}
            disabled={auditing}
            className="btn-primary text-xs min-h-[40px]"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{auditing ? 'Membedah Ulasan…' : 'Bedah Keluhan & Buat Draf SEO'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 space-y-3.5">
            <div>
              <label htmlFor="lab-prod-title" className="block text-xs font-semibold text-[#52524C] mb-1.5">
                Produk Kompetitor yang Dibedah
              </label>
              <input
                id="lab-prod-title"
                type="text"
                value={productTitle}
                onChange={(e) => setProductTitle(e.target.value)}
                className="field-input font-semibold"
              />
            </div>
            <div>
              <label htmlFor="lab-reviews-input" className="block text-xs font-semibold text-[#52524C] mb-1.5">
                Sampel Ulasan Bintang 1-2 (format: &quot;Variasi: Nama | Ulasan&quot;)
              </label>
              <textarea
                id="lab-reviews-input"
                rows={7}
                value={rawReviewLines}
                onChange={(e) => setRawReviewLines(e.target.value)}
                className="field-input py-2.5 text-xs leading-relaxed"
              />
            </div>
          </div>

          <div className="lg:col-span-7 space-y-4">
            {auditError && (
              <div role="alert" className="p-3.5 rounded-[12px] border border-red-200 bg-red-50 text-red-800 text-xs">
                {auditError}
              </div>
            )}

            {!auditResult ? (
              <div className="ledger-subcard p-8 text-center space-y-2">
                <p className="font-bold text-sm text-[#1A1918]">Siap Memetakan Kelemahan Kompetitor</p>
                <p className="text-xs text-[#52524C]">
                  Klik tombol &quot;Bedah Keluhan &amp; Buat Draf SEO&quot; untuk menghasilkan peta keluhan per varian, judul SEO, 5 USP, dan saran kemasan.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="ledger-subcard p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-bold text-sm text-[#1A1918]">
                      Peta Keluhan per Varian ({auditResult.variantReport.lowStarTotal} Bintang 1-2)
                    </h3>
                    <span className="px-2.5 py-0.5 rounded-full bg-white border border-[#E6E6E0] text-[10px] font-semibold uppercase text-[#52524C]">
                      {auditResult.provider}
                    </span>
                  </div>
                  <p className="text-xs text-[#52524C]">{auditResult.anomalyNote}</p>

                  <div className="space-y-2">
                    {auditResult.variantReport.variants.map((v) => (
                      <div key={v.variantName} className="p-3 rounded-[10px] border border-[#E6E6E0] bg-white text-xs">
                        <div className="flex items-center justify-between gap-2 font-semibold text-[#1A1918]">
                          <span>Varian: {v.variantName}</span>
                          <span className="tabular-nums text-[#D44318]">
                            {v.lowStarCount}/{v.totalCount} keluhan rendah (Rating {v.avgRating})
                          </span>
                        </div>
                        {v.topPainPoints.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 mt-2">
                            {v.topPainPoints.map((p) => (
                              <span
                                key={p.category}
                                className="px-2 py-0.5 rounded-full bg-[#F9F9F7] border border-[#E6E6E0] text-[11px] text-[#1A1918]"
                              >
                                {p.label} ({p.count})
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="ledger-subcard p-4 space-y-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-bold text-sm text-[#1A1918]">
                      Draf Judul SEO, 5 USP &amp; Saran Kemasan
                    </h3>
                    <button
                      type="button"
                      onClick={handleCopySeoDraft}
                      className="btn-secondary text-[11px] px-3 py-1 min-h-[34px]"
                    >
                      {copiedSeo ? <Check className="w-3 h-3" aria-hidden="true" /> : <Copy className="w-3 h-3" aria-hidden="true" />}
                      <span>{copiedSeo ? 'Tersalin' : 'Salin Draf'}</span>
                    </button>
                  </div>
                  <div className="p-3 rounded-[10px] border border-[#E6E6E0] bg-white font-bold text-sm text-[#1A1918]">
                    {auditResult.suggestedSeoTitle}
                  </div>
                  <div>
                    <strong className="block mb-1 text-[#1A1918]">5 Poin Jualan Penutup Keluhan Kompetitor:</strong>
                    <ul className="list-decimal pl-4 space-y-1 text-[#52524C]">
                      {auditResult.sellingPoints.map((sp, idx) => (
                        <li key={idx}>{sp}</li>
                      ))}
                    </ul>
                  </div>
                  {auditResult.packagingAndSpecAdvice && auditResult.packagingAndSpecAdvice.length > 0 && (
                    <div>
                      <strong className="block mb-1 text-[#1A1918]">Saran Kemasan &amp; Spesifikasi:</strong>
                      <ul className="list-disc pl-4 space-y-1 text-[#52524C]">
                        {auditResult.packagingAndSpecAdvice.map((ad, idx) => (
                          <li key={idx}>{ad}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
