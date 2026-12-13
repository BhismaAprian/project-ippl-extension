'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Script from 'next/script';
import { useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  Check,
  Clock,
  CreditCard,
  Crown,
  ExternalLink,
  RefreshCw,
  ShieldCheck
} from 'lucide-react';
import { useWorkspace } from '@/components/WorkspaceContext';
import type { PaymentTransactionSummary, SubscriptionSummary } from '@/lib/subscription';

const MIDTRANS_SANDBOX_SNAP_JS = 'https://app.sandbox.midtrans.com/snap/snap.js';
const MIDTRANS_SIMULATOR_URL = 'https://simulator.sandbox.midtrans.com/';

interface CheckoutApiResponse {
  ok?: boolean;
  mode?: 'midtrans_sandbox' | 'midtrans_production' | 'sandbox_simulation';
  isSandbox?: boolean;
  isGuest?: boolean;
  orderId?: string;
  grossAmount?: number;
  snapToken?: string;
  redirectUrl?: string | null;
  clientKeyConfigured?: boolean;
  note?: string;
  error?: string;
}

interface VerifyStatusApiResponse {
  ok?: boolean;
  orderId?: string;
  isSandbox?: boolean;
  isGuest?: boolean;
  transactionStatus?: string;
  paymentType?: string | null;
  grossAmount?: string | null;
  activatedPro?: boolean;
  currentPeriodEnd?: string | null;
  subscription?: SubscriptionSummary;
  error?: string;
}

const FREE_FEATURES = [
  'Panen Riset Pasar hingga 40 produk per kata kunci',
  'Maksimal 2 folder Riset Produk di ruang kerja',
  'Kalkulator HPP, ROAS & batas CPA 4 marketplace',
  'Cek Kelayakan Beli & perbandingan harga 4 marketplace',
  'Penyimpanan lokal Mode Tamu tanpa wajib login'
];

const PRO_FEATURES = [
  'Panen Riset Pasar hingga 250 produk per kata kunci',
  'Folder Riset Produk tanpa batas + simpan foto permanen',
  'Audit Keluhan Ulasan Bintang 1-5 & Generator Judul SEO AI',
  'Perbandingan Head-to-Head 2 Toko (VS) & Out-of-Stock Sniper',
  'Sinkronisasi penuh Supabase Cloud lintas perangkat'
];

function formatDateId(iso?: string | null): string {
  if (!iso) return '-';
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function formatRupiah(num: number): string {
  return `Rp ${Math.round(Number(num) || 0).toLocaleString('id-ID')}`;
}

function getTxStatusBadge(status: string): { label: string; className: string } {
  const s = String(status || 'pending').toLowerCase();
  if (s === 'settlement' || s === 'capture') {
    return {
      label: 'Lunas (Pro Aktif)',
      className: 'bg-[#EBF7EE] text-[#166534] border border-[#BBE5C8]'
    };
  }
  if (s === 'expire' || s === 'expired') {
    return {
      label: 'Kedaluwarsa',
      className: 'bg-[#F4F4F2] text-[#52524C] border border-[#E6E6E0]'
    };
  }
  if (s === 'cancel' || s === 'cancelled' || s === 'deny') {
    return {
      label: 'Dibatalkan',
      className: 'bg-[#FDECEC] text-[#B91C1C] border border-red-200'
    };
  }
  return {
    label: 'Menunggu Pembayaran',
    className: 'bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]'
  };
}

function PricingPageContent() {
  const searchParams = useSearchParams();
  const {
    authUser,
    subscription,
    subscriptionPlan,
    subscriptionStatus,
    recentPaymentTransactions,
    refreshSubscription,
    applyVerifiedSandboxSubscription,
    recordLocalPaymentTransaction
  } = useWorkspace();

  const [snapScriptReady, setSnapScriptReady] = useState(false);
  const [checkingOut, setCheckingOut] = useState(false);
  const [verifyingOrderId, setVerifyingOrderId] = useState<string | null>(null);
  const [activeOrder, setActiveOrder] = useState<CheckoutApiResponse | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'info' | 'error'; text: string } | null>(null);

  const midtransClientKey = process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY || '';

  const handleVerifyOrder = useCallback(
    async (orderId: string, silent = false) => {
      if (!orderId) return;
      setVerifyingOrderId(orderId);
      if (!silent) {
        setNotice({ type: 'info', text: `Memverifikasi status order ${orderId} ke Midtrans Sandbox...` });
      }
      try {
        const resp = await fetch('/api/payments/verify-status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId })
        });
        const json = (await resp.json()) as VerifyStatusApiResponse;

        if (json.ok && json.activatedPro && json.subscription) {
          applyVerifiedSandboxSubscription(json.subscription);
          recordLocalPaymentTransaction({
            orderId,
            grossAmount: Number(json.grossAmount) || 49000,
            paymentType: json.paymentType || null,
            transactionStatus: json.transactionStatus || 'settlement',
            createdAt: new Date().toISOString()
          });
          await refreshSubscription();
          setNotice({
            type: 'ok',
            text: `Pembayaran ${orderId} terverifikasi (${json.transactionStatus || 'settlement'}). Paket Pro aktif selama 30 hari.`
          });
        } else if (json.ok) {
          recordLocalPaymentTransaction({
            orderId,
            grossAmount: Number(json.grossAmount) || 49000,
            paymentType: json.paymentType || null,
            transactionStatus: json.transactionStatus || 'pending',
            createdAt: new Date().toISOString()
          });
          setNotice({
            type: 'info',
            text: `Status order ${orderId}: ${json.transactionStatus || 'pending'}. Selesaikan pembayaran di Midtrans Payment Simulator lalu klik Cek Status Pembayaran.`
          });
        } else {
          setNotice({
            type: 'error',
            text: json.error || `Order ${orderId} belum terkonfirmasi di server Midtrans Sandbox.`
          });
        }
      } catch (err) {
        setNotice({
          type: 'error',
          text: (err as Error).message || 'Gagal menghubungi endpoint verifikasi status pembayaran.'
        });
      } finally {
        setVerifyingOrderId(null);
      }
    },
    [applyVerifiedSandboxSubscription, recordLocalPaymentTransaction, refreshSubscription]
  );

  // Tangani redirect balik dari Midtrans finishUrl (?payment=finish&order_id=...)
  useEffect(() => {
    const finishOrderId = searchParams.get('order_id');
    const paymentState = searchParams.get('payment');
    if (finishOrderId && paymentState === 'finish') {
      void handleVerifyOrder(finishOrderId);
    }
  }, [searchParams, handleVerifyOrder]);

  function openSnapPopup(snapToken: string, orderId: string, redirectUrl?: string | null) {
    if (typeof window !== 'undefined' && window.snap && typeof window.snap.pay === 'function') {
      window.snap.pay(snapToken, {
        onSuccess: () => {
          void handleVerifyOrder(orderId);
        },
        onPending: () => {
          void handleVerifyOrder(orderId);
        },
        onError: () => {
          setNotice({
            type: 'error',
            text: `Pembayaran untuk ${orderId} gagal di Midtrans Sandbox. Silakan coba buat transaksi baru.`
          });
        },
        onClose: () => {
          setNotice({
            type: 'info',
            text: `Popup Midtrans ditutup untuk ${orderId}. Jika sudah membayar di simulator, klik Cek Status Pembayaran.`
          });
        }
      });
      return true;
    }
    if (redirectUrl && typeof window !== 'undefined') {
      window.open(redirectUrl, '_blank', 'noopener,noreferrer');
      setNotice({
        type: 'info',
        text: `Halaman pembayaran Midtrans dibuka di tab baru untuk ${orderId}. Setelah membayar, klik Cek Status Pembayaran.`
      });
      return true;
    }
    return false;
  }

  async function handleSubscribePro() {
    setCheckingOut(true);
    setNotice(null);
    try {
      const resp = await fetch('/api/payments/create-checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan: 'pro' })
      });
      const json = (await resp.json()) as CheckoutApiResponse;
      if (!resp.ok || !json.ok || !json.orderId) {
        setNotice({
          type: 'error',
          text: json.error || 'Gagal membuat transaksi Midtrans Snap Sandbox.'
        });
        return;
      }

      setActiveOrder(json);
      const newTx: PaymentTransactionSummary = {
        orderId: json.orderId,
        grossAmount: json.grossAmount || 49000,
        paymentType: null,
        transactionStatus: 'pending',
        snapToken: json.snapToken || null,
        redirectUrl: json.redirectUrl || null,
        createdAt: new Date().toISOString()
      };
      recordLocalPaymentTransaction(newTx);

      if (json.mode === 'sandbox_simulation') {
        setNotice({
          type: 'info',
          text: json.note || 'Kunci server Midtrans Sandbox belum dikonfigurasi; transaksi berjalan dalam mode simulasi.'
        });
        return;
      }

      if (json.snapToken) {
        openSnapPopup(json.snapToken, json.orderId, json.redirectUrl);
      }
    } catch (err) {
      setNotice({
        type: 'error',
        text: (err as Error).message || 'Kesalahan jaringan saat memulai checkout Midtrans.'
      });
    } finally {
      setCheckingOut(false);
    }
  }

  return (
    <div className="space-y-6 pb-10">
      <Script
        src={MIDTRANS_SANDBOX_SNAP_JS}
        data-client-key={midtransClientKey}
        strategy="afterInteractive"
        onLoad={() => setSnapScriptReady(true)}
      />

      {/* Header Editorial */}
      <section className="ledger-card p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
        <div className="space-y-2 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#52524C] hover:text-[#1A1918]"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Kembali ke Ringkasan</span>
            </Link>
            <span className="text-[#DCDCD4]">/</span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#FFF8F5] border border-[#D44318]/30 text-[#D44318] text-[11px] font-semibold">
              <CreditCard className="w-3 h-3" aria-hidden="true" />
              <span>Midtrans Snap Sandbox</span>
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#1A1918] tracking-tight">
            Pilih Paket Shopping Intelligence
          </h1>
          <p className="text-sm text-[#52524C] leading-relaxed">
            Bandingkan fitur paket Gratis dan Pro. Pembayaran uji coba di lingkungan lokal memakai Midtrans Snap
            Sandbox dengan verifikasi status aktif langsung ke server Midtrans tanpa perlu ngrok.
          </p>
        </div>

        <div className="ledger-subcard p-4 min-w-[260px] space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-[#52524C] font-medium">Status Paket Saat Ini</span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                subscription.isPro
                  ? 'bg-[#EBF7EE] text-[#166534] border border-[#BBE5C8]'
                  : 'bg-white text-[#1A1918] border border-[#E6E6E0]'
              }`}
            >
              {subscriptionPlan.toUpperCase()} · {subscriptionStatus.toUpperCase()}
            </span>
          </div>
          <div className="text-xs text-[#52524C]">
            Akun: <span className="font-semibold text-[#1A1918]">{authUser ? authUser.email : 'Mode Tamu (Uji Lokal)'}</span>
          </div>
          {subscription.isPro && subscription.currentPeriodEnd && (
            <div className="text-xs text-[#166534] font-medium">
              Aktif hingga {formatDateId(subscription.currentPeriodEnd)}
            </div>
          )}
          <div className="text-[11px] text-[#52524C] flex items-center justify-between pt-1 border-t border-[#E6E6E0]">
            <span>Midtrans Snap JS</span>
            <span className="font-semibold text-[#1A1918]">
              {snapScriptReady ? 'Siap (Sandbox)' : 'Memuat skrip...'}
            </span>
          </div>
        </div>
      </section>

      {notice && (
        <div
          role={notice.type === 'error' ? 'alert' : 'status'}
          className={`p-4 rounded-[14px] border text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
            notice.type === 'ok'
              ? 'bg-[#EBF7EE] border-[#BBE5C8] text-[#166534]'
              : notice.type === 'error'
                ? 'bg-[#FDECEC] border-red-200 text-[#B91C1C]'
                : 'bg-white border-[#E6E6E0] text-[#1A1918]'
          }`}
        >
          <span>{notice.text}</span>
          {activeOrder?.orderId && notice.type !== 'ok' && (
            <button
              type="button"
              disabled={verifyingOrderId === activeOrder.orderId}
              onClick={() => void handleVerifyOrder(activeOrder.orderId!)}
              className="btn-secondary text-xs min-h-[36px] shrink-0"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${verifyingOrderId === activeOrder.orderId ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Cek Status Pembayaran</span>
            </button>
          )}
        </div>
      )}

      {/* 2 Kartu Perbandingan Paket (Warm-Paper Editorial Ledger, 0 Full-Orange Cards) */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5" aria-label="Perbandingan Paket Langganan">
        {/* Paket Gratis */}
        <article className="ledger-card p-6 sm:p-7 flex flex-col justify-between gap-6">
          <div className="space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-[#52524C]">Paket Dasar</div>
                <h2 className="text-xl font-bold text-[#1A1918] mt-1">Gratis</h2>
                <p className="text-xs text-[#52524C] mt-1">
                  Cocok untuk mencoba riset kata kunci awal dan cek kelayakan produk sebelum checkout.
                </p>
              </div>
              {!subscription.isPro && (
                <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#F4F4F2] text-[#1A1918] border border-[#E6E6E0] shrink-0">
                  Aktif Sekarang
                </span>
              )}
            </div>

            <div className="ledger-subcard p-4">
              <div className="text-3xl font-normal text-[#1A1918] tabular-nums">
                Rp 0 <span className="text-xs text-[#52524C]">/ selamanya</span>
              </div>
              <div className="text-xs text-[#52524C] mt-1">Tanpa kartu kredit, langsung jalan di Mode Tamu</div>
            </div>

            <ul className="space-y-2.5 text-sm text-[#1A1918]">
              {FREE_FEATURES.map((feat) => (
                <li key={feat} className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#52524C] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="pt-4 border-t border-[#E6E6E0]">
            <Link href="/dashboard" className="btn-secondary w-full justify-center min-h-[44px] text-sm">
              Lanjutkan dengan Paket Gratis
            </Link>
          </div>
        </article>

        {/* Paket Pro */}
        <article className="ledger-card p-6 sm:p-7 border-t-[3px] border-t-[#D44318] flex flex-col justify-between gap-6">
          <div className="space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#D44318]">
                  <Crown className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Rekomendasi Penjual</span>
                </div>
                <h2 className="text-xl font-bold text-[#1A1918] mt-1">Pro (Sandbox)</h2>
                <p className="text-xs text-[#52524C] mt-1">
                  Akses penuh panen massal, audit ulasan mendalam, duel 2 toko VS, dan sinkronisasi cloud.
                </p>
              </div>
              {subscription.isPro ? (
                <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#EBF7EE] text-[#166534] border border-[#BBE5C8] shrink-0">
                  PRO AKTIF
                </span>
              ) : (
                <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#FFF8F5] text-[#D44318] border border-[#D44318]/30 shrink-0">
                  Uji Sandbox
                </span>
              )}
            </div>

            <div className="ledger-subcard p-4">
              <div className="text-3xl font-normal text-[#1A1918] tabular-nums">
                Rp 49.000 <span className="text-xs text-[#52524C]">/ 30 hari</span>
              </div>
              <div className="text-xs text-[#52524C] mt-1">
                Mendukung QRIS, Virtual Account BCA, dan GoPay di Midtrans Payment Simulator
              </div>
            </div>

            <ul className="space-y-2.5 text-sm text-[#1A1918]">
              {PRO_FEATURES.map((feat) => (
                <li key={feat} className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#D44318] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="pt-4 border-t border-[#E6E6E0] space-y-2.5">
            {subscription.isPro ? (
              <div className="p-3 rounded-[12px] bg-[#EBF7EE] border border-[#BBE5C8] text-xs text-[#166534] flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  <span>Paket Pro Anda sedang aktif.</span>
                </span>
                <button
                  type="button"
                  disabled={checkingOut}
                  onClick={() => void handleSubscribePro()}
                  className="underline font-semibold"
                >
                  Uji Transaksi Baru
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={checkingOut}
                onClick={() => void handleSubscribePro()}
                className="btn-primary w-full justify-center min-h-[44px] text-sm"
              >
                <Crown className="w-4 h-4" aria-hidden="true" />
                <span>{checkingOut ? 'Menyiapkan Popup Midtrans...' : 'Berlangganan Pro (Sandbox)'}</span>
              </button>
            )}

            {!authUser && (
              <p className="text-[11px] text-[#52524C] text-center">
                Mode Tamu aktif: Anda tetap bisa menguji popup Midtrans di sini, atau{' '}
                <Link href="/login?next=%2Fpricing" className="font-semibold text-[#D44318] hover:underline">
                  masuk dengan Google
                </Link>{' '}
                agar status Pro tersimpan ke akun Supabase.
              </p>
            )}
          </div>
        </article>
      </section>

      {/* Panduan Uji Lokal + Riwayat Transaksi Uji Coba */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="ledger-card p-6 lg:col-span-5 space-y-4">
          <div>
            <h2 className="text-base font-bold text-[#1A1918]">Panduan Uji Midtrans Sandbox (Tanpa Ngrok)</h2>
            <p className="text-xs text-[#52524C] mt-1">
              Selesaikan pembayaran uji coba di localhost dalam 4 langkah singkat.
            </p>
          </div>
          <ol className="space-y-3 text-xs text-[#1A1918]">
            <li className="flex gap-2.5">
              <span className="w-5 h-5 rounded-full bg-[#1A1918] text-white font-bold inline-flex items-center justify-center shrink-0 text-[11px]">
                1
              </span>
              <span>Klik tombol <strong>Berlangganan Pro (Sandbox)</strong> untuk membuka popup Midtrans Snap.</span>
            </li>
            <li className="flex gap-2.5">
              <span className="w-5 h-5 rounded-full bg-[#1A1918] text-white font-bold inline-flex items-center justify-center shrink-0 text-[11px]">
                2
              </span>
              <span>Pilih metode uji seperti <strong>Virtual Account BCA</strong>, <strong>QRIS</strong>, atau <strong>GoPay</strong> lalu salin nomor VA / kode bayar.</span>
            </li>
            <li className="flex gap-2.5">
              <span className="w-5 h-5 rounded-full bg-[#1A1918] text-white font-bold inline-flex items-center justify-center shrink-0 text-[11px]">
                3
              </span>
              <span>Buka Midtrans Payment Simulator untuk menandai pembayaran lunas (<em>settlement</em>).</span>
            </li>
            <li className="flex gap-2.5">
              <span className="w-5 h-5 rounded-full bg-[#1A1918] text-white font-bold inline-flex items-center justify-center shrink-0 text-[11px]">
                4
              </span>
              <span>Kembali ke halaman ini lalu klik <strong>Cek Status Pembayaran</strong> (atau tunggu callback otomatis popup) hingga lencana berubah menjadi <strong>PRO</strong>.</span>
            </li>
          </ol>

          <a
            href={MIDTRANS_SIMULATOR_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary w-full justify-center min-h-[40px] text-xs"
          >
            <span>Buka Midtrans Payment Simulator</span>
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </div>

        <div className="ledger-card p-6 lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#1A1918]">Riwayat Transaksi Uji Coba</h2>
              <p className="text-xs text-[#52524C] mt-0.5">
                Daftar order Midtrans Snap Sandbox terakhir beserta tombol verifikasi status langsung.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void refreshSubscription()}
              className="btn-secondary text-xs min-h-[36px]"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Muat Ulang</span>
            </button>
          </div>

          {recentPaymentTransactions.length === 0 ? (
            <div className="ledger-subcard p-6 text-center space-y-1.5">
              <Clock className="w-5 h-5 text-[#52524C] mx-auto" aria-hidden="true" />
              <div className="text-sm font-semibold text-[#1A1918]">Belum ada transaksi uji coba</div>
              <p className="text-xs text-[#52524C]">
                Klik Berlangganan Pro (Sandbox) untuk membuat order uji coba pertama Anda.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {recentPaymentTransactions.map((tx) => {
                const badge = getTxStatusBadge(tx.transactionStatus);
                const isPending = String(tx.transactionStatus || 'pending').toLowerCase() === 'pending';
                return (
                  <div
                    key={tx.orderId}
                    className="ledger-subcard p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-[#1A1918] tabular-nums truncate">
                          {tx.orderId}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${badge.className}`}>
                          {badge.label}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#52524C] tabular-nums">
                        {formatRupiah(tx.grossAmount)} · {tx.paymentType || 'Midtrans Snap'} · {formatDateId(tx.createdAt)}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {isPending && tx.snapToken && !tx.snapToken.startsWith('sim_snap_') && (
                        <button
                          type="button"
                          onClick={() => openSnapPopup(tx.snapToken!, tx.orderId, tx.redirectUrl)}
                          className="btn-primary text-xs min-h-[34px] px-3"
                        >
                          Lanjut Bayar
                        </button>
                      )}
                      {isPending && (
                        <button
                          type="button"
                          disabled={verifyingOrderId === tx.orderId}
                          onClick={() => void handleVerifyOrder(tx.orderId)}
                          className="btn-secondary text-xs min-h-[34px] px-3"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${verifyingOrderId === tx.orderId ? 'animate-spin' : ''}`}
                            aria-hidden="true"
                          />
                          <span>{verifyingOrderId === tx.orderId ? 'Memeriksa...' : 'Cek Status Pembayaran'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

export default function PricingPage() {
  return (
    <Suspense
      fallback={
        <div className="ledger-card p-8 text-sm text-[#52524C]">
          Memuat halaman paket dan pembayaran Midtrans Sandbox...
        </div>
      }
    >
      <PricingPageContent />
    </Suspense>
  );
}
