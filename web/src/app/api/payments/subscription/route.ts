import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getMidtransEndpoints } from '@/lib/server/midtrans';
import {
  DEFAULT_FREE_SUBSCRIPTION,
  resolveSubscriptionSummary,
  type PaymentTransactionSummary
} from '@/lib/subscription';

export async function GET() {
  const { isSandbox } = getMidtransEndpoints();

  try {
    const supabase = createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({
        ok: true,
        authenticated: false,
        plan: DEFAULT_FREE_SUBSCRIPTION.plan,
        status: DEFAULT_FREE_SUBSCRIPTION.status,
        currentPeriodEnd: DEFAULT_FREE_SUBSCRIPTION.currentPeriodEnd,
        lastOrderId: null,
        isSandbox,
        subscription: { ...DEFAULT_FREE_SUBSCRIPTION, isSandbox },
        recentTransactions: []
      });
    }

    const {
      data: { user }
    } = await supabase.auth.getUser();

    if (!user?.id) {
      return NextResponse.json({
        ok: true,
        authenticated: false,
        plan: DEFAULT_FREE_SUBSCRIPTION.plan,
        status: DEFAULT_FREE_SUBSCRIPTION.status,
        currentPeriodEnd: DEFAULT_FREE_SUBSCRIPTION.currentPeriodEnd,
        lastOrderId: null,
        isSandbox,
        subscription: { ...DEFAULT_FREE_SUBSCRIPTION, isSandbox },
        recentTransactions: []
      });
    }

    const [subRes, txRes] = await Promise.all([
      supabase
        .from('user_subscriptions')
        .select('plan, status, current_period_end, last_order_id, updated_at')
        .eq('user_id', user.id)
        .maybeSingle(),
      supabase
        .from('payment_transactions')
        .select('order_id, gross_amount, payment_type, transaction_status, snap_token, snap_redirect_url, created_at, updated_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(8)
    ]);

    const summary = {
      ...resolveSubscriptionSummary(subRes.data),
      isSandbox
    };

    const recentTransactions: PaymentTransactionSummary[] = Array.isArray(txRes.data)
      ? txRes.data.map((row) => ({
          orderId: String(row.order_id),
          grossAmount: Number(row.gross_amount) || 49000,
          paymentType: row.payment_type ? String(row.payment_type) : null,
          transactionStatus: String(row.transaction_status || 'pending'),
          snapToken: row.snap_token ? String(row.snap_token) : null,
          redirectUrl: row.snap_redirect_url ? String(row.snap_redirect_url) : null,
          createdAt: String(row.created_at),
          updatedAt: row.updated_at ? String(row.updated_at) : undefined
        }))
      : [];

    return NextResponse.json({
      ok: true,
      authenticated: true,
      userId: user.id,
      plan: summary.plan,
      status: summary.status,
      currentPeriodEnd: summary.currentPeriodEnd,
      lastOrderId: summary.lastOrderId || null,
      isSandbox,
      subscription: summary,
      recentTransactions
    });
  } catch {
    return NextResponse.json({
      ok: true,
      authenticated: false,
      plan: DEFAULT_FREE_SUBSCRIPTION.plan,
      status: DEFAULT_FREE_SUBSCRIPTION.status,
      currentPeriodEnd: DEFAULT_FREE_SUBSCRIPTION.currentPeriodEnd,
      lastOrderId: null,
      isSandbox,
      subscription: { ...DEFAULT_FREE_SUBSCRIPTION, isSandbox },
      recentTransactions: []
    });
  }
}
