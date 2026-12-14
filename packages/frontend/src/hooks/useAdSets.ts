import { useMemo } from 'react';
import { format } from 'date-fns';
import { useMetricsContext, useMetricsQuery } from '@/hooks/useMetricsQuery';

export interface AdSet {
  id: string;
  name: string;
  status: string;
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  initiate_checkouts: number;
  cpc: number;
  cpm: number;
  ctr: number;
  campaign_id: string;
  facebook_adset_id: string | null;
  date_start: string | null;
  date_end: string | null;
  daily_budget: number | null;
  lifetime_budget: number | null;
  synced_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdSetWithMetrics extends AdSet {
  sales: number;
  revenue: number;
  campaign_name?: string;
  roi: number;
  roas: number;
  cpa_real: number;
}

interface DateRange {
  start: Date;
  end: Date;
}

export function useAdSets(dateRange?: DateRange, campaignIds?: string[], connectionIds?: string[]) {
  const { effectiveId, activeWorkspaceId, targetUserId } = useMetricsContext();

  const from = dateRange ? format(dateRange.start, 'yyyy-MM-dd') : null;
  const to = dateRange ? format(dateRange.end, 'yyyy-MM-dd') : null;
  const camp = campaignIds?.join(',') ?? '';
  const conn = connectionIds?.join(',') ?? '';
  const params = useMemo(() => {
    if (!effectiveId || !activeWorkspaceId || !from || !to) return null;
    const p = new URLSearchParams();
    p.set('from', from);
    p.set('to', to);
    p.set('workspace_id', activeWorkspaceId);
    if (camp) p.set('campaign_ids', camp);
    if (conn) p.set('connection_ids', conn);
    if (targetUserId) p.set('target_user_id', targetUserId);
    return p;
  }, [effectiveId, activeWorkspaceId, from, to, camp, conn, targetUserId]);

  const query = useMetricsQuery<AdSetWithMetrics[]>('/metrics/ad-sets', params);

  const patchStatus = (facebookId: string, newStatus: string) => {
    query.patch((prev) => prev.map((a) => (a.facebook_adset_id === facebookId ? { ...a, status: newStatus } : a)));
  };

  const patchBudget = (facebookId: string, budgetType: 'daily' | 'lifetime', amountCents: number) => {
    const amountInReais = amountCents / 100;
    query.patch((prev) =>
      prev.map((a) => {
        if (a.facebook_adset_id !== facebookId) return a;
        return budgetType === 'daily'
          ? { ...a, daily_budget: amountInReais, lifetime_budget: null }
          : { ...a, lifetime_budget: amountInReais, daily_budget: null };
      }),
    );
  };

  return {
    adSets: query.data ?? [],
    loading: query.isLoading,
    error: query.error?.message ?? null,
    refetch: query.refetch,
    patchBudget,
    patchStatus,
  };
}
