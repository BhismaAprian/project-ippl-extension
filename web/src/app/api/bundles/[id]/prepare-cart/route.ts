import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function POST(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    const bundleId = String(context?.params?.id || '').trim();
    if (!bundleId) {
      return NextResponse.json({ success: false, error: 'ID paket tidak valid.' }, { status: 400 });
    }

    let bodyBundle: Record<string, unknown> | null = null;
    try {
      const body = (await request.json()) as { bundle?: Record<string, unknown> };
      bodyBundle = body?.bundle || null;
    } catch {
      bodyBundle = null;
    }

    // Perbarui status di Supabase jika pengguna terautentikasi dan ID adalah UUID valid
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(bundleId);
    if (isUuid) {
      try {
        const supabase = createSupabaseServerClient();
        if (supabase) {
          const { data: userData } = await supabase.auth.getUser();
          if (userData?.user?.id) {
            await supabase
              .from('bundles')
              .update({ status: 'READY_FOR_CHECKOUT', updated_at: new Date().toISOString() })
              .eq('id', bundleId)
              .eq('user_id', userData.user.id);
          }
        }
      } catch {
        // Fallback aman pada mode tamu
      }
    }

    const updatedBundle = {
      ...(bodyBundle || {}),
      id: bundleId,
      status: 'READY_FOR_CHECKOUT'
    };

    return NextResponse.json({
      success: true,
      message: 'Paket ditandai READY_FOR_CHECKOUT untuk handoff asistif ke Chrome Extension (tanpa auto-checkout).',
      bundle: updatedBundle
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: (err as Error).message || 'Gagal menyiapkan sinyal keranjang asistif.' },
      { status: 500 }
    );
  }
}
