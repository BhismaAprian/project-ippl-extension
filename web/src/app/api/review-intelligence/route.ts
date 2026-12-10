import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import {
  computeRatingDistribution,
  computeSentimentScore,
  normalizeReviewItems,
  type RatingDistribution,
  type ReviewAiSummary,
  type ReviewIntelligenceEvidenceSource,
  type ReviewIntelligenceRecord
} from '@/lib/review-intelligence-store';

function rowToRecord(row: Record<string, unknown>): ReviewIntelligenceRecord {
  const reviews = normalizeReviewItems(
    Array.isArray(row.reviews_json) ? (row.reviews_json as Array<Record<string, unknown>>) : []
  );
  const rawDist = row.rating_distribution_json as RatingDistribution | undefined;
  const dist = rawDist && typeof rawDist === 'object' ? rawDist : computeRatingDistribution(reviews);
  return {
    id: row.id ? String(row.id) : undefined,
    entityType: row.entity_type === 'shop' ? 'shop' : 'product',
    entityKey: String(row.entity_key || ''),
    entityTitle: String(row.entity_title || ''),
    marketplace: String(row.marketplace || 'shopee'),
    sourceUrl: row.source_url ? String(row.source_url) : null,
    storedImageUrl: row.stored_image_url ? String(row.stored_image_url) : null,
    reviews,
    ratingDistribution: dist,
    totalReviewsCaptured: Number(row.total_reviews_captured) || reviews.length,
    aiSummary: (row.ai_summary_json as ReviewAiSummary) || undefined,
    evidenceSources: Array.isArray(row.evidence_sources_json)
      ? (row.evidence_sources_json as ReviewIntelligenceEvidenceSource[])
      : [],
    updatedAt: String(row.updated_at || new Date().toISOString()),
    source: 'cloud'
  };
}

export async function GET(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ ok: true, mode: 'guest', records: [] });
    }
    const {
      data: { user }
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ ok: true, mode: 'guest', records: [] });
    }

    const { searchParams } = new URL(request.url);
    const entityType = searchParams.get('entityType');
    const entityKey = searchParams.get('entityKey');

    let query = supabase
      .from('review_intelligence')
      .select(
        'id, entity_type, entity_key, entity_title, marketplace, source_url, stored_image_url, reviews_json, rating_distribution_json, total_reviews_captured, ai_summary_json, evidence_sources_json, updated_at'
      )
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false })
      .limit(50);

    if (entityType === 'product' || entityType === 'shop') {
      query = query.eq('entity_type', entityType);
    }
    if (entityKey) {
      query = query.eq('entity_key', entityKey);
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ ok: false, error: error.message, records: [] }, { status: 200 });
    }

    const records = ((data || []) as Array<Record<string, unknown>>).map(rowToRecord);
    return NextResponse.json({ ok: true, mode: 'cloud', records });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: (err as Error).message || 'Gagal memuat review intelligence.', records: [] },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Partial<ReviewIntelligenceRecord>;
    const entityType = body.entityType === 'shop' ? 'shop' : 'product';
    const entityKey = String(body.entityKey || '').trim().slice(0, 180);
    const entityTitle = String(body.entityTitle || '').trim().slice(0, 200);
    const marketplace = String(body.marketplace || 'shopee').toLowerCase();

    if (!entityKey || !entityTitle) {
      return NextResponse.json(
        { ok: false, error: 'entityKey dan entityTitle wajib diisi.' },
        { status: 400 }
      );
    }

    const reviews = normalizeReviewItems((body.reviews || []) as unknown as Array<Record<string, unknown>>);
    const dist =
      reviews.length > 0
        ? computeRatingDistribution(reviews)
        : body.ratingDistribution || { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
    const totalCaptured = Math.max(reviews.length, Number(body.totalReviewsCaptured) || 0);
    const sentimentScore =
      body.aiSummary?.sentimentScore ?? computeSentimentScore(reviews, dist);
    const aiSummary: ReviewAiSummary = {
      ...(body.aiSummary || {}),
      sentimentScore
    };

    const record: ReviewIntelligenceRecord = {
      entityType,
      entityKey,
      entityTitle,
      marketplace,
      sourceUrl: body.sourceUrl || null,
      storedImageUrl: body.storedImageUrl || null,
      reviews,
      ratingDistribution: dist,
      totalReviewsCaptured: totalCaptured,
      aiSummary,
      evidenceSources: Array.isArray(body.evidenceSources) ? body.evidenceSources : [],
      updatedAt: body.updatedAt || new Date().toISOString(),
      source: 'local'
    };

    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ ok: true, mode: 'guest', persisted: false, record });
    }
    const {
      data: { user }
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ ok: true, mode: 'guest', persisted: false, record });
    }

    const { data, error } = await supabase
      .from('review_intelligence')
      .upsert(
        {
          user_id: user.id,
          entity_type: entityType,
          entity_key: entityKey,
          entity_title: entityTitle,
          marketplace,
          source_url: record.sourceUrl,
          stored_image_url: record.storedImageUrl,
          reviews_json: reviews,
          rating_distribution_json: dist,
          total_reviews_captured: totalCaptured,
          ai_summary_json: aiSummary,
          evidence_sources_json: record.evidenceSources || [],
          updated_at: record.updatedAt
        },
        { onConflict: 'user_id,entity_type,entity_key' }
      )
      .select(
        'id, entity_type, entity_key, entity_title, marketplace, source_url, stored_image_url, reviews_json, rating_distribution_json, total_reviews_captured, ai_summary_json, evidence_sources_json, updated_at'
      )
      .single();

    if (error) {
      return NextResponse.json({
        ok: true,
        mode: 'cloud_fallback_local',
        persisted: false,
        warning: error.message,
        record
      });
    }

    return NextResponse.json({
      ok: true,
      mode: 'cloud',
      persisted: true,
      record: rowToRecord(data as Record<string, unknown>)
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: (err as Error).message || 'Gagal menyimpan review intelligence.' },
      { status: 500 }
    );
  }
}
