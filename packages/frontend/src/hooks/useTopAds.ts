import { useMemo } from 'react';
import { format } from 'date-fns';
import { useMetricsContext, useMetricsQuery } from '@/hooks/useMetricsQuery';

export interface TopAd {
  name: string;
  vendas: number;
  faturamento: number;
  gasto: number;
  roas: number;
}

interface DateRange {
  start: Date;
  end: Date;
}

function toTopAds(rows: any[]) {
  const topAds: TopAd[] = rows
    .filter((ad: any) => ad.sales > 0)
    .sort((a: any, b: any) => b.sales - a.sales)
    .slice(0, 10)
    .map((ad: any) => ({
      name: ad.name,
      vendas: ad.sales || 0,
      faturamento: ad.revenue || 0,
      gasto: ad.spend || 0,
      roas: ad.roas || 0,
    }));

  const metaTopAds: TopAd[] = rows
    .filter((ad: any) => (ad.conversions ?? 0) > 0)
    .sort((a: any, b: any) => (b.conversions ?? 0) - (a.conversions ?? 0))
    .slice(0, 10)
    .map((ad: any) => ({
      name: ad.name,
      vendas: ad.conversions ?? 0,
      faturamento: ad.meta_revenue || 0,
      gasto: ad.spend || 0,
      roas: ad.spend > 0 ? (ad.meta_revenue || 0) / ad.spend : 0,
    }));

  return { topAds, metaTopAds };
}

/**
 * Os 10 anúncios que mais venderam (last click e pela Meta). Usa a mesma
 * consulta de /metrics/ads que a aba Anúncios faz sem filtro, então as duas
 * dividem uma requisição.
 */
export function useTopAds(dateRange?: DateRange) {
  const { effectiveId, activeWorkspaceId, targetUserId } = useMetricsContext();

  const from = dateRange ? format(dateRange.start, 'yyyy-MM-dd') : null;
  const to = dateRange ? format(dateRange.end, 'yyyy-MM-dd') : null;
  const params = useMemo(() => {
    if (!effectiveId || !activeWorkspaceId) return null;
    const p = new URLSearchParams();
    if (from && to) {
      p.set('from', from);
      p.set('to', to);
    }
    p.set('workspace_id', activeWorkspaceId);
    if (targetUserId) p.set('target_user_id', targetUserId);
    return p;
  }, [effectiveId, activeWorkspaceId, from, to, targetUserId]);

  const query = useMetricsQuery<any[]>('/metrics/ads', params);
  const { topAds, metaTopAds } = useMemo(() => toTopAds(query.data ?? []), [query.data]);

  return {
    topAds,
    metaTopAds,
    loading: query.isLoading,
    error: query.error?.message ?? null,
    refetch: query.refetch,
  };
}
