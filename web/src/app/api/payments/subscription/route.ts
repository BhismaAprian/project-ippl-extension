import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { DEFAULT_FREE_SUBSCRIPTION, resolveSubscriptionSummary } from '@/lib/subscription';

export async function GET() {
  try {
    const supabase = createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({
        ok: true,
        authenticated: false,
        subscription: DEFAULT_FREE_SUBSCRIPTION
      });
    }

    const {
      data: { user }
    } = await supabase.auth.getUser();

    if (!user?.id) {
      return NextResponse.json({
        ok: true,
        authenticated: false,
        subscription: DEFAULT_FREE_SUBSCRIPTION
      });
    }

    const { data: subRow } = await supabase
      .from('user_subscriptions')
      .select('plan, status, current_period_end, updated_at')
      .eq('user_id', user.id)
      .maybeSingle();

    const summary = resolveSubscriptionSummary(subRow);
    return NextResponse.json({
      ok: true,
      authenticated: true,
      userId: user.id,
      subscription: summary
    });
  } catch {
    return NextResponse.json({
      ok: true,
      authenticated: false,
      subscription: DEFAULT_FREE_SUBSCRIPTION
    });
  }
}
