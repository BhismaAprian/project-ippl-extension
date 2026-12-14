import crypto from 'node:crypto';
export {
  MIDTRANS_PRODUCTION_API_BASE,
  MIDTRANS_PRODUCTION_SNAP_JS,
  MIDTRANS_PRODUCTION_SNAP_URL,
  MIDTRANS_SANDBOX_API_BASE,
  MIDTRANS_SANDBOX_SNAP_JS,
  buildMidtransSnapPayload,
  getMidtransEndpoints,
  getMidtransTransactionStatus,
  isMidtransCancelledOrExpiredStatus,
  isMidtransProduction,
  type MidtransCustomerDetails,
  type MidtransItemDetail,
  type MidtransSnapPayload,
  type MidtransStatusResult
} from '@/lib/server/midtrans';

export const PRO_MONTHLY_PRICE_IDR = 49000;
export const PRO_PLAN_DURATION_DAYS = 30;
export const MIDTRANS_SANDBOX_SNAP_URL = 'https://app.sandbox.midtrans.com/snap/v1/transactions';

export interface MidtransSnapResult {
  mode: 'midtrans_sandbox' | 'midtrans_production' | 'sandbox_simulation';
  isSandbox?: boolean;
  orderId: string;
  grossAmount: number;
  snapToken: string;
  redirectUrl: string | null;
  note: string;
}

export function generateMidtransOrderId(userId: string): string {
  const shortUid = String(userId || 'usr')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 8)
    .toUpperCase();
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `SI-PRO-${Date.now()}-${shortUid}-${rand}`;
}

export function computeMidtransSignature(
  orderId: string,
  statusCode: string,
  grossAmount: string,
  serverKey: string
): string {
  const raw = `${orderId}${statusCode}${grossAmount}${serverKey}`;
  return crypto.createHash('sha512').update(raw).digest('hex');
}

export function verifyMidtransSignature(params: {
  orderId: string;
  statusCode: string;
  grossAmount: string;
  signatureKey: string;
  serverKey: string;
}): boolean {
  const { orderId, statusCode, grossAmount, signatureKey, serverKey } = params;
  if (!orderId || !statusCode || !grossAmount || !signatureKey || !serverKey) {
    return false;
  }
  const expected = computeMidtransSignature(orderId, statusCode, grossAmount, serverKey);
  const a = Buffer.from(expected.toLowerCase(), 'utf8');
  const b = Buffer.from(String(signatureKey).trim().toLowerCase(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function isMidtransSettlementStatus(transactionStatus: string, fraudStatus?: string | null): boolean {
  const tx = String(transactionStatus || '').toLowerCase();
  const fraud = String(fraudStatus || '').toLowerCase();
  if (tx === 'settlement') return true;
  if (tx === 'capture' && (!fraud || fraud === 'accept')) return true;
  return false;
}

export async function createMidtransSnapTransaction(params: {
  orderId: string;
  grossAmount: number;
  customerEmail: string;
  customerName?: string | null;
  finishUrl?: string;
}): Promise<MidtransSnapResult> {
  const serverKey = process.env.MIDTRANS_SERVER_KEY?.trim() || '';
  if (!serverKey) {
    return {
      mode: 'sandbox_simulation',
      orderId: params.orderId,
      grossAmount: params.grossAmount,
      snapToken: `sim_snap_${params.orderId}`,
      redirectUrl: null,
      note: 'MIDTRANS_SERVER_KEY belum diisi pada server; berjalan dalam mode simulasi Sandbox lokal.'
    };
  }

  const basicAuth = Buffer.from(`${serverKey}:`).toString('base64');
  const payload = {
    transaction_details: {
      order_id: params.orderId,
      gross_amount: params.grossAmount
    },
    item_details: [
      {
        id: 'SI-PRO-MONTHLY',
        price: params.grossAmount,
        quantity: 1,
        name: 'Shopping Intelligence Pro (30 Hari)'
      }
    ],
    customer_details: {
      first_name: (params.customerName || params.customerEmail.split('@')[0] || 'Pengguna').slice(0, 50),
      email: params.customerEmail
    },
    callbacks: params.finishUrl
      ? { finish: params.finishUrl }
      : undefined
  };

  const resp = await fetch(MIDTRANS_SANDBOX_SNAP_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Basic ${basicAuth}`
    },
    body: JSON.stringify(payload)
  });

  const data = (await resp.json().catch(() => ({}))) as {
    token?: string;
    redirect_url?: string;
    error_messages?: string[];
  };

  if (!resp.ok || !data.token) {
    const errDetail = Array.isArray(data.error_messages) ? data.error_messages.join('; ') : `HTTP ${resp.status}`;
    throw new Error(`Midtrans Snap Sandbox gagal membuat transaksi: ${errDetail}`);
  }

  return {
    mode: 'midtrans_sandbox',
    orderId: params.orderId,
    grossAmount: params.grossAmount,
    snapToken: data.token,
    redirectUrl: data.redirect_url || null,
    note: 'Transaksi Midtrans Snap Sandbox siap dibayar.'
  };
}
