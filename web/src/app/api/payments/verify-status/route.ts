import { NextResponse } from 'next/server';
import { createSupabaseAdminClient, createSupabaseServerClient } from '@/lib/supabase/server';
import {
  getMidtransTransactionStatus,
  isMidtransCancelledOrExpiredStatus,
  isMidtransSettlementStatus,
  PRO_PLAN_DURATION_DAYS
} from '@/lib/server/midtrans';
import { resolveSubscriptionSummary } from '@/lib/subscription';

interface VerifyStatusBody {
  orderId?: string;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as VerifyStatusBody;
    const orderId = String(body?.orderId || '').trim();

    if (!orderId || orderId.length < 8) {
      return NextResponse.json(
        { ok: false, error: 'orderId tidak valid untuk verifikasi status Midtrans.' },
        { status: 400 }
      );
    }

    const statusRes = await getMidtransTransactionStatus(orderId);
    if (!statusRes.ok) {
      return NextResponse.json(
        {
          ok: false,
          orderId,
          transactionStatus: statusRes.transactionStatus,
          statusCode: statusRes.statusCode,
          activatedPro: false,
          error: statusRes.error || 'Status transaksi belum tersedia di Midtrans Sandbox.'
        },
        { status: statusRes.statusCode === '503' ? 503 : 200 }
      );
    }

    const supabase = createSupabaseServerClient();
    const admin = createSupabaseAdminClient();

    let activeUserId: string | null = null;
    if (supabase) {
      try {
        const {
          data: { user }
        } = await supabase.auth.getUser();
        activeUserId = user?.id || null;
      } catch {
        activeUserId = null;
      }
    }

    // Cari pemilik transaksi di database jika tersedia
    let txUserId: string | null = activeUserId;
    const dbWriter = admin || supabase;
    if (dbWriter) {
      const { data: txRow } = await dbWriter
        .from('payment_transactions')
        .select('id, user_id, order_id')
        .eq('order_id', orderId)
        .maybeSingle();

      if (txRow?.user_id) {
        txUserId = String(txRow.user_id);
      }

      if (txRow) {
        await dbWriter
          .from('payment_transactions')
          .update({
            payment_type: statusRes.paymentType,
            transaction_status: statusRes.transactionStatus,
            raw_payload: statusRes.raw,
            updated_at: new Date().toISOString()
          })
          .eq('order_id', orderId);
      }
    }

    const activatedPro = isMidtransSettlementStatus(statusRes.transactionStatus, statusRes.fraudStatus);
    const terminalFailure = isMidtransCancelledOrExpiredStatus(statusRes.transactionStatus);
    const nowIso = new Date().toISOString();
    const periodEnd = activatedPro
      ? new Date(Date.now() + PRO_PLAN_DURATION_DAYS * 24 * 60 * 60 * 1000).toISOString()
      : null;

    if (activatedPro && txUserId && dbWriter) {
      await dbWriter
        .from('user_subscriptions')
        .upsert(
          {
            user_id: txUserId,
            plan: 'pro',
            status: 'active',
            current_period_end: periodEnd,
            last_order_id: orderId,
            updated_at: nowIso
          },
          { onConflict: 'user_id' }
        );
    } else if (terminalFailure && txUserId && dbWriter) {
      const { data: existingSub } = await dbWriter
        .from('user_subscriptions')
        .select('plan, status, last_order_id')
        .eq('user_id', txUserId)
        .maybeSingle();

      if (!existingSub || existingSub.plan !== 'pro' || existingSub.last_order_id === orderId) {
        await dbWriter
          .from('user_subscriptions')
          .upsert(
            {
              user_id: txUserId,
              plan: 'free',
              status: terminalFailure,
              last_order_id: orderId,
              updated_at: nowIso
            },
            { onConflict: 'user_id' }
          );
      }
    }

    const subscription = activatedPro
      ? resolveSubscriptionSummary({
          plan: 'pro',
          status: 'active',
          current_period_end: periodEnd,
          last_order_id: orderId
        })
      : resolveSubscriptionSummary({
          plan: 'free',
          status: terminalFailure || 'pending',
          current_period_end: null,
          last_order_id: orderId
        });

    return NextResponse.json({
      ok: true,
      orderId,
      isSandbox: statusRes.isSandbox,
      isGuest: !txUserId,
      transactionStatus: statusRes.transactionStatus,
      fraudStatus: statusRes.fraudStatus,
      paymentType: statusRes.paymentType,
      grossAmount: statusRes.grossAmount,
      activatedPro,
      currentPeriodEnd: periodEnd,
      subscription
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: (err as Error).message || 'Gagal memverifikasi status pembayaran Midtrans.' },
      { status: 500 }
    );
  }
}
