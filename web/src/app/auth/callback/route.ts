import { NextResponse } from 'next/server';
import { sanitizeAuthNextPath } from '@/lib/auth-redirect';
import { createSupabaseServerClient } from '@/lib/supabase/server';

function resolveRedirectOrigin(request: Request, fallbackOrigin: string): string {
  const forwardedHost = request.headers
    .get('x-forwarded-host')
    ?.split(',')[0]
    ?.trim();
  const forwardedProto = request.headers
    .get('x-forwarded-proto')
    ?.split(',')[0]
    ?.trim();

  if (forwardedHost && !/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(forwardedHost)) {
    const proto = forwardedProto === 'http' || forwardedProto === 'https' ? forwardedProto : 'https';
    return `${proto}://${forwardedHost}`;
  }

  const isLocalEnv = process.env.NODE_ENV === 'development';
  if (!isLocalEnv && forwardedHost) {
    return `https://${forwardedHost}`;
  }

  return fallbackOrigin;
}

export async function GET(request: Request) {
  let origin = 'https://shopping-intelligence-pi.vercel.app';
  let safeNext = '/dashboard';
  let code: string | null = null;

  try {
    const { searchParams, origin: rawOrigin } = new URL(request.url);
    origin = resolveRedirectOrigin(request, rawOrigin);
    code = searchParams.get('code');
    safeNext = sanitizeAuthNextPath(searchParams.get('next'), '/dashboard');
  } catch {
    return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
  }

  if (code) {
    try {
      const supabase = createSupabaseServerClient();
      if (supabase) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (!error) {
          try {
            const { data: userData } = await supabase.auth.getUser();
            const user = userData?.user;
            if (user?.id && user.email) {
              const fullName =
                (user.user_metadata?.full_name as string | undefined) ||
                (user.user_metadata?.name as string | undefined) ||
                null;
              const avatarUrl =
                (user.user_metadata?.avatar_url as string | undefined) ||
                (user.user_metadata?.picture as string | undefined) ||
                null;
              await supabase
                .from('users')
                .upsert(
                  {
                    id: user.id,
                    email: user.email,
                    full_name: fullName,
                    avatar_url: avatarUrl
                  },
                  { onConflict: 'id' }
                );
            }
          } catch {
            // Upsert profil bersifat non-blocking agar login tetap berhasil
          }
          return NextResponse.redirect(`${origin}${safeNext}`);
        }
      }
    } catch {
      return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
    }
  }

  return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
}
