import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import type { WebKeywordSession } from '@/lib/extension-bridge';

/**
 * Sinkronisasi opsional sesi riset pasar penjual ke Supabase (public.keyword_sessions, RLS auth.uid() = user_id).
 * Pada Mode Tamu (tanpa login atau tanpa kredensial Supabase), mengembalikan mode: 'guest' tanpa error.
 */
export async function GET() {
  try {
    const supabase = createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ ok: true, mode: 'guest', sessions: [] });
    }
    const { data: userData } = await supabase.auth.getUser();
    if (!userData?.user?.id) {
      return NextResponse.json({ ok: true, mode: 'guest', sessions: [] });
    }

    const { data, error } = await supabase
      .from('keyword_sessions')
      .select('session_key, keyword, marketplace, source_url, opportunity_score, summary_json, items_json, excluded_ids, ai_strategy_json, updated_at')
      .eq('user_id', userData.user.id)
      .order('updated_at', { ascending: false })
      .limit(25);

    if (error) {
      return NextResponse.json({ ok: true, mode: 'guest', sessions: [], notice: error.message });
    }

    const sessions: WebKeywordSession[] = (data || []).map((row) => ({
      id: row.session_key,
      keyword: row.keyword,
      marketplace: row.marketplace,
      url: row.source_url || '',
      updatedAt: row.updated_at,
      items: Array.isArray(row.items_json) ? row.items_json : [],
      excludedIds: Array.isArray(row.excluded_ids) ? row.excluded_ids : [],
      opportunityScore: row.opportunity_score
        ? { score: row.opportunity_score, categoryLabel: '' }
        : null,
      geminiInsight: row.ai_strategy_json || null,
      source: 'cloud'
    }));

    return NextResponse.json({ ok: true, mode: 'cloud', sessions });
  } catch (err) {
    return NextResponse.json({ ok: true, mode: 'guest', sessions: [], notice: (err as Error).message });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { session?: WebKeywordSession };
    const session = body?.session;
    if (!session?.id || !session?.keyword) {
      return NextResponse.json({ ok: false, error: 'Payload session tidak valid.' }, { status: 400 });
    }

    const supabase = createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ ok: true, synced: false, mode: 'guest' });
    }
    const { data: userData } = await supabase.auth.getUser();
    if (!userData?.user?.id) {
      return NextResponse.json({ ok: true, synced: false, mode: 'guest' });
    }

    const { error } = await supabase
      .from('keyword_sessions')
      .upsert(
        {
          user_id: userData.user.id,
          session_key: session.id,
          keyword: session.keyword,
          marketplace: session.marketplace || 'shopee',
          source_url: session.url || null,
          opportunity_score: Math.round(Number(session.opportunityScore?.score) || 0),
          items_json: Array.isArray(session.items) ? session.items.slice(0, 400) : [],
          excluded_ids: Array.isArray(session.excludedIds) ? session.excludedIds : [],
          ai_strategy_json: session.geminiInsight || null,
          updated_at: new Date().toISOString()
        },
        { onConflict: 'user_id,session_key' }
      );

    if (error) {
      return NextResponse.json({ ok: true, synced: false, mode: 'guest', notice: error.message });
    }

    return NextResponse.json({ ok: true, synced: true, mode: 'cloud' });
  } catch (err) {
    return NextResponse.json({ ok: true, synced: false, mode: 'guest', notice: (err as Error).message });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const sessionKey = searchParams.get('sessionKey');
    if (!sessionKey) {
      return NextResponse.json({ ok: false, error: 'Parameter sessionKey wajib diisi.' }, { status: 400 });
    }

    const supabase = createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ ok: true, deleted: false, mode: 'guest' });
    }
    const { data: userData } = await supabase.auth.getUser();
    if (!userData?.user?.id) {
      return NextResponse.json({ ok: true, deleted: false, mode: 'guest' });
    }

    await supabase
      .from('keyword_sessions')
      .delete()
      .eq('user_id', userData.user.id)
      .eq('session_key', sessionKey);

    return NextResponse.json({ ok: true, deleted: true, mode: 'cloud' });
  } catch (err) {
    return NextResponse.json({ ok: true, deleted: false, mode: 'guest', notice: (err as Error).message });
  }
}
