import { NextResponse } from 'next/server';
import { sanitizeAuthNextPath } from '@/lib/auth-redirect';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const safeNext = sanitizeAuthNextPath(searchParams.get('next'), '/dashboard');

  if (code) {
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
  }

  return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
}
