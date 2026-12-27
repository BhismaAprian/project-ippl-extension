'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  ExternalLink,
  Globe,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  ShoppingBag
} from 'lucide-react';
import {
  fetchLatestPdpAudit,
  resolveExtensionId,
  sendAssistiveCartToExtension,
  type AssistiveCartBundle,
  type WebPdpAuditSnapshot
} from '@/lib/extension-bridge';
import { formatRp } from '@/lib/market-analytics';
import { loadLocalPdpAudit, saveLocalPdpAudit } from '@/lib/session-store';
import { MarketplaceBadge } from '@/components/MarketplaceBadge';
import { ProductThumbnail } from '@/components/ProductThumbnail';
import { MarketplaceSearchProgress } from '@/components/MarketplaceSearchProgress';
import { FourMarketResultsGrid, type FourMarketSummaryRow } from '@/components/FourMarketResultsGrid';
import { LedgerPagination, paginateItems } from '@/components/LedgerPagination';
import { ReviewAuditStudio } from '@/components/ReviewAuditStudio';
import { useWorkspace } from '@/components/WorkspaceContext';

function mapVerdictLabel(verdict?: string): { text: string; badgeCls: string } {
  const v = String(verdict || '').toUpperCase();
  if (v === 'BUY' || v === 'LAYAK BELI') {
    return { text: 'LAYAK BELI', badgeCls: 'bg-[#EBF7EE] text-[#166534] border-emerald-200' };
  }
  if (v === 'WAIT' || v === 'TUNDA') {
    return { text: 'TUNDA', badgeCls: 'bg-[#FDECEC] text-[#B91C1C] border-red-200' };
  }
  return { text: 'PERLU CEK', badgeCls: 'bg-[#FEF3C7] text-[#92400E] border-amber-200' };
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

const STARTER_PROMPTS = [
  'Paket Kasur & Bantal Budget 4 Juta',
  'Setup Laptop Kerja Budget 7 Juta',
  'Paket Skincare Harian Budget 400rb'
];

export default function AssistantPage() {
  const {
    pdpAudit: workspacePdpAudit,
    reviewIntelligenceMap,
    setActivePageContext,
    openCopilotWithPrompt,
    openProjectPickerModal
  } = useWorkspace();

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      content:
        'Ceritakan kebutuhan belanja Anda beserta perkiraan anggaran, misalnya: "Cari paket kasur springbed 160x200 dan bantal dengan budget 4 juta".'
    }
  ]);
  const [input, setInput] = useState('');
  const [quickChips, setQuickChips] = useState<string[]>(STARTER_PROMPTS);
  const [bundle, setBundle] = useState<AssistiveCartBundle | null>(null);
  const [pdpAudit, setPdpAudit] = useState<WebPdpAuditSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [syncingPdp, setSyncingPdp] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [compareQuery, setCompareQuery] = useState('');
  const [comparing, setComparing] = useState(false);
  const [compareResult, setCompareResult] = useState<{
    summaryNote: string;
    recommendedAction: string;
    savingsAmount: number;
    marketplaceSummary: FourMarketSummaryRow[];
    matches: Array<{ title: string; url: string; marketplace: string; price: number | null; imageUrl?: string | null }>;
  } | null>(null);
  const [offerPage, setOfferPage] = useState(1);
  const [offerPageSize, setOfferPageSize] = useState(10);


  useEffect(() => {
    if (workspacePdpAudit?.product) {
      setPdpAudit(workspacePdpAudit);
      if (workspacePdpAudit.product.title) setCompareQuery(workspacePdpAudit.product.title);
    }
  }, [workspacePdpAudit]);

  useEffect(() => {
    const localAudit = loadLocalPdpAudit();
    if (localAudit) {
      setPdpAudit(localAudit);
      if (localAudit.product?.title) setCompareQuery(localAudit.product.title);
    }

    const params = new URLSearchParams(window.location.search);
    const extId = resolveExtensionId(params.get('extId') || undefined);
    if (extId) {
      fetchLatestPdpAudit(extId)
        .then((res) => {
          if (res.ok && res.audit) {
            setPdpAudit(res.audit);
            saveLocalPdpAudit(res.audit);
            if (res.audit.product?.title) setCompareQuery(res.audit.product.title);
          }
        })
        .catch(() => {});
    }
  }, []);

  useEffect(() => {
    setActivePageContext({
      pageType: 'pdp_buyer',
      productTitle: pdpAudit?.product?.title || '',
      pdpAudit,
      bundle
    });
  }, [pdpAudit, bundle, setActivePageContext]);

  async function handleRefreshPdpFromExtension() {
    setSyncingPdp(true);
    const res = await fetchLatestPdpAudit();
    setSyncingPdp(false);
    if (res.ok && res.audit) {
      setPdpAudit(res.audit);
      saveLocalPdpAudit(res.audit);
      if (res.audit.product?.title) setCompareQuery(res.audit.product.title);
    }
  }

  async function handleCheckCheapest4Mp(customTitle?: string) {
    const q = (customTitle || compareQuery || pdpAudit?.product?.title || '').trim();
    if (!q || comparing) return;
    setComparing(true);
    try {
      const res = await fetch('/api/ai/arbitrage-finder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: q,
          mode: 'buyer',
          referencePrice: pdpAudit?.product?.price || null
        })
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setCompareResult({
          summaryNote: data.summaryNote,
          recommendedAction: data.recommendedAction,
          savingsAmount: Number(data.savingsAmount || 0),
          marketplaceSummary: Array.isArray(data.marketplaceSummary) ? data.marketplaceSummary : [],
          matches: Array.isArray(data.matches) ? data.matches : []
        });
        setOfferPage(1);
      }
    } finally {
      setComparing(false);
    }
  }

  async function sendMessage(text: string) {
    const clean = text.trim();
    if (!clean || loading) return;

    const nextMessages: ChatMessage[] = [...messages, { role: 'user', content: clean }];
    setMessages(nextMessages);
    setInput('');
    setErrorMsg(null);
    setStatusNotice(null);
    setLoading(true);

    try {
      const res = await fetch('/api/assistant/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextMessages.map((m) => ({ role: m.role, content: m.content }))
        })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal memproses permintaan bundler.');
      }

      if (data.mode === 'CLARIFICATION') {
        const replyText = (data.questions || []).join('\n- ');
        setMessages([...nextMessages, { role: 'assistant', content: `Mohon klarifikasi singkat:\n- ${replyText}` }]);
        setQuickChips(data.quickChips || []);
      } else if (data.mode === 'BUNDLE_SYNTHESIS' && data.bundle) {
        setBundle(data.bundle);
        setQuickChips([]);
        setMessages([
          ...nextMessages,
          {
            role: 'assistant',
            content: `Paket "${data.bundle.title}" tersusun dengan ${data.bundle.items?.length || 0} item terverifikasi Gatekeeper.`
          }
        ]);
      }
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function handlePrepareCart() {
    if (!bundle || preparing) return;
    setPreparing(true);
    setErrorMsg(null);

    try {
      const res = await fetch(`/api/bundles/${encodeURIComponent(bundle.id)}/prepare-cart`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bundle })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Gagal memperbarui status paket.');
      }
      const readyBundle: AssistiveCartBundle = { ...bundle, status: 'READY_FOR_CHECKOUT' };
      setBundle(readyBundle);

      const extHand = await sendAssistiveCartToExtension(readyBundle);
      if (extHand.handled) {
        setStatusNotice(
          `Status READY_FOR_CHECKOUT terkirim ke Chrome Extension (${extHand.openedCount} tab produk dibuka & checklist varian tampil di Side Panel tanpa auto-checkout).`
        );
      } else {
        setStatusNotice(
          'Status paket ditandai READY_FOR_CHECKOUT. Buka Chrome Extension untuk membuka tab produk & checklist varian secara manual (tanpa auto-checkout).'
        );
      }
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setPreparing(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header (No Eyebrow Above H1) */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-[28px] font-bold text-[#1A1918] tracking-tight">
            Audit Produk, Pembanding 4 Marketplace &amp; AI Bundler
          </h1>
          <p className="text-sm text-[#52524C]">
            Validasi skor kelayakan deal sebelum membayar, cari harga termurah lintas marketplace, dan rakit paket sesuai anggaran.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRefreshPdpFromExtension}
            disabled={syncingPdp}
            className="btn-secondary text-xs min-h-[40px]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingPdp ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Tarik Audit PDP Extension</span>
          </button>
          <button
            type="button"
            onClick={() => openCopilotWithPrompt('Apakah produk PDP ini layak dibeli sekarang, dan apa risiko garansi atau variannya?')}
            className="btn-primary text-xs min-h-[40px]"
          >
            <Bot className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Tanya Copilot Pembeli</span>
          </button>
        </div>
      </section>

      {/* Pilar 1 & 3 Pembeli: Kelayakan Produk + Ringkasan Ulasan & Garansi (Zero Full-Orange Card) */}
      {pdpAudit && pdpAudit.product && (() => {
        const verdictMeta = mapVerdictLabel(pdpAudit.deal?.verdict);
        const altList = pdpAudit.alternatives || [];
        const prosList = pdpAudit.reviewSummary?.pros || [];
        const consList = pdpAudit.reviewSummary?.cons || [];
        return (
          <section aria-label="Audit Produk PDP dari Extension" className="ledger-highlight-card p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#E6E6E0]">
              <div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[#D44318] shrink-0" aria-hidden="true" />
                  <h2 className="text-base font-bold text-[#1A1918]">1. Cek Kelayakan Produk</h2>
                </div>
                <p className="text-xs text-[#52524C] mt-0.5">
                  Penilaian otomatis harga, ulasan pembeli, dan kejelasan garansi dari halaman produk aktif.
                </p>
              </div>
              {pdpAudit.deal && (
                <span className={`px-3 py-1 rounded-[8px] border font-bold text-xs tabular-nums ${verdictMeta.badgeCls}`}>
                  {verdictMeta.text} · Skor {pdpAudit.deal.dealScore}/100
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
              <div className="md:col-span-8 space-y-3">
                <div className="flex items-start gap-3">
                  <ProductThumbnail
                    storedImageUrl={pdpAudit.product.storedImageUrl}
                    imageUrl={pdpAudit.product.imageUrl}
                    title={pdpAudit.product.title}
                    marketplace={pdpAudit.marketplace}
                    size="lg"
                  />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <MarketplaceBadge marketplace={pdpAudit.marketplace} />
                      {pdpAudit.product.seller && (
                        <span className="text-xs font-medium text-[#52524C]">{pdpAudit.product.seller}</span>
                      )}
                    </div>
                    <h3 className="font-bold text-base text-[#1A1918]">{pdpAudit.product.title}</h3>
                    <div className="text-2xl sm:text-[28px] leading-none display-num text-[#1A1918]">
                      {formatRp(pdpAudit.product.price)}
                    </div>
                  </div>
                </div>
                {pdpAudit.deal?.verdictReason && (
                  <p className="text-xs text-[#52524C] leading-relaxed">{pdpAudit.deal.verdictReason}</p>
                )}

                {pdpAudit.deal && (
                  <div className="grid grid-cols-3 gap-3 pt-1">
                    {[
                      { label: 'Harga', val: pdpAudit.deal.priceScore ?? 0 },
                      { label: 'Ulasan', val: pdpAudit.deal.reviewScore ?? 0 },
                      { label: 'Garansi', val: pdpAudit.deal.warrantyScore ?? 0 }
                    ].map((metric) => (
                      <div key={metric.label} className="ledger-subcard p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-medium text-[#52524C]">{metric.label}</span>
                          <span className="font-bold text-[#1A1918] tabular-nums">{metric.val}%</span>
                        </div>
                        <div className="h-2 rounded-full hatch-neutral overflow-hidden">
                          <div
                            className="h-full hatch-vermilion rounded-full"
                            style={{ width: `${Math.max(0, Math.min(100, metric.val))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="md:col-span-4 flex flex-col gap-2">
                <a
                  href={pdpAudit.product.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-secondary text-xs min-h-[38px]"
                >
                  <span>Buka Halaman Produk</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
                <button
                  type="button"
                  onClick={() => void handleCheckCheapest4Mp(pdpAudit.product.title)}
                  disabled={comparing}
                  className="btn-secondary text-xs min-h-[38px]"
                >
                  <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{comparing ? 'Mencari Termurah…' : 'Cek Harga 4 Marketplace'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    openProjectPickerModal({
                      product: {
                        url: pdpAudit.product.url,
                        title: pdpAudit.product.title,
                        price: pdpAudit.product.price,
                        marketplace: pdpAudit.marketplace,
                        imageUrl: pdpAudit.product.imageUrl ?? null,
                        storedImageUrl: pdpAudit.product.storedImageUrl ?? null,
                        shopName: pdpAudit.product.seller || null,
                        rating: pdpAudit.product.rating ?? null,
                        reviewCount: pdpAudit.product.reviewCount ?? 0,
                        soldCount: pdpAudit.product.soldCount ?? 0
                      }
                    })
                  }
                  className="btn-secondary text-xs min-h-[38px]"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>+ Riset Produk</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    sendMessage(
                      `Carikan paket atau alternatif untuk "${pdpAudit.product.title.slice(0, 50)}" dengan budget ${formatRp(pdpAudit.product.price)}`
                    )
                  }
                  className="btn-primary text-xs min-h-[38px]"
                >
                  <span>Cari Alternatif di Asisten</span>
                </button>
              </div>
            </div>

            {/* Pilar 3 Pembeli: Ringkasan Ulasan & Garansi */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-[#E6E6E0] text-xs">
              <div className="ledger-subcard p-4 space-y-2">
                <div className="font-bold text-[#1A1918]">3. Ringkasan Ulasan Pembeli</div>
                {prosList.length === 0 && consList.length === 0 ? (
                  <p className="text-[#52524C]">
                    Buka bagian ulasan pada halaman produk agar poin kelebihan dan kekurangan ikut terekam.
                  </p>
                ) : (
                  <div className="space-y-1.5 text-[#52524C]">
                    {prosList.slice(0, 2).map((item, idx) => (
                      <p key={`pro-${idx}`} className="text-[#166534]">
                        + {typeof item === 'string' ? item : item.text}
                      </p>
                    ))}
                    {consList.slice(0, 2).map((item, idx) => (
                      <p key={`con-${idx}`} className="text-[#92400E]">
                        - {typeof item === 'string' ? item : item.text}
                      </p>
                    ))}
                  </div>
                )}
              </div>

              <div className="ledger-subcard p-4 space-y-2">
                <div className="font-bold text-[#1A1918]">Status Garansi Produk</div>
                <p className="text-[#52524C]">
                  {pdpAudit.warranty?.type
                    ? `${pdpAudit.warranty.type}${pdpAudit.warranty.duration ? ` (${pdpAudit.warranty.duration})` : ''}`
                    : 'Keterangan garansi belum tertulis jelas; periksa deskripsi toko dan simpan video unboxing.'}
                </p>
                {altList.length > 0 && (
                  <p className="text-[11px] font-semibold text-[#1A1918] tabular-nums">
                    {altList.length} alternatif marketplace tercatat pada audit terakhir.
                  </p>
                )}
              </div>
            </div>
          </section>
        );
      })()}

      {/* Arsip & Analisis Lengkap Ulasan Pembeli Tersimpan */}
      {(pdpAudit?.product || Object.keys(reviewIntelligenceMap).length > 0) && (
        <ReviewAuditStudio
          entityType="product"
          entityTitle={pdpAudit?.product?.title || Object.values(reviewIntelligenceMap)[0]?.entityTitle || 'Produk Tersimpan'}
          marketplace={pdpAudit?.marketplace || Object.values(reviewIntelligenceMap)[0]?.marketplace || 'shopee'}
          sourceUrl={pdpAudit?.product?.url || Object.values(reviewIntelligenceMap)[0]?.sourceUrl || null}
          imageUrl={pdpAudit?.product?.imageUrl || null}
          storedImageUrl={pdpAudit?.product?.storedImageUrl || Object.values(reviewIntelligenceMap)[0]?.storedImageUrl || null}
          sellingPrice={pdpAudit?.product?.price || 0}
          seedReviews={pdpAudit?.product?.reviews || []}
        />
      )}

      {/* Pilar 2 Pembeli: Perbandingan Harga 4 Marketplace */}
      <section className="ledger-card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#1A1918] flex items-center gap-2">
              <Globe className="w-4 h-4 text-[#D44318]" aria-hidden="true" />
              <span>2. Perbandingan Harga 4 Marketplace</span>
            </h2>
            <p className="text-xs text-[#52524C] mt-0.5">
              Bandingkan penawaran serupa di Shopee, Tokopedia, Lazada, dan Blibli sebelum memutuskan membeli.
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleCheckCheapest4Mp();
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <input
            type="text"
            value={compareQuery}
            onChange={(e) => setCompareQuery(e.target.value)}
            placeholder="Ketik nama produk atau merek, mis. Earbuds Anker R50i"
            aria-label="Nama produk untuk dicek di 4 marketplace"
            className="field-input flex-1"
          />
          <button type="submit" disabled={comparing || !compareQuery.trim()} className="btn-primary text-xs shrink-0">
            {comparing ? 'Menyisir Harga…' : 'Bandingkan 4 Marketplace'}
          </button>
        </form>

        <MarketplaceSearchProgress active={comparing} query={compareQuery || pdpAudit?.product?.title} />

        {compareResult && (() => {
          const allOffers = compareResult.matches || [];
          const { pageItems: pagedOffers, safePage: safeOfferPage } = paginateItems(
            allOffers,
            offerPage,
            offerPageSize
          );
          return (
            <div className="space-y-4 pt-2 border-t border-[#E6E6E0] text-xs">
              <div className="ledger-subcard p-4 space-y-1">
                <p className="font-semibold text-[#1A1918]">{compareResult.summaryNote}</p>
                <p className="text-[#52524C]">{compareResult.recommendedAction}</p>
              </div>
              <FourMarketResultsGrid
                summary={compareResult.marketplaceSummary}
                referencePrice={pdpAudit?.product?.price || null}
                searchQuery={compareQuery || pdpAudit?.product?.title || ''}
              />

              {allOffers.length > 0 && (
                <div className="space-y-3">
                  <div className="overflow-x-auto border border-[#E6E6E0] rounded-[12px]">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#F9F9F7] border-b border-[#E6E6E0] text-[#52524C]">
                          <th className="p-3 font-semibold">Marketplace</th>
                          <th className="p-3 font-semibold">Nama Produk</th>
                          <th className="p-3 font-semibold text-right">Harga</th>
                          <th className="p-3 font-semibold text-right">Tautan</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E6E6E0]">
                        {pagedOffers.map((item, idx) => (
                          <tr key={`${item.url}-${idx}`} className="bg-white hover:bg-[#F9F9F7]">
                            <td className="p-3">
                              <MarketplaceBadge marketplace={item.marketplace} />
                            </td>
                            <td className="p-3 font-medium text-[#1A1918]">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <ProductThumbnail
                                  imageUrl={item.imageUrl}
                                  title={item.title}
                                  marketplace={item.marketplace}
                                  size="sm"
                                />
                                <span className="line-clamp-2">{item.title}</span>
                              </div>
                            </td>
                            <td className="p-3 text-right font-semibold text-[#1A1918] tabular-nums whitespace-nowrap">
                              {item.price ? formatRp(item.price) : 'Lihat toko'}
                            </td>
                            <td className="p-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-2 justify-end">
                                <button
                                  type="button"
                                  onClick={() =>
                                    openProjectPickerModal({
                                      product: {
                                        url: item.url,
                                        title: item.title,
                                        price: item.price || 0,
                                        marketplace: item.marketplace.toLowerCase(),
                                        imageUrl: item.imageUrl ?? null,
                                        sourceKeyword: compareQuery
                                      }
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-[#E6E6E0] bg-white hover:border-[#1A1918] text-[11px] font-semibold text-[#1A1918]"
                                >
                                  <Plus className="w-3 h-3" aria-hidden="true" />
                                  <span>Riset Produk</span>
                                </button>
                                <a
                                  href={item.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="font-semibold text-[#D44318] hover:underline"
                                >
                                  Buka
                                </a>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <LedgerPagination
                    totalItems={allOffers.length}
                    currentPage={safeOfferPage}
                    pageSize={offerPageSize}
                    onPageChange={setOfferPage}
                    onPageSizeChange={(sz) => {
                      setOfferPageSize(sz);
                      setOfferPage(1);
                    }}
                    itemLabel="penawaran"
                  />
                </div>
              )}
            </div>
          );
        })()}
      </section>
    </div>
  );
}
