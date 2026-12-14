import { useMemo } from 'react';
import { format } from 'date-fns';
import { useMetricsContext, useMetricsQuery } from '@/hooks/useMetricsQuery';

export interface Ad {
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
  ad_set_id: string;
  facebook_ad_id: string | null;
  date_start: string | null;
  date_end: string | null;
  synced_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdWithMetrics extends Ad {
  sales: number;
  revenue: number;
  ad_set_name?: string;
  roi: number;
  roas: number;
  cpa_real: number;
}

interface DateRange {
  start: Date;
  end: Date;
}

/**
 * Ordem dos parâmetros igual à de useTopAds: sem filtros, as duas consultas
 * têm a mesma chave e viram uma só requisição.
 */
export function useAds(dateRange?: DateRange, adSetIds?: string[], connectionIds?: string[], campaignIds?: string[]) {
  const { effectiveId, activeWorkspaceId, targetUserId } = useMetricsContext();

  const from = dateRange ? format(dateRange.start, 'yyyy-MM-dd') : null;
  const to = dateRange ? format(dateRange.end, 'yyyy-MM-dd') : null;
  const adSets = adSetIds?.join(',') ?? '';
  const camp = campaignIds?.join(',') ?? '';
  const conn = connectionIds?.join(',') ?? '';
  const params = useMemo(() => {
    if (!effectiveId || !activeWorkspaceId || !from || !to) return null;
    const p = new URLSearchParams();
    p.set('from', from);
    p.set('to', to);
    p.set('workspace_id', activeWorkspaceId);
    if (adSets) p.set('ad_set_ids', adSets);
    if (camp) p.set('campaign_ids', camp);
    if (conn) p.set('connection_ids', conn);
    if (targetUserId) p.set('target_user_id', targetUserId);
    return p;
  }, [effectiveId, activeWorkspaceId, from, to, adSets, camp, conn, targetUserId]);

  const query = useMetricsQuery<AdWithMetrics[]>('/metrics/ads', params);

  return {
    ads: query.data ?? [],
    loading: query.isLoading,
    error: query.error?.message ?? null,
    refetch: query.refetch,
  };
}
