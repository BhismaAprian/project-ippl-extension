import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function GET() {
  try {
    const supabase = createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: true, mode: 'guest', items: [] });
    }
    const {
      data: { user }
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ success: true, mode: 'guest', items: [] });
    }

    const { data, error } = await supabase
      .from('user_gear')
      .select('id, gear_name, category, specifications, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (error) {
      return NextResponse.json({ success: false, error: error.message, items: [] }, { status: 400 });
    }

    return NextResponse.json({ success: true, items: data || [] });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: (err as Error).message || 'Gagal memuat My Gear.', items: [] },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      gear_name?: string;
      category?: string;
      specifications?: Record<string, string>;
    };

    const gearName = String(body?.gear_name || '').trim();
    const category = String(body?.category || 'laptop').trim();
    if (!gearName) {
      return NextResponse.json(
        { success: false, error: 'Nama perangkat wajib diisi.' },
        { status: 400 }
      );
    }

    const supabase = createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json(
        { success: false, error: 'Supabase belum aktif.' },
        { status: 503 }
      );
    }
    const {
      data: { user }
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json(
        { success: false, error: 'Masuk dengan Google terlebih dahulu untuk menyimpan perangkat.' },
        { status: 401 }
      );
    }

    const { data, error } = await supabase
      .from('user_gear')
      .insert({
        user_id: user.id,
        gear_name: gearName.slice(0, 140),
        category,
        specifications: body?.specifications || {}
      })
      .select('id, gear_name, category, specifications, created_at')
      .single();

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    }

    return NextResponse.json({ success: true, item: data });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: (err as Error).message || 'Gagal menyimpan perangkat.' },
      { status: 500 }
    );
  }
}
