'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FlaskConical,
  LogOut,
  ShieldCheck
} from 'lucide-react';
import { sanitizeAuthNextPath } from '@/lib/auth-redirect';
import {
  createSupabaseBrowserClient,
  DEV_BYPASS_TOKEN,
  DEV_TESTER_EMAIL,
  DEV_TESTER_ID,
  isDevAuthBypassEnabled,
  isSupabaseConfigured
} from '@/lib/supabase/client';
import {
  clearExtensionAuthSession,
  saveExtensionId,
  syncSessionToExtension
} from '@/lib/extension-bridge';
import {
  clearAllWorkspaceLocalStorage,
  setWorkspaceOwnerUserId
} from '@/lib/session-store';

export default function LoginPage() {
  const router = useRouter();
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [userName, setUserName] = useState<string | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [extensionId, setExtensionId] = useState<string>('');
  const [fromExtension, setFromExtension] = useState<boolean>(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  const configured = isSupabaseConfigured();
  const devBypassEnabled = isDevAuthBypassEnabled();

  function getSafeNextFromUrl(): string {
    if (typeof window === 'undefined') return '/dashboard';
    const params = new URLSearchParams(window.location.search);
    if (params.get('source') === 'extension') {
      const extParam = params.get('extId') || '';
      return extParam ? `/login?source=extension&extId=${encodeURIComponent(extParam)}` : '/login?source=extension';
    }
    return sanitizeAuthNextPath(params.get('next'), '/dashboard');
  }

  useEffect(() => {
    let urlExtId = '';
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('error') === 'auth_callback_failed') {
        setErrorMessage('Autentikasi Google gagal atau dibatalkan. Silakan coba lagi.');
      }
      if (params.get('source') === 'extension') {
        setFromExtension(true);
      }
      urlExtId = params.get('extId') || '';
      if (urlExtId) {
        setExtensionId(urlExtId);
        saveExtensionId(urlExtId);
      }
    }

    if (devBypassEnabled) {
      syncSessionToExtension({
        accessToken: DEV_BYPASS_TOKEN,
        userEmail: DEV_TESTER_EMAIL,
        userId: DEV_TESTER_ID
      }).catch(() => {});
      router.replace('/assistant');
      return;
    }

    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    supabase.auth.getSession().then(({ data }) => {
      const session = data?.session;
      if (session?.user) {
        const fullName =
          (session.user.user_metadata?.full_name as string | undefined) ||
          (session.user.user_metadata?.name as string | undefined) ||
          null;
        const avatarUrl =
          (session.user.user_metadata?.avatar_url as string | undefined) ||
          (session.user.user_metadata?.picture as string | undefined) ||
          null;
        setUserId(session.user.id);
        setUserEmail(session.user.email || null);
        setUserName(fullName);
        setAccessToken(session.access_token || null);

        if (session.access_token) {
          syncSessionToExtension(
            {
              accessToken: session.access_token,
              refreshToken: session.refresh_token || undefined,
              expiresAt: session.expires_at ?? null,
              userId: session.user.id,
              userEmail: session.user.email || undefined,
              fullName: fullName || undefined,
              avatarUrl: avatarUrl || undefined,
              supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
              supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
            },
            urlExtId || undefined
          ).then((res) => {
            if (res.synced) {
              setSyncMessage('Akun Google berhasil dihubungkan ke Chrome Extension dan langsung disinkronkan.');
            }
          }).catch(() => {});
        }
      }
    });
  }, [devBypassEnabled, router]);

  async function handleDevBypassLogin() {
    await syncSessionToExtension(
      {
        accessToken: DEV_BYPASS_TOKEN,
        userEmail: DEV_TESTER_EMAIL,
        userId: DEV_TESTER_ID
      },
      extensionId.trim() || undefined
    );
    router.push('/assistant');
  }

  async function handleGoogleLogin() {
    setErrorMessage(null);
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setErrorMessage(
        'Konfigurasi NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY belum tersedia di web/.env.local.'
      );
      return;
    }

    setLoading(true);
    const safeNext = getSafeNextFromUrl();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`
      }
    });
    setLoading(false);
    if (error) {
      setErrorMessage(error.message);
    }
  }

  async function handleSignOut() {
    const supabase = createSupabaseBrowserClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    clearAllWorkspaceLocalStorage();
    setWorkspaceOwnerUserId(null);
    await clearExtensionAuthSession(extensionId.trim() || undefined).catch(() => {});
    setUserId(null);
    setUserEmail(null);
    setUserName(null);
    setAccessToken(null);
    setSyncMessage('Sesi keluar selesai; data cache akun lokal & Chrome Extension sudah dibersihkan.');
  }

  async function handleSyncExtension() {
    const supabase = createSupabaseBrowserClient();
    const freshSession = supabase ? (await supabase.auth.getSession()).data?.session : null;
    const tokenToSync = freshSession?.access_token || accessToken;
    if (!tokenToSync) return;
    const meta = freshSession?.user?.user_metadata || {};
    const fullName =
      (meta.full_name as string | undefined) ||
      (meta.name as string | undefined) ||
      userName ||
      undefined;
    const avatarUrl =
      (meta.avatar_url as string | undefined) ||
      (meta.picture as string | undefined) ||
      undefined;
    const res = await syncSessionToExtension(
      {
        accessToken: tokenToSync,
        refreshToken: freshSession?.refresh_token || undefined,
        expiresAt: freshSession?.expires_at ?? null,
        userEmail: freshSession?.user?.email || userEmail || undefined,
        userId: freshSession?.user?.id || userId || undefined,
        fullName,
        avatarUrl,
        supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
        supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      },
      extensionId.trim() || undefined
    );
    if (res.synced) {
      setSyncMessage('Sesi berhasil diteruskan ke Chrome Extension.');
    } else {
      setSyncMessage(
        `Sinkronisasi ekstensi dilewati (${res.reason || 'tidak aktif'}). Pastikan Extension ID diisi jika dibutuhkan.`
      );
    }
  }

  return (
    <div className="max-w-lg mx-auto py-6">
      <div className="ledger-card p-6 sm:p-8 space-y-6">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-[12px] bg-[#D44318] text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#1A1918] tracking-tight">
              Akun &amp; Sinkronisasi Cloud
            </h1>
            <p className="text-sm text-[#52524C] mt-1 leading-relaxed">
              {fromExtension
                ? 'Masuk dengan Google OAuth untuk langsung menyambungkan Chrome Extension Anda ke database Supabase Cloud.'
                : 'Masuk dengan Google untuk menyimpan Riset Pasar, Riset Produk, Riset Toko, Audit PDP, dan Riwayat Snapshot Anda ke Supabase serta Chrome Extension.'}
            </p>
          </div>
        </div>

        {!configured && !devBypassEnabled && (
          <div className="ledger-subcard p-3.5 text-xs text-[#52524C] flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-[#D44318] shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Konfigurasi Supabase belum diisi pada <code>web/.env.local</code>. Web App tetap dapat dipakai penuh dalam Mode Tamu lokal.
            </span>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="p-3.5 rounded-[12px] border border-[#D44318]/40 bg-[#FFF3EF] text-[#1A1918] text-xs font-medium"
          >
            {errorMessage}
          </div>
        )}

        {userEmail ? (
          <div className="space-y-4">
            <div className="ledger-subcard p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
                    Akun Google Terhubung
                  </div>
                  <div className="text-sm font-bold text-[#1A1918] truncate">
                    {userName || userEmail}
                  </div>
                  {userName && (
                    <div className="text-xs text-[#52524C] truncate">{userEmail}</div>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="btn-secondary text-xs px-3 min-h-[36px] shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Keluar</span>
              </button>
            </div>

            <div className="ledger-subcard p-4 space-y-3">
              <label
                htmlFor="ext-id-input"
                className="block text-xs font-semibold text-[#52524C]"
              >
                ID Chrome Extension (opsional jika belum di .env)
              </label>
              <input
                id="ext-id-input"
                type="text"
                value={extensionId}
                onChange={(e) => setExtensionId(e.target.value)}
                placeholder="Contoh: abcdefghijklmnopqrstuvwxyz123456"
                className="field-input"
              />
              <button
                type="button"
                onClick={handleSyncExtension}
                className="btn-primary w-full min-h-[42px]"
              >
                Sinkronkan Sesi ke Chrome Extension
              </button>
              {syncMessage && (
                <p role="status" className="text-xs text-[#52524C]">
                  {syncMessage}
                </p>
              )}
            </div>

            <div className="flex justify-end">
              <Link href="/dashboard" className="btn-secondary text-xs min-h-[38px]">
                <span>Kembali ke Dashboard</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {devBypassEnabled && (
              <button
                type="button"
                onClick={handleDevBypassLogin}
                className="btn-vermilion w-full text-sm min-h-[44px]"
              >
                <FlaskConical className="w-4 h-4" aria-hidden="true" />
                <span>Masuk Mode Uji Lokal</span>
              </button>
            )}

            <button
              type="button"
              disabled={loading}
              onClick={handleGoogleLogin}
              className="btn-primary w-full text-sm min-h-[44px]"
            >
              <span>{loading ? 'Mengarahkan ke Google...' : 'Masuk dengan Google'}</span>
            </button>

            <div className="pt-2 border-t border-[#E6E6E0] flex items-center justify-between gap-2 text-xs text-[#52524C]">
              <span>Ingin langsung memakai tanpa akun?</span>
              <Link
                href="/dashboard"
                className="font-semibold text-[#1A1918] hover:text-[#D44318] transition-colors inline-flex items-center gap-1"
              >
                <span>Lanjutkan dalam Mode Tamu</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
