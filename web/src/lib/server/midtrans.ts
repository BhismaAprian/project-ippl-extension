import crypto from 'node:crypto';

export const PRO_MONTHLY_PRICE_IDR = 49000;
export const PRO_PLAN_DURATION_DAYS = 30;
export const MIDTRANS_SANDBOX_SNAP_URL = 'https://app.sandbox.midtrans.com/snap/v1/transactions';
export const MIDTRANS_PRODUCTION_SNAP_URL = 'https://app.midtrans.com/snap/v1/transactions';
export const MIDTRANS_SANDBOX_API_BASE = 'https://api.sandbox.midtrans.com';
export const MIDTRANS_PRODUCTION_API_BASE = 'https://api.midtrans.com';
export const MIDTRANS_SANDBOX_SNAP_JS = 'https://app.sandbox.midtrans.com/snap/snap.js';
export const MIDTRANS_PRODUCTION_SNAP_JS = 'https://app.midtrans.com/snap/snap.js';

export interface MidtransCustomerDetails {
  first_name: string;
  email: string;
  phone?: string;
}

export interface MidtransItemDetail {
  id: string;
  price: number;
  quantity: number;
  name: string;
}

export interface MidtransSnapPayload {
  transaction_details: {
    order_id: string;
    gross_amount: number;
  };
  item_details: MidtransItemDetail[];
  customer_details: MidtransCustomerDetails;
  callbacks?: {
    finish: string;
  };
}

export interface MidtransSnapResult {
  mode: 'midtrans_sandbox' | 'midtrans_production' | 'sandbox_simulation';
  isSandbox: boolean;
  orderId: string;
  grossAmount: number;
  snapToken: string;
  redirectUrl: string | null;
  note: string;
}

export interface MidtransStatusResult {
  ok: boolean;
  isSandbox: boolean;
  orderId: string;
  statusCode: string;
  transactionStatus: string;
  fraudStatus: string | null;
  paymentType: string | null;
  grossAmount: string | null;
  raw: Record<string, unknown>;
  error?: string;
}

export function isMidtransProduction(): boolean {
  return String(process.env.MIDTRANS_IS_PRODUCTION || '').trim().toLowerCase() === 'true';
}

export function getMidtransEndpoints() {
  const prod = isMidtransProduction();
  return {
    isSandbox: !prod,
    snapUrl: prod ? MIDTRANS_PRODUCTION_SNAP_URL : MIDTRANS_SANDBOX_SNAP_URL,
    apiBase: prod ? MIDTRANS_PRODUCTION_API_BASE : MIDTRANS_SANDBOX_API_BASE,
    snapJsUrl: prod ? MIDTRANS_PRODUCTION_SNAP_JS : MIDTRANS_SANDBOX_SNAP_JS
  };
}

export function generateMidtransOrderId(userId?: string | null): string {
  const shortUid = String(userId || 'GUEST')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 6)
    .toUpperCase() || 'GUEST';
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
  serverKey?: string;
}): boolean {
  const serverKey = (params.serverKey ?? process.env.MIDTRANS_SERVER_KEY ?? '').trim();
  const { orderId, statusCode, grossAmount, signatureKey } = params;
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

export function isMidtransCancelledOrExpiredStatus(transactionStatus: string): 'expired' | 'cancelled' | null {
  const tx = String(transactionStatus || '').toLowerCase();
  if (tx === 'expire') return 'expired';
  if (tx === 'cancel' || tx === 'deny') return 'cancelled';
  return null;
}

export function buildMidtransSnapPayload(params: {
  orderId: string;
  grossAmount: number;
  customerDetails?: Partial<MidtransCustomerDetails>;
  customerEmail?: string;
  customerName?: string | null;
  itemDetails?: MidtransItemDetail[];
  finishUrl?: string;
}): MidtransSnapPayload {
  const grossAmount = Math.max(1000, Math.round(Number(params.grossAmount) || PRO_MONTHLY_PRICE_IDR));
  const email = (
    params.customerDetails?.email ||
    params.customerEmail ||
    'tamu-sandbox@shopping-intelligence.local'
  ).trim();
  const firstName = (
    params.customerDetails?.first_name ||
    params.customerName ||
    email.split('@')[0] ||
    'Pengguna'
  ).slice(0, 50);

  const itemDetails: MidtransItemDetail[] =
    Array.isArray(params.itemDetails) && params.itemDetails.length > 0
      ? params.itemDetails
      : [
          {
            id: 'SI-PRO-MONTHLY',
            price: grossAmount,
            quantity: 1,
            name: 'Shopping Intelligence Pro (30 Hari)'
          }
        ];

  return {
    transaction_details: {
      order_id: params.orderId,
      gross_amount: grossAmount
    },
    item_details: itemDetails,
    customer_details: {
      first_name: firstName,
      email,
      ...(params.customerDetails?.phone ? { phone: params.customerDetails.phone } : {})
    },
    ...(params.finishUrl ? { callbacks: { finish: params.finishUrl } } : {})
  };
}

export async function createMidtransSnapTransaction(params: {
  orderId: string;
  grossAmount: number;
  customerDetails?: Partial<MidtransCustomerDetails>;
  customerEmail?: string;
  customerName?: string | null;
  itemDetails?: MidtransItemDetail[];
  finishUrl?: string;
}): Promise<MidtransSnapResult> {
  const endpoints = getMidtransEndpoints();
  const serverKey = process.env.MIDTRANS_SERVER_KEY?.trim() || '';
  if (!serverKey) {
    return {
      mode: 'sandbox_simulation',
      isSandbox: true,
      orderId: params.orderId,
      grossAmount: params.grossAmount,
      snapToken: `sim_snap_${params.orderId}`,
      redirectUrl: null,
      note: 'MIDTRANS_SERVER_KEY belum diisi pada server; berjalan dalam mode simulasi Sandbox lokal.'
    };
  }

  const basicAuth = Buffer.from(`${serverKey}:`).toString('base64');
  const payload = buildMidtransSnapPayload(params);

  const resp = await fetch(endpoints.snapUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Basic ${basicAuth}`
    },
    body: JSON.stringify(payload),
    cache: 'no-store'
  });

  const data = (await resp.json().catch(() => ({}))) as {
    token?: string;
    redirect_url?: string;
    error_messages?: string[];
  };

  if (!resp.ok || !data.token) {
    const errDetail = Array.isArray(data.error_messages) ? data.error_messages.join('; ') : `HTTP ${resp.status}`;
    throw new Error(`Midtrans Snap gagal membuat transaksi: ${errDetail}`);
  }

  return {
    mode: endpoints.isSandbox ? 'midtrans_sandbox' : 'midtrans_production',
    isSandbox: endpoints.isSandbox,
    orderId: params.orderId,
    grossAmount: payload.transaction_details.gross_amount,
    snapToken: data.token,
    redirectUrl: data.redirect_url || null,
    note: endpoints.isSandbox
      ? 'Transaksi Midtrans Snap Sandbox siap dibayar melalui popup Snap atau Payment Simulator.'
      : 'Transaksi Midtrans Snap siap dibayar.'
  };
}

export async function getMidtransTransactionStatus(orderId: string): Promise<MidtransStatusResult> {
  const cleanOrderId = String(orderId || '').trim();
  const endpoints = getMidtransEndpoints();
  const serverKey = process.env.MIDTRANS_SERVER_KEY?.trim() || '';

  if (!cleanOrderId) {
    return {
      ok: false,
      isSandbox: endpoints.isSandbox,
      orderId: '',
      statusCode: '400',
      transactionStatus: 'unknown',
      fraudStatus: null,
      paymentType: null,
      grossAmount: null,
      raw: {},
      error: 'orderId wajib diisi.'
    };
  }

  if (!serverKey) {
    return {
      ok: false,
      isSandbox: true,
      orderId: cleanOrderId,
      statusCode: '503',
      transactionStatus: 'pending',
      fraudStatus: null,
      paymentType: null,
      grossAmount: null,
      raw: {},
      error: 'MIDTRANS_SERVER_KEY belum dikonfigurasi pada server.'
    };
  }

  const basicAuth = Buffer.from(`${serverKey}:`).toString('base64');
  const statusUrl = `${endpoints.apiBase}/v2/${encodeURIComponent(cleanOrderId)}/status`;

  const resp = await fetch(statusUrl, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Basic ${basicAuth}`
    },
    cache: 'no-store'
  });

  const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
  const statusCode = String(data.status_code || resp.status);
  const transactionStatus = String(data.transaction_status || '').toLowerCase();

  if (!resp.ok || statusCode === '404' || !transactionStatus) {
    return {
      ok: false,
      isSandbox: endpoints.isSandbox,
      orderId: cleanOrderId,
      statusCode,
      transactionStatus: transactionStatus || 'pending',
      fraudStatus: data.fraud_status ? String(data.fraud_status).toLowerCase() : null,
      paymentType: data.payment_type ? String(data.payment_type) : null,
      grossAmount: data.gross_amount ? String(data.gross_amount) : null,
      raw: data,
      error: String(data.status_message || `Transaksi belum terkonfirmasi di Midtrans (${statusCode}).`)
    };
  }

  return {
    ok: true,
    isSandbox: endpoints.isSandbox,
    orderId: String(data.order_id || cleanOrderId),
    statusCode,
    transactionStatus,
    fraudStatus: data.fraud_status ? String(data.fraud_status).toLowerCase() : null,
    paymentType: data.payment_type ? String(data.payment_type) : null,
    grossAmount: data.gross_amount ? String(data.gross_amount) : null,
    raw: data
  };
}
