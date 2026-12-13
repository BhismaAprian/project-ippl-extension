import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import {
  createMidtransSnapTransaction,
  generateMidtransOrderId,
  PRO_MONTHLY_PRICE_IDR
} from '@/lib/midtrans';

export async function POST(request: Request) {
  try {
    const supabase = createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json(
        { ok: false, code: 'SUPABASE_UNAVAILABLE', error: 'Konfigurasi Supabase belum aktif di server.' },
        { status: 503 }
      );
    }

    const {
      data: { user }
    } = await supabase.auth.getUser();

    if (!user?.id || !user.email) {
      return NextResponse.json(
        {
          ok: false,
          code: 'AUTH_REQUIRED',
          error: 'Masuk dengan akun Google terlebih dahulu sebelum melakukan upgrade ke paket Pro.'
        },
        { status: 401 }
      );
    }

    const origin = new URL(request.url).origin;
    const orderId = generateMidtransOrderId(user.id);
    const grossAmount = PRO_MONTHLY_PRICE_IDR;
    const fullName =
      (user.user_metadata?.full_name as string | undefined) ||
      (user.user_metadata?.name as string | undefined) ||
      null;

    const snap = await createMidtransSnapTransaction({
      orderId,
      grossAmount,
      customerEmail: user.email,
      customerName: fullName,
      finishUrl: `${origin}/dashboard?payment=finish&order_id=${encodeURIComponent(orderId)}`
    });

    const { error: insertErr } = await supabase.from('payment_transactions').insert({
      user_id: user.id,
      order_id: snap.orderId,
      snap_token: snap.snapToken,
      snap_redirect_url: snap.redirectUrl,
      gross_amount: snap.grossAmount,
      transaction_status: 'pending',
      raw_payload: {
        mode: snap.mode,
        plan: 'pro',
        createdFrom: origin
      }
    });

    if (insertErr) {
      return NextResponse.json(
        { ok: false, code: 'TX_INSERT_FAILED', error: 'Gagal mencatat transaksi pembayaran.' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      mode: snap.mode,
      orderId: snap.orderId,
      grossAmount: snap.grossAmount,
      snapToken: snap.snapToken,
      redirectUrl: snap.redirectUrl,
      clientKeyConfigured: Boolean(process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY),
      note: snap.note
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: (err as Error).message || 'Gagal memulai checkout Midtrans Sandbox.' },
      { status: 500 }
    );
  }
}
