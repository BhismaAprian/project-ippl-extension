import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { fetchImageSafely, validateSafeImageUrl } from '@/lib/server/media-guard';
import { createSupabaseServerClient } from '@/lib/supabase/server';

interface PersistImageRequest {
  imageUrl?: string;
  scope?: 'product' | 'shop';
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as PersistImageRequest;
    const rawUrl = String(body?.imageUrl || '').trim();

    const validation = validateSafeImageUrl(rawUrl);
    if (!validation.valid) {
      return NextResponse.json(
        { ok: false, storedImageUrl: null, error: validation.reason || 'URL gambar tidak valid.' },
        { status: 400 }
      );
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || '';
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
    const bucketPrefix = supabaseUrl
      ? `${supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/public/product-images/`
      : '';

    if (bucketPrefix && rawUrl.startsWith(bucketPrefix)) {
      return NextResponse.json({
        ok: true,
        storedImageUrl: rawUrl,
        deduplicated: true,
        status: 'ALREADY_STORED'
      });
    }

    const fetched = await fetchImageSafely(rawUrl, 8_000, 2);
    if (!fetched.ok || !fetched.buffer || !fetched.sha256 || !fetched.ext) {
      if (fetched.statusCode === 400) {
        return NextResponse.json(
          { ok: false, storedImageUrl: null, error: fetched.reason || 'Gambar ditolak oleh validasi keamanan.' },
          { status: 400 }
        );
      }
      return NextResponse.json({
        ok: true,
        storedImageUrl: null,
        fallbackUrl: rawUrl,
        status: 'FETCH_FALLBACK'
      });
    }

    if (!supabaseUrl) {
      return NextResponse.json({
        ok: true,
        storedImageUrl: null,
        fallbackUrl: rawUrl,
        status: 'STORAGE_UNAVAILABLE'
      });
    }

    const scope = body?.scope === 'shop' ? 'shop' : 'product';

    // Mode A: Server-side deduplicated upload memakai SUPABASE_SERVICE_ROLE_KEY
    if (serviceRoleKey) {
      const admin = createClient(supabaseUrl, serviceRoleKey, {
        auth: { autoRefreshToken: false, persistSession: false }
      });

      const objectPath = `shared/${scope}/${fetched.sha256}.${fetched.ext}`;
      const uploadRes = await admin.storage.from('product-images').upload(objectPath, fetched.buffer, {
        contentType: fetched.contentType || 'image/jpeg',
        cacheControl: '31536000',
        upsert: false
      });

      const publicUrlRes = admin.storage.from('product-images').getPublicUrl(objectPath);
      const storedImageUrl = publicUrlRes?.data?.publicUrl || null;

      if (uploadRes.error) {
        const msg = String(uploadRes.error.message || '').toLowerCase();
        if (msg.includes('already exists') || msg.includes('duplicate')) {
          return NextResponse.json({
            ok: true,
            storedImageUrl,
            deduplicated: true,
            status: 'DEDUPLICATED'
          });
        }
        return NextResponse.json({
          ok: true,
          storedImageUrl: null,
          fallbackUrl: rawUrl,
          status: 'UPLOAD_FALLBACK'
        });
      }

      return NextResponse.json({
        ok: true,
        storedImageUrl,
        deduplicated: false,
        status: 'STORED'
      });
    }

    // Mode B: Fallback upload terautentikasi per user (${user.id}/${scope}/${sha256}.${ext}) dengan upsert: true
    const serverSupabase = createSupabaseServerClient();
    if (serverSupabase) {
      const {
        data: { user }
      } = await serverSupabase.auth.getUser();
      if (user?.id) {
        const userObjectPath = `${user.id}/${scope}/${fetched.sha256}.${fetched.ext}`;
        const uploadRes = await serverSupabase.storage
          .from('product-images')
          .upload(userObjectPath, fetched.buffer, {
            contentType: fetched.contentType || 'image/jpeg',
            cacheControl: '31536000',
            upsert: true
          });

        const publicUrlRes = serverSupabase.storage.from('product-images').getPublicUrl(userObjectPath);
        const storedImageUrl = publicUrlRes?.data?.publicUrl || null;

        if (!uploadRes.error && storedImageUrl) {
          return NextResponse.json({
            ok: true,
            storedImageUrl,
            deduplicated: false,
            status: 'STORED_USER_SCOPED'
          });
        }
      }
    }

    return NextResponse.json({
      ok: true,
      storedImageUrl: null,
      fallbackUrl: rawUrl,
      status: 'STORAGE_UNAVAILABLE'
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, storedImageUrl: null, error: (err as Error).message || 'Gagal memproses gambar.' },
      { status: 400 }
    );
  }
}
