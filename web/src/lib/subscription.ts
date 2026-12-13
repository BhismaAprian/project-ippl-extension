export type SubscriptionPlan = 'free' | 'pro';
export type SubscriptionStatus = 'active' | 'expired' | 'pending';

export interface PlanQuotas {
  maxMarketProductsPerSession: number;
  maxProjectFolders: number;
  allowStoreVs: boolean;
  unlimitedAiTitle: boolean;
  fullCloudSync: boolean;
}

export interface SubscriptionSummary {
  plan: SubscriptionPlan;
  status: SubscriptionStatus;
  currentPeriodEnd: string | null;
  quotas: PlanQuotas;
  isPro: boolean;
}

export const FREE_QUOTAS: PlanQuotas = {
  maxMarketProductsPerSession: 40,
  maxProjectFolders: 2,
  allowStoreVs: false,
  unlimitedAiTitle: false,
  fullCloudSync: false
};

export const PRO_QUOTAS: PlanQuotas = {
  maxMarketProductsPerSession: 250,
  maxProjectFolders: 999,
  allowStoreVs: true,
  unlimitedAiTitle: true,
  fullCloudSync: true
};

export function getQuotasForPlan(plan: SubscriptionPlan): PlanQuotas {
  return plan === 'pro' ? PRO_QUOTAS : FREE_QUOTAS;
}

export function resolveSubscriptionSummary(row?: {
  plan?: string | null;
  status?: string | null;
  current_period_end?: string | null;
} | null): SubscriptionSummary {
  if (!row) {
    return {
      plan: 'free',
      status: 'active',
      currentPeriodEnd: null,
      quotas: FREE_QUOTAS,
      isPro: false
    };
  }

  const rawPlan = String(row.plan || 'free').toLowerCase() === 'pro' ? 'pro' : 'free';
  const rawStatus = String(row.status || 'active').toLowerCase();
  const periodEnd = row.current_period_end || null;
  const periodEndMs = periodEnd ? Date.parse(periodEnd) : NaN;
  const isExpired = rawPlan === 'pro' && Number.isFinite(periodEndMs) && periodEndMs < Date.now();

  if (rawPlan === 'pro' && rawStatus === 'active' && !isExpired) {
    return {
      plan: 'pro',
      status: 'active',
      currentPeriodEnd: periodEnd,
      quotas: PRO_QUOTAS,
      isPro: true
    };
  }

  return {
    plan: 'free',
    status: isExpired ? 'expired' : (rawStatus === 'pending' ? 'pending' : 'active'),
    currentPeriodEnd: periodEnd,
    quotas: FREE_QUOTAS,
    isPro: false
  };
}

export const DEFAULT_FREE_SUBSCRIPTION: SubscriptionSummary = resolveSubscriptionSummary(null);
