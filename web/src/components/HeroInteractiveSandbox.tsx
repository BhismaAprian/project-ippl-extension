'use client';

import { useState } from 'react';
import {
  AnimatedMetricNumber,
  AnimatedOpportunityArc
} from '@/components/EditorialMotion';

interface SandboxOffer {
  market: 'Shopee' | 'Tokopedia' | 'Lazada' | 'Blibli';
  color: string;
  shop: string;
  price: number;
  note: string;
}

interface SandboxScenario {
  id: string;
  label: string;
  category: string;
  seller: {
    opportunityScore: number;
    statusLabel: string;
    statusTone: 'green' | 'amber' | 'neutral';
    verdictSummary: string;
    marketSize30d: number;
    p25Price: number;
    medianPrice: number;
    monopolyTop3Pct: number;
    newSellerSharePct: number;
  };
  buyer: {
    dealScore: number;
    verdict: 'LAYAK BELI' | 'PERLU CEK' | 'TUNDA';
    verdictTone: 'green' | 'amber' | 'red';
    reason: string;
    warrantyNote: string;
    complaintWarning: string;
    offers: SandboxOffer[];
  };
}

const SANDBOX_SCENARIOS: SandboxScenario[] = [
  {
    id: 'tas-selempang',
    label: 'Tas Selempang Anti Air',
    category: 'Fashion & Aksesoris',
    seller: {
      opportunityScore: 82,
      statusLabel: 'Peluang Besar',
      statusTone: 'green',
      verdictSummary: 'Permintaan tinggi, omzet tidak dimonopoli 3 toko teratas, dan listing baru masih mudah tembus.',
      marketSize30d: 1_640_000_000,
      p25Price: 79000,
      medianPrice: 115000,
      monopolyTop3Pct: 31,
      newSellerSharePct: 34
    },
    buyer: {
      dealScore: 88,
      verdict: 'LAYAK BELI',
      verdictTone: 'green',
      reason: 'Harga 11% di bawah rata-rata pasar dengan ulasan bahan anti air konsisten positif.',
      warrantyNote: 'Garansi tukar jahitan 14 hari terkonfirmasi di deskripsi toko.',
      complaintWarning: 'Periksa variasi resleting pada warna Abu Muda (2 keluhan bintang 2).',
      offers: [
        { market: 'Shopee', color: '#EE4D2D', shop: 'UrbanCarry ID', price: 84500, note: 'Termurah' },
        { market: 'Tokopedia', color: '#00AA5B', shop: 'NusaBag Official', price: 89000, note: 'Rating 4.9' },
        { market: 'Lazada', color: '#0F146D', shop: 'CarryPro Mall', price: 92000, note: 'Stok Ready' },
        { market: 'Blibli', color: '#0086CA', shop: 'GearDaily Store', price: 96000, note: 'Gratis Retur' }
      ]
    }
  },
  {
    id: 'kursi-ergonomis',
    label: 'Kursi Kerja Ergonomis',
    category: 'Furnitur Kantor',
    seller: {
      opportunityScore: 68,
      statusLabel: 'Layak Dicoba',
      statusTone: 'amber',
      verdictSummary: 'Ukuran pasar sangat besar dengan margin kuat, perlu pembeda garansi hidrolik dan kemasan.',
      marketSize30d: 2_850_000_000,
      p25Price: 890000,
      medianPrice: 1250000,
      monopolyTop3Pct: 46,
      newSellerSharePct: 22
    },
    buyer: {
      dealScore: 71,
      verdict: 'PERLU CEK',
      verdictTone: 'amber',
      reason: 'Harga kompetitif, namun deskripsi garansi hidrolik berbeda antara atribut dan catatan toko.',
      warrantyNote: 'Atribut menulis 2 tahun, deskripsi hanya menjamin 6 bulan penggantian roda.',
      complaintWarning: 'Baut sandaran kepala beberapa kali dilaporkan kurang lengkap saat tiba.',
      offers: [
        { market: 'Tokopedia', color: '#00AA5B', shop: 'ErgoDesk Studio', price: 945000, note: 'Termurah' },
        { market: 'Shopee', color: '#EE4D2D', shop: 'KantorNyaman', price: 979000, note: 'Terlaris' },
        { market: 'Blibli', color: '#0086CA', shop: 'HomeOffice ID', price: 1025000, note: 'Garansi 1 Th' },
        { market: 'Lazada', color: '#0F146D', shop: 'WorkSeat Flagship', price: 1049000, note: 'LazMall' }
      ]
    }
  },
  {
    id: 'earbuds-tws',
    label: 'Earbuds TWS',
    category: 'Audio & Gadget',
    seller: {
      opportunityScore: 54,
      statusLabel: 'Perlu Strategi',
      statusTone: 'neutral',
      verdictSummary: 'Omzet pasar sangat besar, tetapi brand resmi menguasai 58% penjualan; masuk lewat paket bundling.',
      marketSize30d: 4_120_000_000,
      p25Price: 172000,
      medianPrice: 219000,
      monopolyTop3Pct: 58,
      newSellerSharePct: 17
    },
    buyer: {
      dealScore: 85,
      verdict: 'LAYAK BELI',
      verdictTone: 'green',
      reason: 'Official Store menawarkan harga dekat batas bawah pasar dengan garansi resmi 12 bulan.',
      warrantyNote: 'Garansi distributor resmi 12 bulan terverifikasi pada halaman produk.',
      complaintWarning: 'Hindari varian eartips bawaan untuk telinga kecil; tersedia cadangan ukuran S.',
      offers: [
        { market: 'Shopee', color: '#EE4D2D', shop: 'SoundCore Official', price: 174000, note: 'Termurah' },
        { market: 'Tokopedia', color: '#00AA5B', shop: 'AudioHub Official', price: 179000, note: 'Rating 4.9' },
        { market: 'Lazada', color: '#0F146D', shop: 'AudioMall ID', price: 185000, note: 'Voucher 10rb' },
        { market: 'Blibli', color: '#0086CA', shop: 'GadgetResmi', price: 189000, note: 'Garansi Resmi' }
      ]
    }
  }
];

function badgeToneClass(tone: 'green' | 'amber' | 'neutral' | 'red'): string {
  if (tone === 'green') return 'bg-[#EBF7EE] text-[#166534] border-emerald-200';
  if (tone === 'amber') return 'bg-[#FEF3C7] text-[#92400E] border-amber-200';
  if (tone === 'red') return 'bg-[#FDECEC] text-[#B91C1C] border-red-200';
  return 'bg-[#F4F4F2] text-[#1A1918] border-[#E6E6E0]';
}

export function HeroInteractiveSandbox() {
  const [mode, setMode] = useState<'seller' | 'buyer'>('seller');
  const [scenarioIdx, setScenarioIdx] = useState(0);
  const scenario = SANDBOX_SCENARIOS[scenarioIdx] || SANDBOX_SCENARIOS[0];

  return (
    <div className="bg-white border border-[#E6E6E0] rounded-[18px] p-5 sm:p-6 shadow-[0_10px_28px_rgba(26,25,24,0.06)] space-y-4">
      {/* Header + Sliding Mode Pill Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E6E6E0]">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#787871]">
            Simulasi Langsung Ledger
          </div>
          <div className="text-sm font-bold text-[#1A1918] mt-0.5">
            {scenario.label}
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Pilih mode simulasi"
          className="relative grid grid-cols-2 p-1 rounded-full bg-[#F4F4F2] border border-[#E6E6E0] w-[216px]"
        >
          <span
            aria-hidden="true"
            className="absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full bg-[#1A1918] transition-transform duration-300 ease-out"
            style={{
              transform: mode === 'buyer' ? 'translateX(100%)' : 'translateX(0%)'
            }}
          />
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'seller'}
            onClick={() => setMode('seller')}
            className={`relative z-10 py-1.5 text-[11px] font-semibold rounded-full transition-colors ${
              mode === 'seller' ? 'text-white' : 'text-[#52524C] hover:text-[#1A1918]'
            }`}
          >
            Mode Penjual
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'buyer'}
            onClick={() => setMode('buyer')}
            className={`relative z-10 py-1.5 text-[11px] font-semibold rounded-full transition-colors ${
              mode === 'buyer' ? 'text-white' : 'text-[#52524C] hover:text-[#1A1918]'
            }`}
          >
            Mode Pembeli
          </button>
        </div>
      </div>

      {/* 3 Real Product Scenario Selector */}
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Pilih contoh riset produk">
        {SANDBOX_SCENARIOS.map((sc, idx) => {
          const active = idx === scenarioIdx;
          return (
            <button
              key={sc.id}
              type="button"
              aria-pressed={active}
              onClick={() => setScenarioIdx(idx)}
              className={`px-3 py-1.5 rounded-full text-[11px] font-semibold border transition-colors ${
                active
                  ? 'bg-[#1A1918] text-white border-[#1A1918]'
                  : 'bg-[#F9F9F7] text-[#52524C] border-[#E6E6E0] hover:border-[#1A1918] hover:text-[#1A1918]'
              }`}
            >
              {sc.label}
            </button>
          );
        })}
      </div>

      {mode === 'seller' ? (
        <div className="space-y-3.5">
          {/* Arc Gauge + Status + Summary */}
          <div className="p-4 rounded-[12px] bg-[#F9F9F7] border border-[#E6E6E0] flex flex-col sm:flex-row items-center gap-4">
            <AnimatedOpportunityArc
              score={scenario.seller.opportunityScore}
              label="Skor Peluang"
              size="sm"
            />
            <div className="flex-1 min-w-0 space-y-1.5 text-center sm:text-left">
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${badgeToneClass(
                  scenario.seller.statusTone
                )}`}
              >
                {scenario.seller.statusLabel}
              </span>
              <p className="text-xs text-[#52524C] leading-relaxed">
                {scenario.seller.verdictSummary}
              </p>
            </div>
          </div>

          {/* 4 Metric Diagnostics */}
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="p-3 rounded-[12px] bg-white border border-[#E6E6E0] border-l-[3px] border-l-[#D44318] space-y-1">
              <div className="text-[11px] text-[#52524C]">Estimasi Omzet 30 Hari</div>
              <div className="text-lg display-num text-[#1A1918]">
                <AnimatedMetricNumber value={scenario.seller.marketSize30d} format="shortRp" />
              </div>
              <div className="text-[10px] text-[#787871]">Bagus jika &gt;= Rp 160 jt</div>
            </div>

            <div className="p-3 rounded-[12px] bg-[#F9F9F7] border border-[#E6E6E0] space-y-1">
              <div className="text-[11px] text-[#52524C]">Pita Harga P25 - Median</div>
              <div className="text-sm font-semibold text-[#1A1918] tabular-nums pt-0.5">
                <AnimatedMetricNumber value={scenario.seller.p25Price} format="rp" /> -{' '}
                <AnimatedMetricNumber value={scenario.seller.medianPrice} format="rp" />
              </div>
              <div className="text-[10px] text-[#787871]">Rentang harga paling laku</div>
            </div>

            <div className="p-3 rounded-[12px] bg-[#F9F9F7] border border-[#E6E6E0] space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#52524C]">Monopoli Top-3</span>
                <span className="font-semibold text-[#1A1918]">
                  <AnimatedMetricNumber value={scenario.seller.monopolyTop3Pct} format="pct" />
                </span>
              </div>
              <div className="h-1.5 rounded-full hatch-neutral overflow-hidden">
                <div
                  className="h-full hatch-vermilion rounded-full transition-all duration-500"
                  style={{ width: `${scenario.seller.monopolyTop3Pct}%` }}
                />
              </div>
            </div>

            <div className="p-3 rounded-[12px] bg-[#F9F9F7] border border-[#E6E6E0] space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#52524C]">Peluang Toko Baru</span>
                <span className="font-semibold text-[#1A1918]">
                  <AnimatedMetricNumber value={scenario.seller.newSellerSharePct} format="pct" />
                </span>
              </div>
              <div className="h-1.5 rounded-full hatch-neutral overflow-hidden">
                <div
                  className="h-full bg-[#1A1918] rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, scenario.seller.newSellerSharePct * 2)}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Buyer Verdict Card */}
          <div className="p-4 rounded-[12px] bg-[#F9F9F7] border border-[#E6E6E0] flex flex-col sm:flex-row items-center gap-4">
            <AnimatedOpportunityArc
              score={scenario.buyer.dealScore}
              label="Kelayakan Beli"
              size="sm"
            />
            <div className="flex-1 min-w-0 space-y-1.5 text-center sm:text-left">
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${badgeToneClass(
                  scenario.buyer.verdictTone
                )}`}
              >
                {scenario.buyer.verdict}
              </span>
              <p className="text-xs text-[#1A1918] font-medium leading-snug">
                {scenario.buyer.reason}
              </p>
              <p className="text-[11px] text-[#52524C]">{scenario.buyer.warrantyNote}</p>
            </div>
          </div>

          {/* 4-Marketplace Price Comparison */}
          <div className="space-y-1.5">
            {scenario.buyer.offers.map((offer) => (
              <div
                key={offer.market}
                className="px-3 py-2.5 rounded-[12px] bg-white border border-[#E6E6E0] flex items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="px-2 py-0.5 rounded-[6px] text-[10px] font-bold text-white shrink-0"
                    style={{ backgroundColor: offer.color }}
                  >
                    {offer.market}
                  </span>
                  <span className="font-medium text-[#1A1918] truncate">{offer.shop}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0 tabular-nums">
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#F4F4F2] text-[#52524C] font-medium">
                    {offer.note}
                  </span>
                  <span className="font-semibold text-[#1A1918]">
                    <AnimatedMetricNumber value={offer.price} format="rp" />
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
