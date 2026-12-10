'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Calculator, Check, CheckCircle2, X } from 'lucide-react';
import {
  calculateMarginAndRoas,
  evaluatePricePosition,
  formatRp,
  MARKETPLACE_FEE_PRESETS,
  type MarginSimulationInput
} from '@/lib/market-analytics';
import { MARKETPLACE_BRANDS, MARKETPLACE_BRAND_ORDER } from '@/lib/marketplace-brand';
import { useWorkspace } from '@/components/WorkspaceContext';

export function ProfitRoasModal() {
  const { roasTarget, closeRoasModal, updateProductInProject } = useWorkspace();
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  const [marketplace, setMarketplace] = useState<MarginSimulationInput['marketplace']>('shopee');
  const [sellingPrice, setSellingPrice] = useState(50000);
  const [cogs, setCogs] = useState(25000);
  const [adminFeePct, setAdminFeePct] = useState(8);
  const [promoFeePct, setPromoFeePct] = useState(4);
  const [packagingCost, setPackagingCost] = useState(2000);
  const [otherCost, setOtherCost] = useState(0);
  const [targetMarginPct, setTargetMarginPct] = useState(20);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (!roasTarget) return;
    returnFocusRef.current = document.activeElement as HTMLElement | null;
    const mkt = roasTarget.marketplace || 'shopee';
    const preset = MARKETPLACE_FEE_PRESETS[mkt] || MARKETPLACE_FEE_PRESETS.shopee;
    const price = Math.max(100, Math.round(roasTarget.sellingPrice || 50000));
    setMarketplace(mkt);
    setSellingPrice(price);
    setCogs(
      roasTarget.defaultCogs && roasTarget.defaultCogs > 0
        ? Math.round(roasTarget.defaultCogs)
        : Math.round(price * 0.52)
    );
    setAdminFeePct(preset.adminFeePct);
    setPromoFeePct(preset.promoFeePct);
    setPackagingCost(2000);
    setOtherCost(0);
    setTargetMarginPct(20);
    setSavedNotice(false);

    const timer = window.setTimeout(() => closeBtnRef.current?.focus(), 20);
    return () => {
      window.clearTimeout(timer);
      returnFocusRef.current?.focus?.();
    };
  }, [roasTarget]);

  useEffect(() => {
    if (!roasTarget) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        closeRoasModal();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [roasTarget, closeRoasModal]);

  const result = useMemo(
    () =>
      calculateMarginAndRoas(
        {
          marketplace,
          sellingPrice,
          cogs,
          adminFeePct,
          promoFeePct,
          packagingCost,
          otherCost,
          targetProfitMarginPct: targetMarginPct
        },
        roasTarget?.marketMedianPrice ?? null
      ),
    [
      marketplace,
      sellingPrice,
      cogs,
      adminFeePct,
      promoFeePct,
      packagingCost,
      otherCost,
      targetMarginPct,
      roasTarget?.marketMedianPrice
    ]
  );

  if (!roasTarget) return null;

  function handlePresetChange(nextMkt: MarginSimulationInput['marketplace']) {
    setMarketplace(nextMkt);
    const preset = MARKETPLACE_FEE_PRESETS[nextMkt];
    if (preset) {
      setAdminFeePct(preset.adminFeePct);
      setPromoFeePct(preset.promoFeePct);
    }
  }

  function handleSaveCogsToProject() {
    if (roasTarget?.projectId && roasTarget?.productUrl) {
      updateProductInProject(roasTarget.projectId, roasTarget.productUrl, {
        cogsEstimate: Math.max(0, Math.round(cogs))
      });
      setSavedNotice(true);
    }
  }

  const pricePos = evaluatePricePosition(sellingPrice, roasTarget?.marketMedianPrice ?? null);
  const healthColor =
    result.healthStatus === 'SEHAT'
      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
      : result.healthStatus === 'TIPIS'
        ? 'bg-amber-50 text-amber-800 border-amber-200'
        : 'bg-red-50 text-red-800 border-red-200';

  const priceWarnCls =
    pricePos.tone === 'danger'
      ? 'bg-[#FDECEC] text-[#B91C1C] border-red-200'
      : pricePos.tone === 'warning'
        ? 'bg-[#FEF3C7] text-[#92400E] border-amber-200'
        : pricePos.tone === 'healthy'
          ? 'bg-[#EBF7EE] text-[#166534] border-emerald-200'
          : 'bg-[#F9F9F7] text-[#52524C] border-[#E6E6E0]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeRoasModal();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="si-roas-modal-title"
        className="w-full max-w-2xl bg-white border border-[#E6E6E0] rounded-[18px] shadow-[0_12px_40px_rgba(26,25,24,0.16)] overflow-hidden max-h-[90vh] flex flex-col"
      >
        <div className="px-6 py-4 border-b border-[#E6E6E0] flex items-center justify-between gap-4 bg-[#F9F9F7]">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-[10px] bg-[#D44318] text-white flex items-center justify-center shrink-0">
              <Calculator className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 id="si-roas-modal-title" className="text-base font-bold text-[#1A1918] truncate">
                Kalkulator HPP, Margin & ROAS
              </h2>
              <p className="text-xs text-[#52524C] truncate">{roasTarget.productTitle}</p>
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={closeRoasModal}
            aria-label="Tutup kalkulator HPP"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full border border-[#E6E6E0] bg-white text-[#1A1918] hover:bg-[#F4F4F2]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {/* Pill Brand Marketplace Preset */}
          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-[#52524C] block">
              Pilih Marketplace &amp; Preset Biaya
            </span>
            <div className="flex flex-wrap gap-2">
              {MARKETPLACE_BRAND_ORDER.map((k) => {
                const brand = MARKETPLACE_BRANDS[k];
                const active = marketplace === k;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => handlePresetChange(k)}
                    aria-pressed={active}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors"
                    style={
                      active
                        ? {
                            backgroundColor: brand.solidBg,
                            color: brand.solidText,
                            borderColor: brand.solidBg
                          }
                        : {
                            backgroundColor: brand.softBg,
                            color: brand.softText,
                            borderColor: brand.border
                          }
                    }
                  >
                    <span>{brand.label}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => handlePresetChange('custom')}
                aria-pressed={marketplace === 'custom'}
                className={`inline-flex items-center px-3 py-1.5 rounded-full text-xs font-semibold border ${
                  marketplace === 'custom'
                    ? 'bg-[#1A1918] text-white border-[#1A1918]'
                    : 'bg-white text-[#52524C] border-[#E6E6E0]'
                }`}
              >
                Custom
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-[#52524C]">Harga Jual (IDR)</span>
              <input
                type="number"
                min={100}
                step={500}
                value={sellingPrice}
                onChange={(e) => setSellingPrice(Number(e.target.value) || 0)}
                className="field-input tabular-nums"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-[#52524C]">Harga Pokok Produk / HPP (IDR)</span>
              <input
                type="number"
                min={0}
                step={500}
                value={cogs}
                onChange={(e) => setCogs(Number(e.target.value) || 0)}
                className="field-input tabular-nums"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-[#52524C]">Packaging & Operasional (IDR)</span>
              <input
                type="number"
                min={0}
                step={500}
                value={packagingCost}
                onChange={(e) => setPackagingCost(Number(e.target.value) || 0)}
                className="field-input tabular-nums"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-[#52524C]">Admin (%)</span>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={adminFeePct}
                  onChange={(e) => setAdminFeePct(Number(e.target.value) || 0)}
                  className="field-input tabular-nums"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-[#52524C]">Promo (%)</span>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={promoFeePct}
                  onChange={(e) => setPromoFeePct(Number(e.target.value) || 0)}
                  className="field-input tabular-nums"
                />
              </label>
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-[#52524C]">Target Net Margin (%)</span>
              <input
                type="number"
                min={1}
                max={80}
                value={targetMarginPct}
                onChange={(e) => setTargetMarginPct(Number(e.target.value) || 0)}
                className="field-input tabular-nums"
              />
            </label>
          </div>

          <div className="ledger-subcard p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-[#52524C]">Estimasi Kontribusi Bersih / Unit</p>
                <p className="text-2xl display-num text-[#1A1918] mt-0.5">
                  {formatRp(result.netContribution)} ({result.netMarginPct}%)
                </p>
              </div>
              <span className={`px-3 py-1 rounded-full border text-xs font-bold ${healthColor}`}>
                {result.healthStatus}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="bg-white border border-[#E6E6E0] rounded-[12px] p-3">
                <span className="text-[#52524C] block">Potongan Platform</span>
                <strong className="text-sm font-semibold text-[#1A1918] tabular-nums mt-1 block">
                  {formatRp(result.totalPlatformFee)} ({result.totalFeePct}%)
                </strong>
              </div>
              <div className="bg-white border border-[#E6E6E0] rounded-[12px] p-3">
                <span className="text-[#52524C] block">Break-Even ROAS</span>
                <strong className="text-sm font-semibold text-[#1A1918] tabular-nums mt-1 block">
                  {result.breakEvenRoas ? `${result.breakEvenRoas}x` : 'Tidak layak'}
                </strong>
              </div>
              <div className="bg-white border border-[#E6E6E0] rounded-[12px] p-3">
                <span className="text-[#52524C] block">Target ROAS Iklan</span>
                <strong className="text-sm font-semibold text-[#D44318] tabular-nums mt-1 block">
                  {result.targetRoas ? `${result.targetRoas}x` : '-'}
                </strong>
              </div>
              <div className="bg-white border border-[#E6E6E0] rounded-[12px] p-3">
                <span className="text-[#52524C] block">Maks. Biaya Iklan / Order</span>
                <strong className="text-sm font-semibold text-[#1A1918] tabular-nums mt-1 block">
                  {formatRp(result.maxCpaIdr)}
                </strong>
              </div>
            </div>

            <div className={`px-3.5 py-2.5 rounded-[10px] border text-xs font-semibold flex items-center gap-2 ${priceWarnCls}`}>
              {pricePos.tone === 'healthy' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>{pricePos.warningLabel}</span>
            </div>

            <p className="text-xs text-[#52524C] leading-relaxed">
              {result.healthNote}
              {result.vsMedianLabel ? ` · ${result.vsMedianLabel}` : ''}
            </p>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-[#E6E6E0] bg-[#F9F9F7] flex flex-wrap items-center justify-between gap-3">
          {roasTarget.projectId && roasTarget.productUrl ? (
            <button
              type="button"
              onClick={handleSaveCogsToProject}
              className="btn-accent text-xs px-4 py-2 min-h-[40px]"
            >
              {savedNotice ? (
                <>
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>HPP Tersimpan ke Project</span>
                </>
              ) : (
                <span>Simpan HPP ke Riset Produk</span>
              )}
            </button>
          ) : (
            <span className="text-xs text-[#52524C]">
              Simulasi biaya admin bersifat estimasi lokal untuk validasi margin awal.
            </span>
          )}
          <button type="button" onClick={closeRoasModal} className="btn-secondary text-xs min-h-[40px]">
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
