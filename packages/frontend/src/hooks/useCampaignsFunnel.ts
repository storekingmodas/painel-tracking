import { useMemo } from 'react';
import { format } from 'date-fns';
import { useMetricsContext, useMetricsQuery } from '@/hooks/useMetricsQuery';

export interface CampaignsFunnelData {
  linkClicks: number;
  landingPageViews: number;
  initiateCheckouts: number;
  sales: number;
  loading: boolean;
}

interface DateRange {
  start: Date;
  end: Date;
}

export function useCampaignsFunnel(
  dateRange: DateRange,
  campaignIds: string[]
): CampaignsFunnelData {
  const { effectiveId, activeWorkspaceId, targetUserId } = useMetricsContext();

  const from = format(dateRange.start, 'yyyy-MM-dd');
  const to = format(dateRange.end, 'yyyy-MM-dd');
  const hasCampaigns = campaignIds.length > 0;
  const params = useMemo(() => {
    if (!effectiveId || !activeWorkspaceId || !hasCampaigns) return null;
    const p = new URLSearchParams();
    p.set('from', from);
    p.set('to', to);
    p.set('workspace_id', activeWorkspaceId);
    if (targetUserId) p.set('target_user_id', targetUserId);
    return p;
  }, [effectiveId, activeWorkspaceId, from, to, hasCampaigns, targetUserId]);

  const query = useMetricsQuery<any[]>('/metrics/daily-spend', params);

  const totals = useMemo(() => {
    let linkClicks = 0;
    let landingPageViews = 0;
    let initiateCheckouts = 0;
    let sales = 0;
    for (const row of Array.isArray(query.data) ? query.data : []) {
      linkClicks += row.link_clicks || 0;
      landingPageViews += row.landing_page_views || 0;
      initiateCheckouts += row.initiate_checkouts || 0;
      sales += row.conversions || 0;
    }
    return { linkClicks, landingPageViews, initiateCheckouts, sales };
  }, [query.data]);

  return { ...totals, loading: query.isLoading };
}
