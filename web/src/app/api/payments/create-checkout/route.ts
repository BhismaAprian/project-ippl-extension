import { NextResponse } from 'next/server';
import { createSupabaseAdminClient, createSupabaseServerClient } from '@/lib/supabase/server';
import {
  createMidtransSnapTransaction,
  generateMidtransOrderId,
  PRO_MONTHLY_PRICE_IDR
} from '@/lib/server/midtrans';

interface CreateCheckoutBody {
  plan?: string;
  guestEmail?: string;
  guestName?: string;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as CreateCheckoutBody;
    const supabase = createSupabaseServerClient();

    let userId: string | null = null;
    let customerEmail = String(body?.guestEmail || '').trim() || 'tamu-sandbox@shopping-intelligence.local';
    let customerName: string | null = String(body?.guestName || '').trim() || 'Pengguna Sandbox';

    if (supabase) {
      try {
        const {
          data: { user }
        } = await supabase.auth.getUser();
        if (user?.id && user.email) {
          userId = user.id;
          customerEmail = user.email;
          customerName =
            (user.user_metadata?.full_name as string | undefined) ||
            (user.user_metadata?.name as string | undefined) ||
            user.email.split('@')[0] ||
            'Pengguna';
        }
      } catch {
        // Fallback aman ke Mode Tamu (NFR-15)
      }
    }

    const isGuest = !userId;
    const origin = new URL(request.url).origin;
    const orderId = generateMidtransOrderId(userId || 'GUEST');
    const grossAmount = PRO_MONTHLY_PRICE_IDR;

    const snap = await createMidtransSnapTransaction({
      orderId,
      grossAmount,
      customerDetails: {
        first_name: (customerName || 'Pengguna').slice(0, 50),
        email: customerEmail
      },
      itemDetails: [
        {
          id: 'SI-PRO-MONTHLY',
          price: grossAmount,
          quantity: 1,
          name: 'Shopping Intelligence Pro (30 Hari)'
        }
      ],
      finishUrl: `${origin}/pricing?payment=finish&order_id=${encodeURIComponent(orderId)}`
    });

    const txRecord = {
      user_id: userId,
      order_id: snap.orderId,
      snap_token: snap.snapToken,
      snap_redirect_url: snap.redirectUrl,
      gross_amount: snap.grossAmount,
      transaction_status: 'pending',
      raw_payload: {
        mode: snap.mode,
        plan: 'pro',
        isGuest,
        customerEmail,
        createdFrom: origin
      }
    };

    let persisted = false;
    if (userId && supabase) {
      const { error: insertErr } = await supabase.from('payment_transactions').insert(txRecord);
      persisted = !insertErr;
    }

    if (!persisted) {
      const admin = createSupabaseAdminClient();
      if (admin) {
        const { error: adminErr } = await admin.from('payment_transactions').insert(txRecord);
        persisted = !adminErr;
      }
    }

    return NextResponse.json({
      ok: true,
      mode: snap.mode,
      isSandbox: snap.isSandbox,
      isGuest,
      persisted,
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
