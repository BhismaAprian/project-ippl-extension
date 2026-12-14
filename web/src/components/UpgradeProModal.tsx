'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, Crown, ExternalLink, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { useWorkspace } from '@/components/WorkspaceContext';
import type { SubscriptionSummary } from '@/lib/subscription';

interface SnapCallbacks {
  onSuccess?: (result: Record<string, unknown>) => void;
  onPending?: (result: Record<string, unknown>) => void;
  onError?: (result: Record<string, unknown>) => void;
  onClose?: () => void;
}

declare global {
  interface Window {
    snap?: {
      pay: (snapToken: string, callbacks?: SnapCallbacks) => void;
    };
  }
}

interface CheckoutApiResponse {
  ok?: boolean;
  code?: string;
  mode?: 'midtrans_sandbox' | 'midtrans_production' | 'sandbox_simulation';
  isGuest?: boolean;
  orderId?: string;
  grossAmount?: number;
  snapToken?: string;
  redirectUrl?: string | null;
  note?: string;
  error?: string;
}

interface VerifyStatusApiResponse {
  ok?: boolean;
  orderId?: string;
  transactionStatus?: string;
  paymentType?: string | null;
  activatedPro?: boolean;
  subscription?: SubscriptionSummary;
  error?: string;
}

const PRO_BENEFITS = [
  'Panen Riset Pasar hingga 200+ produk per kata kunci',
  'Folder Riset Produk tanpa batas (Free maksimal 2 folder)',
  'Generator Judul SEO & 5 USP AI tanpa batas',
  'Perbandingan Head-to-Head 2 Toko (VS) lengkap',
  'Sinkronisasi Supabase Cloud penuh lintas perangkat'
];

export function UpgradeProModal() {
  const {
    authUser,
    subscription,
    refreshSubscription,
    applyVerifiedSandboxSubscription,
    recordLocalPaymentTransaction,
    upgradeModalOpen,
    upgradeReason,
    closeUpgradeModal
  } = useWorkspace();

  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [checkoutInfo, setCheckoutInfo] = useState<CheckoutApiResponse | null>(null);

  useEffect(() => {
    if (!upgradeModalOpen) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setCheckoutInfo(null);
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') closeUpgradeModal();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [upgradeModalOpen, closeUpgradeModal]);

  if (!upgradeModalOpen) return null;

  async function verifyOrder(orderId: string) {
    setRefreshing(true);
    setErrorMsg(null);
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
          grossAmount: checkoutInfo?.grossAmount || 49000,
          paymentType: json.paymentType || null,
          transactionStatus: json.transactionStatus || 'settlement',
          createdAt: new Date().toISOString()
        });
        await refreshSubscription();
        setStatusMsg('Pembayaran terverifikasi. Paket Pro aktif selama 30 hari.');
      } else if (json.ok) {
        setStatusMsg(`Status transaksi saat ini: ${json.transactionStatus || 'pending'}.`);
      } else {
        setErrorMsg(json.error || 'Status transaksi belum terkonfirmasi di Midtrans Sandbox.');
      }
    } catch (err) {
      setErrorMsg((err as Error).message || 'Gagal memeriksa status pembayaran.');
    } finally {
      setRefreshing(false);
    }
  }

  async function handleStartCheckout() {
    setLoading(true);
    setErrorMsg(null);
    setStatusMsg(null);
    setCheckoutInfo(null);
    try {
      const resp = await fetch('/api/payments/create-checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan: 'pro' })
      });
      const json = (await resp.json()) as CheckoutApiResponse;
      if (!resp.ok || !json.ok || !json.orderId) {
        setErrorMsg(json.error || 'Gagal membuat sesi pembayaran Midtrans Sandbox.');
        return;
      }
      setCheckoutInfo(json);
      recordLocalPaymentTransaction({
        orderId: json.orderId,
        grossAmount: json.grossAmount || 49000,
        paymentType: null,
        transactionStatus: 'pending',
        snapToken: json.snapToken || null,
        redirectUrl: json.redirectUrl || null,
        createdAt: new Date().toISOString()
      });

      if (json.snapToken && json.mode !== 'sandbox_simulation' && typeof window !== 'undefined' && window.snap?.pay) {
        window.snap.pay(json.snapToken, {
          onSuccess: () => {
            void verifyOrder(json.orderId!);
          },
          onPending: () => {
            void verifyOrder(json.orderId!);
          },
          onError: () => {
            setErrorMsg('Pembayaran Midtrans Sandbox mengalami kendala. Silakan coba ulang.');
          },
          onClose: () => {
            setStatusMsg('Popup ditutup. Klik Cek Status Pembayaran bila Anda sudah menyelesaikan pembayaran.');
          }
        });
      } else if (json.redirectUrl) {
        window.open(json.redirectUrl, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      setErrorMsg((err as Error).message || 'Kesalahan jaringan saat memulai checkout.');
    } finally {
      setLoading(false);
    }
  }

  async function handleCheckStatus() {
    if (checkoutInfo?.orderId) {
      await verifyOrder(checkoutInfo.orderId);
      return;
    }
    setRefreshing(true);
    try {
      await refreshSubscription();
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upgrade-pro-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeUpgradeModal();
      }}
    >
      <div className="bg-white border border-[#E6E6E0] rounded-[18px] w-full max-w-lg overflow-hidden shadow-xl">
        <div className="px-6 py-4 border-b border-[#E6E6E0] flex items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D44318]">
              <Crown className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Paket Pro · Midtrans Snap Sandbox</span>
            </div>
            <h2 id="upgrade-pro-modal-title" className="text-lg font-bold text-[#1A1918] mt-0.5">
              Upgrade ke Shopping Intelligence Pro
            </h2>
          </div>
          <button
            type="button"
            onClick={closeUpgradeModal}
            aria-label="Tutup modal upgrade"
            className="w-9 h-9 rounded-full border border-[#E6E6E0] bg-white hover:bg-[#F4F4F2] inline-flex items-center justify-center text-[#1A1918]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-4 text-xs">
          {upgradeReason && (
            <div className="p-3 rounded-[12px] bg-[#FFF8F5] border border-[#D44318]/30 text-[#1A1918]">
              <span className="font-semibold text-[#D44318]">Batas Paket Gratis: </span>
              <span>{upgradeReason}</span>
            </div>
          )}

          <div className="ledger-subcard p-4 flex items-baseline justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-[#52524C]">Langganan Bulanan (Sandbox)</div>
              <div className="text-2xl font-normal text-[#1A1918] tabular-nums mt-0.5">
                Rp 49.000 <span className="text-xs text-[#52524C]">/ 30 hari</span>
              </div>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                subscription.isPro
                  ? 'bg-[#EBF7EE] text-[#166534]'
                  : 'bg-[#F4F4F2] text-[#1A1918] border border-[#E6E6E0]'
              }`}
            >
              Status: {subscription.isPro ? 'PRO AKTIF' : 'FREE'}
            </span>
          </div>

          <ul className="space-y-2 text-[#1A1918]">
            {PRO_BENEFITS.map((benefit) => (
              <li key={benefit} className="flex items-start gap-2">
                <Check className="w-4 h-4 text-[#D44318] shrink-0 mt-0.5" aria-hidden="true" />
                <span>{benefit}</span>
              </li>
            ))}
          </ul>

          {statusMsg && (
            <div role="status" className="p-3 rounded-[12px] bg-[#EBF7EE] border border-[#BBE5C8] text-[#166534]">
              {statusMsg}
            </div>
          )}

          {errorMsg && (
            <div role="alert" className="p-3 rounded-[12px] bg-[#FDECEC] border border-red-200 text-[#B91C1C]">
              {errorMsg}
            </div>
          )}

          {checkoutInfo && (
            <div className="p-3.5 rounded-[12px] bg-[#F9F9F7] border border-[#E6E6E0] space-y-2">
              <div className="font-semibold text-[#1A1918]">
                Order Sandbox Dibuat: <span className="tabular-nums">{checkoutInfo.orderId}</span>
              </div>
              <p className="text-[#52524C]">{checkoutInfo.note}</p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {checkoutInfo.redirectUrl && (
                  <a
                    href={checkoutInfo.redirectUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-primary text-xs min-h-[36px]"
                  >
                    <span>Buka Midtrans Snap Sandbox</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => void handleCheckStatus()}
                  disabled={refreshing}
                  className="btn-secondary text-xs min-h-[36px]"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
                  <span>{refreshing ? 'Memeriksa...' : 'Cek Status Pembayaran'}</span>
                </button>
              </div>
            </div>
          )}

          <div className="pt-2 border-t border-[#E6E6E0] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
            {subscription.isPro ? (
              <div className="inline-flex items-center gap-1.5 text-[#166534] font-semibold">
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                <span>Akun Anda sudah aktif pada Paket Pro.</span>
              </div>
            ) : (
              <>
                <Link
                  href="/pricing"
                  onClick={closeUpgradeModal}
                  className="btn-secondary text-xs min-h-[40px] justify-center"
                >
                  Buka Halaman /pricing
                </Link>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void handleStartCheckout()}
                  className="btn-primary text-xs min-h-[40px] justify-center"
                >
                  <Crown className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {loading
                      ? 'Menyiapkan Snap Sandbox...'
                      : authUser
                        ? 'Lanjut Bayar Midtrans Sandbox'
                        : 'Uji Bayar Sandbox (Mode Tamu)'}
                  </span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
