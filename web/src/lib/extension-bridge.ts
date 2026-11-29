'use client';

export interface ExtensionSyncPayload {
  accessToken: string;
  refreshToken?: string;
  userEmail?: string;
  userId?: string;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
}

/**
 * Mengirimkan token sesi Supabase dari Web App ke Chrome Extension MV3
 * melalui API chrome.runtime.sendMessage (externally_connectable).
 */
export async function syncSessionToExtension(
  payload: ExtensionSyncPayload,
  extensionId?: string
): Promise<{ synced: boolean; reason?: string }> {
  const targetId = extensionId || process.env.NEXT_PUBLIC_EXTENSION_ID || '';
  if (!targetId) {
    return { synced: false, reason: 'EXTENSION_ID_NOT_SET' };
  }

  const win = typeof window !== 'undefined' ? (window as unknown as { chrome?: { runtime?: { sendMessage?: (id: string, msg: unknown, cb: (res: unknown) => void) => void; lastError?: { message: string } } } }) : null;
  if (!win?.chrome?.runtime?.sendMessage) {
    return { synced: false, reason: 'CHROME_RUNTIME_UNAVAILABLE' };
  }

  return new Promise((resolve) => {
    try {
      win.chrome!.runtime!.sendMessage!(
        targetId,
        {
          action: 'SYNC_AUTH_SESSION',
          session: payload
        },
        (res) => {
          if (win.chrome?.runtime?.lastError) {
            resolve({ synced: false, reason: win.chrome.runtime.lastError.message });
            return;
          }
          resolve({ synced: Boolean((res as { success?: boolean } | undefined)?.success) });
        }
      );
    } catch (err) {
      resolve({ synced: false, reason: (err as Error).message });
    }
  });
}
