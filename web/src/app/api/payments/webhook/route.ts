import { NextResponse } from 'next/server';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import {
  isMidtransSettlementStatus,
  PRO_PLAN_DURATION_DAYS,
  verifyMidtransSignature
} from '@/lib/midtrans';

interface MidtransWebhookPayload {
  order_id?: string;
  status_code?: string;
  gross_amount?: string;
  signature_key?: string;
  transaction_status?: string;
  fraud_status?: string;
  payment_type?: string;
}

export async function POST(request: Request) {
  try {
    const serverKey = process.env.MIDTRANS_SERVER_KEY?.trim() || '';
    if (!serverKey) {
      return NextResponse.json(
        { ok: false, error: 'MIDTRANS_SERVER_KEY belum dikonfigurasi pada server.' },
        { status: 503 }
      );
    }

    const body = (await request.json()) as MidtransWebhookPayload;
    const orderId = String(body?.order_id || '').trim();
    const statusCode = String(body?.status_code || '').trim();
    const grossAmount = String(body?.gross_amount || '').trim();
    const signatureKey = String(body?.signature_key || '').trim();
    const transactionStatus = String(body?.transaction_status || 'pending').trim().toLowerCase();
    const fraudStatus = body?.fraud_status ? String(body.fraud_status).trim().toLowerCase() : null;
    const paymentType = body?.payment_type ? String(body.payment_type).trim() : null;

    const validSignature = verifyMidtransSignature({
      orderId,
      statusCode,
      grossAmount,
      signatureKey,
      serverKey
    });

    if (!validSignature) {
      return NextResponse.json({ ok: false, error: 'INVALID_SIGNATURE' }, { status: 401 });
    }

    const admin = createSupabaseAdminClient();
    if (!admin) {
      return NextResponse.json(
        { ok: false, error: 'SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi untuk webhook.' },
        { status: 503 }
      );
    }

    const { data: txRow, error: txLookupErr } = await admin
      .from('payment_transactions')
      .select('id, user_id, gross_amount')
      .eq('order_id', orderId)
      .maybeSingle();

    if (txLookupErr || !txRow) {
      return NextResponse.json({ ok: false, error: 'ORDER_NOT_FOUND' }, { status: 404 });
    }

    await admin
      .from('payment_transactions')
      .update({
        payment_type: paymentType,
        transaction_status: transactionStatus,
        raw_payload: body as Record<string, unknown>,
        updated_at: new Date().toISOString()
      })
      .eq('order_id', orderId);

    const activatedPro = isMidtransSettlementStatus(transactionStatus, fraudStatus);
    if (activatedPro) {
      const periodEnd = new Date(Date.now() + PRO_PLAN_DURATION_DAYS * 24 * 60 * 60 * 1000).toISOString();
      await admin
        .from('user_subscriptions')
        .upsert(
          {
            user_id: txRow.user_id,
            plan: 'pro',
            status: 'active',
            current_period_end: periodEnd,
            updated_at: new Date().toISOString()
          },
          { onConflict: 'user_id' }
        );
    }

    return NextResponse.json({
      ok: true,
      orderId,
      transactionStatus,
      activatedPro
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: (err as Error).message || 'Webhook processing error' },
      { status: 500 }
    );
  }
}
