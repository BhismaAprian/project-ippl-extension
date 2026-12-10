'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, RotateCcw, Sparkles, Wand2, X } from 'lucide-react';
import {
  composeSeoTitle,
  computeCompetitivePriceBand,
  extractCompetitorKeywords,
  type TitleBuilderKeywordRow
} from '@/lib/title-builder';
import { formatRp } from '@/lib/market-analytics';

interface TitleGeneratorModalProps {
  open: boolean;
  onClose: () => void;
  contextLabel: string;
  marketplace?: string;
  seedTitles: string[];
  competitorPrices: number[];
  initialTitle?: string;
}

interface TitleAiAnalysis {
  provider: string;
  score: number;
  verdict: string;
  strengths: string[];
  improvements: string[];
}

export function TitleGeneratorModal({
  open,
  onClose,
  contextLabel,
  marketplace = 'shopee',
  seedTitles,
  competitorPrices,
  initialTitle
}: TitleGeneratorModalProps) {
  const [keywords, setKeywords] = useState<TitleBuilderKeywordRow[]>([]);
  const [prefix, setPrefix] = useState('');
  const [infix, setInfix] = useState('');
  const [suffix, setSuffix] = useState('');
  const [manualOverride, setManualOverride] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [aiLoading, setAiLoading] = useState<'analyze' | 'rewrite' | null>(null);
  const [aiAnalysis, setAiAnalysis] = useState<TitleAiAnalysis | null>(null);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const titlesKey = useMemo(() => (seedTitles || []).slice(0, 30).join('|'), [seedTitles]);
  const priceBand = useMemo(() => computeCompetitivePriceBand(competitorPrices || []), [competitorPrices]);

  useEffect(() => {
    if (!open) return;
    const allTitles = initialTitle ? [initialTitle, ...(seedTitles || [])] : seedTitles || [];
    setKeywords(extractCompetitorKeywords(allTitles, 24));
    setManualOverride(null);
    setAiAnalysis(null);
    setAiNote(null);
    setAiError(null);
  }, [open, initialTitle, titlesKey]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const composed = useMemo(
    () =>
      composeSeoTitle({
        keywords,
        prefix,
        infix,
        suffix,
        minChars: 95,
        maxChars: 255
      }),
    [keywords, prefix, infix, suffix]
  );

  const activeTitle = manualOverride !== null ? manualOverride : composed.title;
  const activeCharCount = activeTitle.length;
  const activeStatusLabel =
    activeCharCount < 95
      ? `kurang ${95 - activeCharCount} char`
      : activeCharCount > 255
        ? `lebih ${activeCharCount - 255} char`
        : 'ideal';

  if (!open) return null;

  const primaryRow = keywords.find((k) => k.isPrimary) || null;
  const selectedRows = keywords.filter((k) => k.selected);

  function handleToggleSelect(targetKeyword: string) {
    setManualOverride(null);
    setKeywords((prev) =>
      prev.map((row) =>
        row.keyword === targetKeyword
          ? {
              ...row,
              selected: !row.selected,
              isPrimary: !row.selected ? row.isPrimary : false
            }
          : row
      )
    );
  }

  function handleSetPrimary(targetKeyword: string) {
    setManualOverride(null);
    setKeywords((prev) =>
      prev.map((row) => ({
        ...row,
        selected: row.keyword === targetKeyword ? true : row.selected,
        isPrimary: row.keyword === targetKeyword
      }))
    );
  }

  function handleResetComposition() {
    setManualOverride(null);
    const allTitles = initialTitle ? [initialTitle, ...(seedTitles || [])] : seedTitles || [];
    setKeywords(extractCompetitorKeywords(allTitles, 24));
    setPrefix('');
    setInfix('');
    setSuffix('');
    setAiAnalysis(null);
    setAiNote(null);
    setAiError(null);
  }

  async function handleCopyTitle() {
    if (!activeTitle) return;
    try {
      await navigator.clipboard.writeText(activeTitle);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Abaikan clipboard fallback error
    }
  }

  async function handleAiAction(action: 'analyze' | 'rewrite') {
    setAiLoading(action);
    setAiError(null);
    setAiNote(null);
    try {
      const resp = await fetch('/api/ai/title-builder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          currentTitle: activeTitle,
          primaryKeyword: primaryRow?.keyword || selectedRows[0]?.keyword || '',
          selectedKeywords: selectedRows.map((r) => r.keyword),
          prefix,
          infix,
          suffix,
          marketplace,
          priceBand: { p25: priceBand.p25, median: priceBand.median }
        })
      });
      const json = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        provider?: string;
        score?: number;
        verdict?: string;
        strengths?: string[];
        improvements?: string[];
        rewrittenTitle?: string;
        rationale?: string;
      };
      if (!resp.ok || !json.ok) {
        throw new Error(json.error || 'Gagal menjalankan bantuan AI judul.');
      }

      if (action === 'analyze') {
        setAiAnalysis({
          provider: json.provider || 'deterministic',
          score: json.score ?? 75,
          verdict: json.verdict || 'Analisis selesai.',
          strengths: json.strengths || [],
          improvements: json.improvements || []
        });
      } else if (json.rewrittenTitle) {
        setManualOverride(json.rewrittenTitle);
        setAiNote(json.rationale || 'Judul berhasil ditulis ulang dengan Gemini.');
      }
    } catch (err) {
      setAiError((err as Error).message);
    } finally {
      setAiLoading(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-[#161615]/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Pengaturan Generate Judul"
        className="w-full max-w-4xl bg-[#FFFFFF] border border-[#E7E6E1] rounded-[24px] shadow-[0_20px_50px_rgba(22,22,21,0.16)] overflow-hidden my-auto max-h-[92vh] flex flex-col"
      >
        {/* Top Modal Header */}
        <div className="px-5 py-4 border-b border-[#E7E6E1] flex items-center justify-between gap-3 bg-[#FAFAF8]">
          <div>
            <h2 className="text-base font-bold text-[#161615]">Pengaturan Generate Judul</h2>
            <p className="text-xs text-[#52524C] truncate max-w-xl">
              Susun judul SEO terukur &amp; patokan harga jual kompetitif untuk: {contextLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan generate judul"
            className="w-9 h-9 rounded-full bg-white border border-[#E7E6E1] hover:border-[#161615] inline-flex items-center justify-center text-[#161615]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Modal Body */}
        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Preview Box: HASIL GENERATE JUDUL */}
          <div className="rounded-[16px] border border-[#E7E6E1] bg-[#F9F9F7] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#52524C]">
                HASIL GENERATE JUDUL
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={aiLoading !== null}
                  onClick={() => void handleAiAction('analyze')}
                  className="btn-secondary text-xs min-h-[34px] px-3 py-1"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#D44318]" aria-hidden="true" />
                  <span>{aiLoading === 'analyze' ? 'Menganalisis...' : 'Analisis dengan AI'}</span>
                </button>
                <button
                  type="button"
                  disabled={aiLoading !== null}
                  onClick={() => void handleAiAction('rewrite')}
                  className="btn-primary text-xs min-h-[34px] px-3 py-1"
                >
                  <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{aiLoading === 'rewrite' ? 'Menulis...' : 'Tulis dengan Gemini'}</span>
                </button>
              </div>
            </div>

            <textarea
              value={activeTitle}
              onChange={(e) => setManualOverride(e.target.value)}
              rows={2}
              aria-label="Hasil generate judul SEO"
              className="w-full bg-white border border-[#E7E6E1] rounded-[12px] px-3.5 py-2.5 text-sm font-semibold text-[#161615] focus:outline-none focus:border-[#161615]"
              placeholder="Centang kata kunci di daftar kiri untuk menyusun judul otomatis..."
            />

            {aiError && (
              <div role="alert" className="text-xs text-[#B91C1C] bg-[#FDECEC] border border-red-200 rounded-[10px] px-3 py-2">
                {aiError}
              </div>
            )}

            {aiNote && (
              <div className="text-xs text-[#166534] bg-[#EBF7EE] border border-emerald-200 rounded-[10px] px-3 py-2">
                {aiNote}
              </div>
            )}

            {aiAnalysis && (
              <div className="rounded-[12px] bg-white border border-[#E7E6E1] p-3 text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-[#161615]">
                    Skor SEO: {aiAnalysis.score}/100 ({aiAnalysis.provider})
                  </strong>
                  <span className="text-[#52524C]">{aiAnalysis.verdict}</span>
                </div>
                {aiAnalysis.improvements.length > 0 && (
                  <ul className="list-disc pl-4 text-[#52524C] space-y-0.5">
                    {aiAnalysis.improvements.map((imp, idx) => (
                      <li key={idx}>{imp}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Middle 2-Col Grid: Daftar Kata Kunci + Pengaturan Judul */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left 7 cols: Competitor Keyword Frequency Table */}
            <div className="lg:col-span-7 rounded-[16px] border border-[#E7E6E1] bg-white overflow-hidden flex flex-col">
              <div className="px-4 py-3 border-b border-[#E7E6E1] flex items-center justify-between gap-2 bg-[#FAFAF8]">
                <div>
                  <h3 className="text-sm font-bold text-[#161615]">Daftar Kata Kunci</h3>
                  <p className="text-[11px] text-[#52524C]">
                    Klik UTAMA untuk menempatkan kata kunci terpenting di posisi terdepan judul.
                  </p>
                </div>
                <span className="text-[11px] font-semibold text-[#52524C] tabular-nums">
                  {keywords.length} kata
                </span>
              </div>

              <div className="max-h-[260px] overflow-y-auto">
                {keywords.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#52524C]">
                    Belum ada kata kunci kompetitor untuk diekstrak.
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-[#F9F9F7] text-[#52524C] sticky top-0 border-b border-[#E7E6E1]">
                      <tr>
                        <th className="py-2 px-3 font-semibold w-14">PAKAI</th>
                        <th className="py-2 px-3 font-semibold">KATA KUNCI</th>
                        <th className="py-2 px-2 font-semibold text-center w-14">FREQ</th>
                        <th className="py-2 px-3 font-semibold text-right w-24">UTAMA</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E7E6E1]">
                      {keywords.map((row) => (
                        <tr key={row.keyword} className={row.isPrimary ? 'bg-[#FFF8F5]' : 'hover:bg-[#FAFAF8]'}>
                          <td className="py-2 px-3">
                            <input
                              type="checkbox"
                              checked={row.selected}
                              onChange={() => handleToggleSelect(row.keyword)}
                              aria-label={`Pakai kata kunci ${row.keyword}`}
                              className="w-4 h-4 accent-[#161615] cursor-pointer"
                            />
                          </td>
                          <td className="py-2 px-3 font-semibold text-[#161615]">{row.keyword}</td>
                          <td className="py-2 px-2 text-center tabular-nums text-[#52524C]">{row.freq}x</td>
                          <td className="py-2 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleSetPrimary(row.keyword)}
                              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                                row.isPrimary
                                  ? 'bg-[#D44318] text-white'
                                  : 'bg-[#F4F4F2] text-[#161615] border border-[#DCDCD4] hover:border-[#161615]'
                              }`}
                            >
                              {row.isPrimary ? 'Utama' : 'Pilih'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>

            {/* Right 5 cols: Pengaturan Judul */}
            <div className="lg:col-span-5 rounded-[16px] border border-[#E7E6E1] bg-white p-4 space-y-3.5">
              <div>
                <h3 className="text-sm font-bold text-[#161615]">Pengaturan Judul</h3>
                <p className="text-[11px] text-[#52524C]">
                  Tambahkan kata penguat daya tarik tanpa merusak susunan kata utama.
                </p>
              </div>

              <div className="rounded-[12px] bg-[#F9F9F7] border border-[#E7E6E1] p-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[#52524C]">Jumlah karakter</span>
                  <div className="flex items-center gap-1.5 tabular-nums">
                    <strong className="text-[#161615]">{activeCharCount}</strong>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        activeCharCount < 95
                          ? 'bg-[#FEF3C7] text-[#92400E]'
                          : activeCharCount > 255
                            ? 'bg-[#FDECEC] text-[#B91C1C]'
                            : 'bg-[#EBF7EE] text-[#166534]'
                      }`}
                    >
                      {activeStatusLabel}
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-between text-[#52524C]">
                  <span>Batas karakter</span>
                  <span className="font-semibold text-[#161615] tabular-nums">95 - 255</span>
                </div>
                <div className="flex items-center justify-between text-[#52524C]">
                  <span>Kata kunci dipakai</span>
                  <span className="font-semibold text-[#161615] tabular-nums">{selectedRows.length} kata</span>
                </div>
              </div>

              <div className="space-y-2.5 text-xs">
                <div>
                  <label htmlFor="tb-prefix" className="block font-semibold text-[#52524C] mb-1">
                    Kata Awalan
                  </label>
                  <input
                    id="tb-prefix"
                    type="text"
                    value={prefix}
                    onChange={(e) => {
                      setManualOverride(null);
                      setPrefix(e.target.value);
                    }}
                    placeholder="Contoh: Ready Stock"
                    className="field-input text-xs py-2"
                  />
                </div>
                <div>
                  <label htmlFor="tb-infix" className="block font-semibold text-[#52524C] mb-1">
                    Kata Sisipan
                  </label>
                  <input
                    id="tb-infix"
                    type="text"
                    value={infix}
                    onChange={(e) => {
                      setManualOverride(null);
                      setInfix(e.target.value);
                    }}
                    placeholder="Contoh: Original"
                    className="field-input text-xs py-2"
                  />
                </div>
                <div>
                  <label htmlFor="tb-suffix" className="block font-semibold text-[#52524C] mb-1">
                    Kata Akhiran
                  </label>
                  <input
                    id="tb-suffix"
                    type="text"
                    value={suffix}
                    onChange={(e) => {
                      setManualOverride(null);
                      setSuffix(e.target.value);
                    }}
                    placeholder="Contoh: Termurah"
                    className="field-input text-xs py-2"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Section: Rekomendasi Harga Jual */}
          <div className="rounded-[16px] border border-[#E7E6E1] bg-[#FAFAF8] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="text-xs font-bold text-[#161615]">Rekomendasi Harga Jual</div>
              <p className="text-xs text-[#52524C]">{priceBand.recommendationText}</p>
            </div>
            <div className="shrink-0 text-left sm:text-right">
              <div className="text-lg font-medium display-num text-[#D44318]">
                {priceBand.p25 > 0 && priceBand.median > 0
                  ? `${formatRp(priceBand.p25)} - ${formatRp(priceBand.median)}`
                  : '-'}
              </div>
              <div className="text-[11px] text-[#52524C] tabular-nums">
                Dari {priceBand.sampleCount} produk pembanding
              </div>
            </div>
          </div>
        </div>

        {/* Sticky Footer Actions */}
        <div className="px-5 py-3.5 border-t border-[#E7E6E1] bg-white flex flex-wrap items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-secondary text-xs min-h-[38px]">
            Tutup
          </button>
          <button type="button" onClick={handleResetComposition} className="btn-secondary text-xs min-h-[38px]">
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Generate Ulang</span>
          </button>
          <button type="button" onClick={() => void handleCopyTitle()} className="btn-primary text-xs min-h-[38px]">
            {copied ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
            <span>{copied ? 'Judul Tersalin' : 'Salin Judul'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
