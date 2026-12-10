import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function DELETE(
  _request: Request,
  context: { params: { id: string } }
) {
  try {
    const id = String(context?.params?.id || '').trim();
    if (!id) {
      return NextResponse.json({ success: false, error: 'ID perangkat tidak valid.' }, { status: 400 });
    }

    const supabase = createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Supabase belum aktif.' }, { status: 503 });
    }
    const {
      data: { user }
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized.' }, { status: 401 });
    }

    const { error } = await supabase
      .from('user_gear')
      .delete()
      .eq('id', id)
      .eq('user_id', user.id);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    }

    return NextResponse.json({ success: true, deletedId: id });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: (err as Error).message || 'Gagal menghapus perangkat.' },
      { status: 500 }
    );
  }
}
