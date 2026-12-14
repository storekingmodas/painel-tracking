import { useMemo } from 'react';
import { format } from 'date-fns';
import { useMetricsContext, useMetricsQuery } from '@/hooks/useMetricsQuery';

export interface Campaign {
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
  facebook_campaign_id: string | null;
  date_start: string | null;
  date_end: string | null;
  objective: string | null;
  daily_budget: number | null;
  lifetime_budget: number | null;
  synced_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CampaignWithMetrics extends Campaign {
  sales: number;
  revenue: number;
  refunds: number;
  refund_amount: number;
  net_sales: number;
  net_revenue: number;
  roi: number;
  roas: number;
  cpa_real: number;
}

interface DateRange {
  start: Date;
  end: Date;
}

export function useCampaigns(dateRange?: DateRange, connectionIds?: string[]) {
  const { effectiveId, activeWorkspaceId, targetUserId } = useMetricsContext();

  const from = dateRange ? format(dateRange.start, 'yyyy-MM-dd') : null;
  const to = dateRange ? format(dateRange.end, 'yyyy-MM-dd') : null;
  const conn = connectionIds?.join(',') ?? '';
  const params = useMemo(() => {
    if (!effectiveId || !activeWorkspaceId) return null;
    const p = new URLSearchParams();
    if (from && to) {
      p.set('from', from);
      p.set('to', to);
    }
    p.set('workspace_id', activeWorkspaceId);
    if (conn) p.set('connection_ids', conn);
    if (targetUserId) p.set('target_user_id', targetUserId);
    return p;
  }, [effectiveId, activeWorkspaceId, from, to, conn, targetUserId]);

  const query = useMetricsQuery<CampaignWithMetrics[]>('/metrics/campaigns', params);

  const patchStatus = (facebookId: string, newStatus: string) => {
    query.patch((prev) => prev.map((c) => (c.facebook_campaign_id === facebookId ? { ...c, status: newStatus } : c)));
  };

  const patchBudget = (facebookId: string, budgetType: 'daily' | 'lifetime', amountCents: number) => {
    const amountInReais = amountCents / 100;
    query.patch((prev) =>
      prev.map((c) => {
        if (c.facebook_campaign_id !== facebookId) return c;
        return budgetType === 'daily'
          ? { ...c, daily_budget: amountInReais, lifetime_budget: null }
          : { ...c, lifetime_budget: amountInReais, daily_budget: null };
      }),
    );
  };

  return {
    campaigns: query.data ?? [],
    loading: query.isLoading,
    error: query.error?.message ?? null,
    refetch: query.refetch,
    patchBudget,
    patchStatus,
  };
}
