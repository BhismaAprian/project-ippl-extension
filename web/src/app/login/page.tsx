'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ShieldCheck, LogOut, CheckCircle2, AlertTriangle, FlaskConical } from 'lucide-react';
import {
  createSupabaseBrowserClient,
  DEV_BYPASS_TOKEN,
  DEV_TESTER_EMAIL,
  DEV_TESTER_ID,
  isDevAuthBypassEnabled,
  isSupabaseConfigured
} from '@/lib/supabase/client';
import { syncSessionToExtension } from '@/lib/extension-bridge';

export default function LoginPage() {
  const router = useRouter();
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [extensionId, setExtensionId] = useState<string>('');
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  const configured = isSupabaseConfigured();
  const devBypassEnabled = isDevAuthBypassEnabled();

  useEffect(() => {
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
        setUserEmail(session.user.email || null);
        setAccessToken(session.access_token || null);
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
      setErrorMessage('Konfigurasi NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY belum diisi pada web/.env.local.');
      return;
    }

    setLoading(true);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback`
      }
    });
    setLoading(false);
    if (error) {
      setErrorMessage(error.message);
    }
  }

  async function handleSignOut() {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;
    await supabase.auth.signOut();
    setUserEmail(null);
    setAccessToken(null);
    setSyncMessage(null);
  }

  async function handleSyncExtension() {
    if (!accessToken) return;
    const res = await syncSessionToExtension(
      {
        accessToken,
        userEmail: userEmail || undefined,
        supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
        supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      },
      extensionId.trim() || undefined
    );
    if (res.synced) {
      setSyncMessage('Sesi berhasil diteruskan ke Chrome Extension.');
    } else {
      setSyncMessage(`Sinkronisasi ekstensi dilewati (${res.reason}). Pastikan Extension ID diisi dan ekstensi aktif.`);
    }
  }

  return (
    <div className="max-w-lg mx-auto py-4">
      <div className="surface-focal p-6 sm:p-8 space-y-6">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-lg border-2 border-black bg-brutal-yellow text-black flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-2xl font-heading font-black text-black">Akun &amp; Sinkronisasi</h1>
            <p className="text-sm text-slate-700 mt-1">
              Masuk dengan Google OAuth untuk menyinkronkan Watchlist, My Gear, dan Bundle ke Chrome Extension.
            </p>
          </div>
        </div>

        {!configured && !devBypassEnabled && (
          <div className="p-3.5 rounded-lg border-2 border-black bg-[#F6F1E2] text-xs font-medium flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Variabel Supabase belum dikonfigurasi pada <code>web/.env.local</code>. Isi konfigurasi tersebut atau aktifkan <code>NEXT_PUBLIC_DEV_AUTH_BYPASS=true</code> untuk uji lokal.
            </span>
          </div>
        )}

        {errorMessage && (
          <div role="alert" className="p-3 rounded-lg border-2 border-black bg-red-100 text-red-950 text-sm font-semibold">
            {errorMessage}
          </div>
        )}

        {userEmail ? (
          <div className="space-y-4">
            <div className="p-4 rounded-xl border-2 border-black bg-emerald-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-800" aria-hidden="true" />
                <div>
                  <div className="text-xs font-heading font-bold uppercase text-emerald-900">Terhubung</div>
                  <div className="text-sm font-bold text-black">{userEmail}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="btn-secondary text-xs px-3"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                <span>Keluar</span>
              </button>
            </div>

            <div className="surface-recessed p-4 space-y-3">
              <label htmlFor="ext-id-input" className="block text-xs font-heading font-bold uppercase">
                ID Chrome Extension (Opsional jika tidak di .env)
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
                className="btn-primary w-full"
              >
                Sinkronkan Sesi ke Chrome Extension
              </button>
              {syncMessage && (
                <p role="status" className="text-xs font-semibold text-slate-800">{syncMessage}</p>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {devBypassEnabled && (
              <button
                type="button"
                onClick={handleDevBypassLogin}
                className="btn-accent w-full text-base"
              >
                <FlaskConical className="w-5 h-5" aria-hidden="true" />
                <span>Masuk Mode Uji Lokal</span>
              </button>
            )}
            <button
              type="button"
              disabled={loading}
              onClick={handleGoogleLogin}
              className="btn-primary w-full text-base"
            >
              <span>{loading ? 'Mengarahkan ke Google...' : 'Masuk dengan Google OAuth'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
