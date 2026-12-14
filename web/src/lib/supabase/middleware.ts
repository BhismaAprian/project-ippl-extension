import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

/**
 * Middleware Mode Tamu Lokal (v1.3.0 / NFR-15 / ADR-24):
 * - Rute inti (/seller/*, /assistant, /) terbuka langsung tanpa redirect paksa ke /login
 *   agar pengguna ekstensi dapat memakai dashboard secara lokal (localStorage).
 * - Jika Supabase terkonfigurasi dan pengguna login, sesi cookie tetap disegarkan secara pasif.
 */
export async function updateSession(request: NextRequest) {
  // Jika OAuth code mendarat di root '/' (mis. fallback Site URL Supabase),
  // teruskan otomatis ke '/auth/callback' pada host publik agar login tidak terputus.
  if (request.nextUrl.pathname === '/' && request.nextUrl.searchParams.has('code')) {
    const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
    const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
    const targetUrl = request.nextUrl.clone();
    targetUrl.pathname = '/auth/callback';
    if (!targetUrl.searchParams.has('next')) {
      targetUrl.searchParams.set('next', '/dashboard');
    }
    if (forwardedHost && !/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(forwardedHost)) {
      const proto = forwardedProto === 'http' || forwardedProto === 'https' ? forwardedProto : 'https';
      return NextResponse.redirect(`${proto}://${forwardedHost}${targetUrl.pathname}${targetUrl.search}`);
    }
    return NextResponse.redirect(targetUrl);
  }

  let supabaseResponse = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) {
    return supabaseResponse;
  }

  try {
    const supabase = createServerClient(url, anonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: Array<{ name: string; value: string; options?: CookieOptions }>) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => {
            supabaseResponse.cookies.set(name, value, options);
          });
        }
      }
    });
    await supabase.auth.getUser();
  } catch {
    // Tetap izinkan akses mode tamu bila sesi cloud tidak terjangkau
  }

  return supabaseResponse;
}
