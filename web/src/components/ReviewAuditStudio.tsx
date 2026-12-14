'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Database,
  MessageSquareText,
  PackageCheck,
  Search,
  Sparkles,
  Star,
  ThumbsDown,
  ThumbsUp
} from 'lucide-react';
import {
  classifyReviewAspects,
  computeRatingDistribution,
  computeSentimentScore,
  computeShopReviewBreakdown,
  makeReviewEntityKey,
  normalizeReviewItems,
  SHOP_REVIEW_ASPECT_RULES,
  type ReviewIntelligenceRecord,
  type ReviewItem,
  type ShopAspectId
} from '@/lib/review-intelligence-store';
import { LedgerPagination, paginateItems } from '@/components/LedgerPagination';
import { MarketplaceBadge } from '@/components/MarketplaceBadge';
import { ProductThumbnail } from '@/components/ProductThumbnail';
import { TitleGeneratorModal } from '@/components/TitleGeneratorModal';
import { useWorkspace } from '@/components/WorkspaceContext';

interface ReviewAuditStudioProps {
  entityType: 'product' | 'shop';
  entityKey?: string;
  entityTitle: string;
  marketplace: string;
  sourceUrl?: string | null;
  imageUrl?: string | null;
  storedImageUrl?: string | null;
  sellingPrice?: number;
  marketMedianPrice?: number | null;
  seedReviews?: Array<{
    text?: string;
    comment?: string;
    author?: string | null;
    rating?: number;
    starRating?: number;
    variant?: string | null;
    productTitle?: string | null;
  }>;
  sampleProducts?: string[];
  hideArchiveSelector?: boolean;
  onRecordSaved?: (rec: ReviewIntelligenceRecord) => void;
}

type ReviewTabFilter = 'all' | 'complaints' | 'praises';

export function ReviewAuditStudio({
  entityType,
  entityKey: explicitKey,
  entityTitle,
  marketplace,
  sourceUrl,
  imageUrl,
  storedImageUrl,
  sellingPrice = 0,
  marketMedianPrice = null,
  seedReviews = [],
  sampleProducts = [],
  hideArchiveSelector = false,
  onRecordSaved
}: ReviewAuditStudioProps) {
  const { reviewIntelligenceMap, saveReviewIntelligence } = useWorkspace();

  const [selectedArchiveKey, setSelectedArchiveKey] = useState<string>('');

  const archiveList = useMemo(
    () =>
      Object.values(reviewIntelligenceMap).sort((a, b) =>
        String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
      ),
    [reviewIntelligenceMap]
  );

  const resolvedKey = useMemo(
    () =>
      explicitKey && explicitKey.trim()
        ? explicitKey.trim().replace(/\/+$/, '')
        : makeReviewEntityKey(entityType, sourceUrl || entityTitle || 'default', marketplace),
    [explicitKey, entityType, sourceUrl, entityTitle, marketplace]
  );

  const storedRecord = useMemo(() => {
    if (selectedArchiveKey && reviewIntelligenceMap[selectedArchiveKey]) {
      return reviewIntelligenceMap[selectedArchiveKey];
    }
    if (reviewIntelligenceMap[resolvedKey]) {
      return reviewIntelligenceMap[resolvedKey];
    }
    const cleanUrl = String(sourceUrl || '').trim().split('?')[0].split('#')[0].replace(/\/+$/, '').toLowerCase();
    const cleanTitle = String(entityTitle || '').trim().toLowerCase();
    const found = archiveList.find((rec) => {
      const recUrl = String(rec.sourceUrl || '').trim().split('?')[0].split('#')[0].replace(/\/+$/, '').toLowerCase();
      if (cleanUrl && recUrl && recUrl === cleanUrl) return true;
      if (cleanTitle && cleanTitle.length >= 6 && String(rec.entityTitle || '').trim().toLowerCase() === cleanTitle) {
        return true;
      }
      return false;
    });
    return found || null;
  }, [selectedArchiveKey, reviewIntelligenceMap, resolvedKey, sourceUrl, entityTitle, archiveList]);

  const effectiveTitle = storedRecord?.entityTitle || entityTitle;
  const effectiveMarketplace = storedRecord?.marketplace || marketplace;
  const effectiveSourceUrl = storedRecord?.sourceUrl || sourceUrl || null;
  const effectiveKey = storedRecord?.entityKey || resolvedKey;

  const [tabFilter, setTabFilter] = useState<ReviewTabFilter>('all');
  const [aspectFilter, setAspectFilter] = useState<ShopAspectId | 'all'>('all');
  const [revPage, setRevPage] = useState(1);
  const [manualText, setManualText] = useState('');
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedSeo, setCopiedSeo] = useState(false);
  const [titleModalOpen, setTitleModalOpen] = useState(false);

  const normalizedSeedReviews = useMemo(
    () => normalizeReviewItems(seedReviews as unknown as Array<Record<string, unknown>>),
    [seedReviews]
  );

  const effectiveReviews: ReviewItem[] = useMemo(() => {
    return normalizeReviewItems([
      ...((storedRecord?.reviews || []) as unknown as Array<Record<string, unknown>>),
      ...(normalizedSeedReviews as unknown as Array<Record<string, unknown>>)
    ]);
  }, [storedRecord, normalizedSeedReviews]);

  const ratingDist = useMemo(() => {
    if (storedRecord?.ratingDistribution && effectiveReviews.length === 0) {
      return storedRecord.ratingDistribution;
    }
    return computeRatingDistribution(effectiveReviews);
  }, [storedRecord?.ratingDistribution, effectiveReviews]);

  const sentimentScore = useMemo(() => {
    if (typeof storedRecord?.aiSummary?.sentimentScore === 'number' && storedRecord.aiSummary.sentimentScore > 0) {
      return storedRecord.aiSummary.sentimentScore;
    }
    return computeSentimentScore(effectiveReviews, ratingDist);
  }, [storedRecord?.aiSummary?.sentimentScore, effectiveReviews, ratingDist]);

  const shopBreakdown = useMemo(
    () => computeShopReviewBreakdown(effectiveReviews),
    [effectiveReviews]
  );

  const filteredReviews = useMemo(() => {
    let base = effectiveReviews;
    if (tabFilter === 'complaints') {
      base = base.filter((r) => (r.rating || 5) <= 2);
    } else if (tabFilter === 'praises') {
      base = base.filter((r) => (r.rating || 0) >= 4);
    }
    if (aspectFilter !== 'all') {
      base = base.filter((r) => classifyReviewAspects(r.comment).includes(aspectFilter));
    }
    return base;
  }, [effectiveReviews, tabFilter, aspectFilter]);

  useEffect(() => {
    setRevPage(1);
  }, [tabFilter, aspectFilter, effectiveKey]);

  const { pageItems: pagedReviews, safePage: safeRevPage } = useMemo(
    () => paginateItems(filteredReviews, revPage, 6),
    [filteredReviews, revPage]
  );

  const totalDistCount =
    (ratingDist['1'] || 0) +
    (ratingDist['2'] || 0) +
    (ratingDist['3'] || 0) +
    (ratingDist['4'] || 0) +
    (ratingDist['5'] || 0);

  const aiSummary = storedRecord?.aiSummary;
  const complaintsCount = (ratingDist['1'] || 0) + (ratingDist['2'] || 0);
  const praisesCount = (ratingDist['4'] || 0) + (ratingDist['5'] || 0);

  const sourceBadgeLabel =
    storedRecord?.source === 'cloud'
      ? 'Tersimpan di Database'
      : storedRecord?.source === 'exa'
        ? 'Bukti Exa + AI'
        : effectiveReviews.length > 0
          ? 'Panen Ekstensi'
          : 'Siap Dipindai';

  function parseManualReviewLines(raw: string): ReviewItem[] {
    return raw
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length >= 4)
      .slice(0, 30)
      .map((line) => {
        const pipeIdx = line.indexOf('|');
        const variant =
          pipeIdx > 0
            ? line.slice(0, pipeIdx).replace(/^(?:variasi|varian)\s*:\s*/i, '').trim()
            : null;
        const comment = pipeIdx > 0 ? line.slice(pipeIdx + 1).trim() : line;
        const isPos =
          /bagus|nyaman|adem|oke|sesuai|mantap|rapi/i.test(comment) &&
          !/tidak|kurang|cacat|rusak|salah|tipis|penyok|bocor/i.test(comment);
        return {
          comment,
          variant: variant || null,
          rating: isPos ? 5 : 2,
          source: 'manual'
        };
      });
  }

  async function handleRunAudit(autoFetchReviews: boolean) {
    if (!effectiveTitle.trim() && sampleProducts.length === 0) {
      setErrorMsg('Pilih produk atau toko terlebih dahulu sebelum memindai ulasan.');
      return;
    }

    const manualParsed = parseManualReviewLines(manualText);
    const inputReviews = manualParsed.length > 0 ? manualParsed : effectiveReviews;

    if (!autoFetchReviews && inputReviews.length === 0) {
      setErrorMsg(
        'Belum ada ulasan tersimpan. Klik "Pindai Ulasan Nyata (Exa + AI)" atau tempel ulasan pembeli asli terlebih dahulu.'
      );
      return;
    }

    setLoadingAudit(true);
    setErrorMsg(null);
    setStatusNote(null);

    try {
      const resp = await fetch('/api/ai/review-auditor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productTitle: effectiveTitle.trim(),
          entityType,
          entityKey: effectiveKey,
          sourceUrl: effectiveSourceUrl,
          storedImageUrl: storedRecord?.storedImageUrl || storedImageUrl || imageUrl || null,
          persistToDb: true,
          sampleProducts,
          marketplace: effectiveMarketplace,
          price: sellingPrice,
          marketMedianPrice,
          autoFetchReviews,
          reviews: inputReviews
        })
      });
      const json = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        evidenceStatus?: string;
        anomalyNote?: string;
        reviewRecord?: ReviewIntelligenceRecord;
      };
      if (!resp.ok || !json.ok) {
        throw new Error(json.error || 'Gagal menjalankan audit ulasan.');
      }

      if (json.evidenceStatus === 'NO_REAL_REVIEWS_FOUND') {
        setStatusNote(
          json.anomalyNote ||
            'Belum ditemukan ulasan pembeli nyata pada indeks publik maupun panen lokal. Buka halaman produk/toko via Chrome Extension lalu klik Simpan agar ulasan terpanen otomatis.'
        );
        return;
      }

      if (json.reviewRecord) {
        const saved = saveReviewIntelligence({
          ...json.reviewRecord,
          storedImageUrl: json.reviewRecord.storedImageUrl || storedImageUrl || imageUrl || null
        });
        onRecordSaved?.(saved);
        setStatusNote(
          `Audit selesai: ${saved.totalReviewsCaptured} ulasan nyata dianalisis & disimpan ke pusat ulasan.`
        );
      }
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setLoadingAudit(false);
    }
  }

  async function handleCopySeo() {
    if (!aiSummary?.seoTitle) return;
    const text = [
      `Judul SEO: ${aiSummary.seoTitle}`,
      '',
      'Keunggulan Utama:',
      ...(aiSummary.fiveUsp || []).map((u, i) => `${i + 1}. ${u}`)
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSeo(true);
      window.setTimeout(() => setCopiedSeo(false), 2200);
    } catch {
      // Abaikan clipboard error
    }
  }

  return (
    <section className="ledger-card p-6 space-y-5">
      {/* Header Studio */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#E6E6E0]">
        <div className="flex items-start gap-3 min-w-0">
          <ProductThumbnail
            storedImageUrl={storedRecord?.storedImageUrl || storedImageUrl}
            imageUrl={imageUrl}
            title={effectiveTitle || 'Ulasan Produk'}
            marketplace={effectiveMarketplace}
            size="md"
          />
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <MarketplaceBadge marketplace={effectiveMarketplace || 'shopee'} />
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#F9F9F7] border border-[#E6E6E0] text-[11px] font-semibold text-[#52524C]">
                <Database className="w-3 h-3 text-[#D44318]" aria-hidden="true" />
                <span>{sourceBadgeLabel}</span>
              </span>
            </div>
            <h2 className="text-base font-bold text-[#1A1918] truncate">
              Pusat Ulasan Nyata &amp; Strategi Listing: {effectiveTitle || 'Belum Dipilih'}
            </h2>
            <p className="text-xs text-[#52524C]">
              Menampilkan suara pembeli asli bintang 1 sampai 5, ringkasan keluhan otomatis AI, dan draf judul SEO tanpa data contoh fiktif.
            </p>
            {!hideArchiveSelector && archiveList.length > 0 && (
              <div className="pt-1 flex items-center gap-2 flex-wrap">
                <label htmlFor="reviewArchiveSelect" className="text-[11px] font-semibold text-[#52524C]">
                  Arsip Ulasan Tersimpan ({archiveList.length}):
                </label>
                <select
                  id="reviewArchiveSelect"
                  value={selectedArchiveKey || storedRecord?.entityKey || ''}
                  onChange={(e) => setSelectedArchiveKey(e.target.value)}
                  className="text-xs bg-white border border-[#E6E6E0] rounded-lg px-2.5 py-1 text-[#1A1918] max-w-[280px]"
                >
                  {!storedRecord && <option value="">Target aktif ({entityTitle || 'Belum dipilih'})</option>}
                  {archiveList.map((rec) => (
                    <option key={rec.entityKey} value={rec.entityKey}>
                      [{(rec.marketplace || 'shopee').toUpperCase()}] {rec.entityTitle.slice(0, 42)} ({rec.totalReviewsCaptured || rec.reviews.length} ulasan)
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setTitleModalOpen(true)}
            className="btn-secondary text-xs min-h-[40px]"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#D44318]" aria-hidden="true" />
            <span>Pengaturan Generate Judul</span>
          </button>
          <button
            type="button"
            disabled={loadingAudit}
            onClick={() => void handleRunAudit(true)}
            className="btn-secondary text-xs min-h-[40px]"
          >
            <Search className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{loadingAudit ? 'Memindai…' : 'Pindai Ulasan Nyata (Exa + AI)'}</span>
          </button>
          <button
            type="button"
            disabled={loadingAudit}
            onClick={() => void handleRunAudit(false)}
            className="btn-primary text-xs min-h-[40px]"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{loadingAudit ? 'Menganalisis…' : 'Ringkas AI & Simpan ke DB'}</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div role="alert" className="p-3.5 rounded-[12px] bg-[#FDECEC] border border-red-200 text-xs text-[#B91C1C]">
          {errorMsg}
        </div>
      )}

      {statusNote && (
        <div className="p-3.5 rounded-[12px] bg-[#F9F9F7] border border-[#E6E6E0] text-xs text-[#1A1918]">
          {statusNote}
        </div>
      )}

      {/* Ringkasan Eksekutif & Distribusi Bintang */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 ledger-subcard p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="text-xs font-semibold text-[#52524C]">Skor Sentimen Pembeli</span>
              <div className="text-3xl display-num text-[#1A1918] mt-0.5">
                {effectiveReviews.length > 0 ? `${sentimentScore}/100` : '-'}
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-white border border-[#E6E6E0] text-xs font-semibold text-[#1A1918] tabular-nums">
              {effectiveReviews.length} ulasan tercatat
            </span>
          </div>

          <div className="space-y-1.5 pt-1">
            {(['5', '4', '3', '2', '1'] as const).map((starKey) => {
              const count = ratingDist[starKey] || 0;
              const pct = totalDistCount > 0 ? Math.round((count / totalDistCount) * 100) : 0;
              const isLow = starKey === '1' || starKey === '2';
              return (
                <div key={starKey} className="flex items-center gap-2 text-[11px] tabular-nums">
                  <span className="w-10 font-semibold text-[#52524C] inline-flex items-center gap-0.5 shrink-0">
                    <Star className="w-3 h-3 text-[#D44318]" aria-hidden="true" />
                    <span>{starKey}</span>
                  </span>
                  <div className="flex-1 h-2 rounded-full hatch-neutral overflow-hidden">
                    <div
                      className={`h-full rounded-full ${isLow ? 'hatch-vermilion' : 'bg-[#1A1918]'}`}
                      style={{ width: `${Math.max(count > 0 ? 4 : 0, pct)}%` }}
                    />
                  </div>
                  <span className="w-12 text-right font-medium text-[#52524C]">{count}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-7 ledger-subcard p-4 space-y-3 flex flex-col justify-between">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#1A1918]">Ringkasan Eksekutif AI</h3>
              {aiSummary?.seoTitle && (
                <button
                  type="button"
                  onClick={handleCopySeo}
                  className="btn-secondary text-[11px] px-3 py-1 min-h-[32px]"
                >
                  {copiedSeo ? <Check className="w-3 h-3" aria-hidden="true" /> : <Copy className="w-3 h-3" aria-hidden="true" />}
                  <span>{copiedSeo ? 'Tersalin' : 'Salin Draf SEO'}</span>
                </button>
              )}
            </div>
            <p className="text-xs text-[#52524C] leading-relaxed">
              {aiSummary?.executiveSummary ||
                (effectiveReviews.length > 0
                  ? `Tersedia ${effectiveReviews.length} ulasan pembeli nyata. Klik "Ringkas AI & Simpan ke DB" untuk menyusun peta keluhan, judul SEO, dan 5 keunggulan produk.`
                  : 'Belum ada ringkasan AI karena ulasan pembeli nyata belum tersedia. Panen otomatis terjadi saat Anda menyimpan produk/toko dari Chrome Extension atau klik tombol Pindai Ulasan Nyata.')}
            </p>
          </div>

          {aiSummary?.seoTitle && (
            <div className="p-3 rounded-[10px] bg-white border border-[#E6E6E0] space-y-1">
              <div className="text-[11px] font-semibold text-[#52524C]">Usulan Judul SEO Marketplace</div>
              <div className="text-xs font-bold text-[#1A1918]">{aiSummary.seoTitle}</div>
            </div>
          )}
        </div>
      </div>

      {/* Bedah Aspek Ulasan (Produk & Toko) + Performa Per-Produk (Khusus Toko) */}
      {effectiveReviews.length > 0 && (
        <div className={`grid grid-cols-1 ${entityType === 'shop' ? 'lg:grid-cols-12' : ''} gap-4`}>
          <div className={`${entityType === 'shop' ? 'lg:col-span-6' : ''} ledger-subcard p-4 space-y-3`}>
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#1A1918]">
                  {entityType === 'shop' ? 'Bedah Aspek Operasional Toko' : 'Peta 5 Aspek Keluhan & Pujian Pembeli'}
                </h3>
                <p className="text-[11px] text-[#52524C]">
                  Klasifikasi otomatis berdasarkan kata kunci nyata dalam {effectiveReviews.length} ulasan pembeli
                </p>
              </div>
              {shopBreakdown.topComplaintAspect && (
                <span className="px-2.5 py-0.5 rounded-full bg-[#FDECEC] text-[#B91C1C] text-[10px] font-bold shrink-0">
                  Rawan: {shopBreakdown.topComplaintAspect.label.split(' ')[0]}
                </span>
              )}
            </div>
            <div className={entityType === 'shop' ? 'space-y-2.5' : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3'}>
              {shopBreakdown.aspects.map((asp) => (
                <div key={asp.id} className="space-y-1 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#1A1918]">{asp.label}</span>
                    <span className="text-[#52524C] tabular-nums">
                      {asp.totalMentions > 0
                        ? `${asp.positiveCount} positif · ${asp.complaintCount} keluhan (${asp.positiveRatePct}%)`
                        : 'Belum disebut'}
                    </span>
                  </div>
                  <div className="h-2 rounded-full hatch-neutral overflow-hidden">
                    <div
                      className={`h-full rounded-full ${asp.complaintCount > asp.positiveCount ? 'hatch-vermilion' : 'bg-[#1A1918]'}`}
                      style={{ width: `${asp.totalMentions > 0 ? Math.max(6, asp.positiveRatePct) : 0}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {entityType === 'shop' && (
          <div className="lg:col-span-6 ledger-subcard p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#1A1918]">Performa Ulasan per Produk Toko</h3>
                <p className="text-[11px] text-[#52524C]">
                  Produk toko yang paling sering dikeluhkan atau dipuji pembeli
                </p>
              </div>
              <span className="text-[11px] font-semibold text-[#52524C] tabular-nums">
                {shopBreakdown.products.length} SKU terdeteksi
              </span>
            </div>
            {shopBreakdown.products.length === 0 ? (
              <p className="text-xs text-[#52524C]">
                Jalankan tombol &ldquo;Panen Ulasan Toko&rdquo; di ekstensi agar setiap ulasan terhubung ke nama produk asalnya.
              </p>
            ) : (
              <div className="space-y-2 max-h-[210px] overflow-y-auto pr-1">
                {shopBreakdown.products.slice(0, 6).map((prod) => (
                  <div
                    key={prod.productTitle}
                    className="p-2.5 rounded-[10px] bg-white border border-[#E6E6E0] flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-[#1A1918] truncate" title={prod.productTitle}>
                        {prod.productTitle}
                      </div>
                      <div className="text-[11px] text-[#52524C] tabular-nums">
                        {prod.total} ulasan · Rata-rata ★{prod.avgRating.toFixed(1)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 tabular-nums text-[10px] font-bold">
                      <span className="px-2 py-0.5 rounded-full bg-[#EBF7EE] text-[#166534]">
                        +{prod.praiseCount}
                      </span>
                      {prod.complaintCount > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-[#FDECEC] text-[#B91C1C]">
                          -{prod.complaintCount}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          )}
        </div>
      )}

      {/* Daftar Ulasan Nyata Pembeli & Rekomendasi */}
      {effectiveReviews.length === 0 ? (
        <div className="ledger-subcard p-6 text-center space-y-2">
          <MessageSquareText className="w-6 h-6 mx-auto text-[#52524C]" aria-hidden="true" />
          <p className="text-sm font-semibold text-[#1A1918]">Belum Ada Ulasan Nyata Tersimpan</p>
          <p className="text-xs text-[#52524C] max-w-xl mx-auto">
            Saat Anda membuka produk atau toko di Shopee maupun TikTok Shop / Tokopedia lalu menyimpannya lewat ekstensi, seluruh ulasan bintang 1 sampai 5 akan otomatis tersimpan ke database di sini.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Kolom Kiri: Kartu Ulasan Nyata Pembeli Berpaginasi */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {(
                  [
                    { id: 'all', label: `Semua (${effectiveReviews.length})` },
                    { id: 'complaints', label: `Keluhan ★1-2 (${complaintsCount})` },
                    { id: 'praises', label: `Pujian ★4-5 (${praisesCount})` }
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTabFilter(tab.id)}
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                      tabFilter === tab.id
                        ? 'bg-[#1A1918] text-white border-[#1A1918]'
                        : 'bg-[#F9F9F7] text-[#52524C] border-[#E6E6E0] hover:text-[#1A1918]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1 text-[11px]">
                <button
                  type="button"
                  onClick={() => setAspectFilter('all')}
                  className={`px-2.5 py-0.5 rounded-full font-semibold border transition-colors ${
                    aspectFilter === 'all'
                      ? 'bg-[#1A1918] text-white border-[#1A1918]'
                      : 'bg-white text-[#52524C] border-[#E6E6E0] hover:text-[#1A1918]'
                  }`}
                >
                  Semua Aspek
                </button>
                {SHOP_REVIEW_ASPECT_RULES.map((asp) => (
                  <button
                    key={asp.id}
                    type="button"
                    onClick={() => setAspectFilter(asp.id)}
                    className={`px-2.5 py-0.5 rounded-full font-semibold border transition-colors ${
                      aspectFilter === asp.id
                        ? 'bg-[#D44318] text-white border-[#D44318]'
                        : 'bg-white text-[#52524C] border-[#E6E6E0] hover:text-[#1A1918]'
                    }`}
                  >
                    {asp.label.split(' ')[0]}
                  </button>
                ))}
              </div>
            </div>

            {pagedReviews.length === 0 ? (
              <p className="ledger-subcard p-4 text-xs text-[#52524C]">
                Tidak ada ulasan pada kategori bintang ini.
              </p>
            ) : (
              <div className="space-y-2.5">
                {pagedReviews.map((rev, idx) => {
                  const isComplaint = (rev.rating || 5) <= 2;
                  return (
                    <article key={`${idx}-${rev.comment.slice(0, 16)}`} className="ledger-subcard p-3.5 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                              isComplaint
                                ? 'bg-[#FDECEC] text-[#B91C1C]'
                                : 'bg-[#EBF7EE] text-[#166534]'
                            }`}
                          >
                            Bintang {rev.rating || 5}
                          </span>
                          <span className="font-semibold text-[#1A1918]">
                            {rev.author || 'Pembeli Terverifikasi'}
                          </span>
                        </div>
                        {rev.variant && (
                          <span className="px-2 py-0.5 rounded-md bg-white border border-[#E6E6E0] text-[10px] text-[#52524C]">
                            Varian: {rev.variant}
                          </span>
                        )}
                      </div>
                      {rev.productTitle && (
                        <div className="text-[11px] font-medium text-[#52524C] truncate" title={rev.productTitle}>
                          Produk: {rev.productTitle}
                        </div>
                      )}
                      <p className="text-[#1A1918] leading-relaxed">{rev.comment}</p>
                    </article>
                  );
                })}
              </div>
            )}

            <LedgerPagination
              totalItems={filteredReviews.length}
              currentPage={safeRevPage}
              pageSize={6}
              onPageChange={setRevPage}
              itemLabel="ulasan"
            />
          </div>

          {/* Kolom Kanan: Keluhan Utama, 5 USP & Kemasan */}
          <div className="lg:col-span-5 space-y-3">
            {aiSummary?.topComplaints && aiSummary.topComplaints.length > 0 && (
              <div className="ledger-subcard p-4 space-y-2 text-xs">
                <div className="flex items-center gap-1.5 font-bold text-[#1A1918]">
                  <ThumbsDown className="w-3.5 h-3.5 text-[#D44318]" aria-hidden="true" />
                  <span>Keluhan Utama yang Perlu Ditutup</span>
                </div>
                <ul className="space-y-1.5 text-[#52524C] list-disc pl-4">
                  {aiSummary.topComplaints.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            )}

            {aiSummary?.topPraises && aiSummary.topPraises.length > 0 && (
              <div className="ledger-subcard p-4 space-y-2 text-xs">
                <div className="flex items-center gap-1.5 font-bold text-[#1A1918]">
                  <ThumbsUp className="w-3.5 h-3.5 text-[#00AA5B]" aria-hidden="true" />
                  <span>Hal yang Disukai Pembeli</span>
                </div>
                <ul className="space-y-1.5 text-[#52524C] list-disc pl-4">
                  {aiSummary.topPraises.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            )}

            {aiSummary?.fiveUsp && aiSummary.fiveUsp.length > 0 && (
              <div className="ledger-subcard p-4 space-y-2 text-xs">
                <div className="font-bold text-[#1A1918]">5 Poin Keunggulan Jualan (USP)</div>
                <ol className="space-y-1.5 text-[#52524C] list-decimal pl-4">
                  {aiSummary.fiveUsp.map((usp, i) => (
                    <li key={i}>{usp}</li>
                  ))}
                </ol>
              </div>
            )}

            {aiSummary?.packagingAdvice && aiSummary.packagingAdvice.length > 0 && (
              <div className="ledger-subcard p-4 space-y-2 text-xs">
                <div className="flex items-center gap-1.5 font-bold text-[#1A1918]">
                  <PackageCheck className="w-3.5 h-3.5 text-[#1A1918]" aria-hidden="true" />
                  <span>Saran Kemasan &amp; QC</span>
                </div>
                <ul className="space-y-1.5 text-[#52524C] list-disc pl-4">
                  {aiSummary.packagingAdvice.map((ad, i) => (
                    <li key={i}>{ad}</li>
                  ))}
                </ul>
              </div>
            )}

            {storedRecord?.evidenceSources && storedRecord.evidenceSources.length > 0 && (
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                {storedRecord.evidenceSources.map((src, i) => (
                  <a
                    key={i}
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1 rounded-full bg-white border border-[#E6E6E0] text-[#1A1918] hover:border-[#1A1918] truncate max-w-[240px]"
                  >
                    Bukti ({src.marketplace}): {src.title}
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Input Ulasan Manual Opsional (Progressive Disclosure) */}
      <details className="ledger-subcard p-3.5 text-xs">
        <summary className="font-semibold text-[#1A1918] cursor-pointer select-none">
          Tempel Ulasan Pembeli Asli Secara Manual (Opsional)
        </summary>
        <div className="pt-3 space-y-2.5">
          <textarea
            rows={4}
            value={manualText}
            onChange={(e) => setManualText(e.target.value)}
            placeholder={'Format per baris: "Variasi: Hitam XL | Jahitan bagian lengan kurang rapi"'}
            className="field-input py-2 text-xs"
          />
          <button
            type="button"
            disabled={loadingAudit || !manualText.trim()}
            onClick={() => void handleRunAudit(false)}
            className="btn-primary text-xs min-h-[38px]"
          >
            Analisis Ulasan yang Ditempel &amp; Simpan
          </button>
        </div>
      </details>
      <TitleGeneratorModal
        open={titleModalOpen}
        onClose={() => setTitleModalOpen(false)}
        contextLabel={entityTitle || 'Studio Ulasan'}
        marketplace={marketplace}
        initialTitle={aiSummary?.seoTitle || entityTitle}
        seedTitles={[entityTitle, ...(sampleProducts || [])].filter(Boolean)}
        competitorPrices={[sellingPrice, marketMedianPrice || 0].filter((p) => p > 0)}
      />
    </section>
  );
}
