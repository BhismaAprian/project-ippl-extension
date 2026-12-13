'use client';

import { createBrowserClient } from '@supabase/ssr';
import { syncSessionToExtension } from '@/lib/extension-bridge';

export const DEV_BYPASS_TOKEN = 'dev-local-bypass-token';
export const DEV_TESTER_ID = '00000000-0000-4000-8000-000000000001';
export const DEV_TESTER_EMAIL = 'dev.tester@localhost.test';

let devExtensionSynced = false;

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()
  );
}

export function isDevAuthBypassEnabled(): boolean {
  return (
    process.env.NODE_ENV !== 'production' &&
    process.env.NEXT_PUBLIC_DEV_AUTH_BYPASS === 'true'
  );
}

export function getBackendApiUrl(): string {
  const configured = (
    process.env.NEXT_PUBLIC_API_URL ||
    process.env.NEXT_PUBLIC_BACKEND_URL ||
    ''
  ).trim();
  if (!configured || /^https?:\/\/(localhost|127\.0\.0\.1):3000(\/|$)/i.test(configured)) {
    return '';
  }
  return configured.replace(/\/+$/, '');
}

export function createSupabaseBrowserClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!url || !anonKey) {
    return null;
  }

  return createBrowserClient(url, anonKey);
}

/**
 * Mengambil header Authorization untuk pemanggilan API backend.
 * Jika mode uji lokal aktif dan sesi OAuth belum tersedia, otomatis memakai
 * dev-local-bypass-token dan meneruskannya ke Chrome Extension.
 */
export async function getClientAuthHeaders(): Promise<Record<string, string>> {
  const supabase = createSupabaseBrowserClient();
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (token) {
      return { Authorization: `Bearer ${token}` };
    }
  }

  if (isDevAuthBypassEnabled()) {
    if (!devExtensionSynced) {
      devExtensionSynced = true;
      syncSessionToExtension({
        accessToken: DEV_BYPASS_TOKEN,
        userEmail: DEV_TESTER_EMAIL,
        userId: DEV_TESTER_ID,
        supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
        supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      }).catch(() => {});
    }
    return { Authorization: `Bearer ${DEV_BYPASS_TOKEN}` };
  }

  return {};
}
