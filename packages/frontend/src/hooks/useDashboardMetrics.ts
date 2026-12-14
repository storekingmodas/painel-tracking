import { useMemo } from 'react';
import { format } from 'date-fns';
import { useMetricsContext, useMetricsQuery } from '@/hooks/useMetricsQuery';
import { DateRange } from '@/components/DateRangeFilter';

export interface DashboardMetrics {
  grossRevenue: number;
  netRevenue: number;
  adSpend: number;
  adSpendTax: number;
  adSpendTaxPercentage: number;
  roas: number;
  cpa: number;
  salesCount: number;
}

export interface ChartPoint {
  date: string;
  revenue: number;
  spend: number;
}

export interface RegionPoint {
  state: string;
  sales: number;
  revenue: number;
  percentage: number;
}

export interface RecentSale {
  id: string;
  product_name: string | null;
  sold_at: string;
  amount: number;
}

export interface DashboardResponse {
  metrics: DashboardMetrics;
  chartData: ChartPoint[];
  regions: RegionPoint[];
  lifetimeRevenue: number;
  recentSales: RecentSale[];
}

const EMPTY_RESPONSE: DashboardResponse = {
  metrics: {
    grossRevenue: 0,
    netRevenue: 0,
    adSpend: 0,
    adSpendTax: 0,
    adSpendTaxPercentage: 0,
    roas: 0,
    cpa: 0,
    salesCount: 0,
  },
  chartData: [],
  regions: [],
  lifetimeRevenue: 0,
  recentSales: [],
};

export function useDashboardMetrics(
  dateRange: DateRange,
  connectionIds?: string[],
  productNames?: string[],
) {
  const { effectiveId, activeWorkspaceId, targetUserId } = useMetricsContext();

  const from = format(dateRange.from, 'yyyy-MM-dd');
  const to = format(dateRange.to, 'yyyy-MM-dd');
  const conn = connectionIds?.join(',') ?? '';
  const products = productNames?.join(',') ?? '';
  const params = useMemo(() => {
    if (!effectiveId || !activeWorkspaceId) return null;
    const p = new URLSearchParams();
    // "Todo período" sends no dates at all. The backend resolves the start
    // from the first sale, bounded by Facebook's insights retention, and uses
    // that one window for both revenue and ad spend — sending a date from
    // here is how the two end up on different windows and ROAS goes wrong.
    if (dateRange.allTime) {
      p.set('period', 'all');
    } else {
      p.set('from', from);
      p.set('to', to);
    }
    p.set('workspace_id', activeWorkspaceId);
    if (targetUserId) p.set('target_user_id', targetUserId);
    if (conn) p.set('connection_ids', conn);
    if (products) p.set('product_names', products);
    return p;
  }, [effectiveId, activeWorkspaceId, dateRange.allTime, from, to, conn, products, targetUserId]);

  const query = useMetricsQuery<DashboardResponse>('/metrics/dashboard', params);

  return { ...(query.data ?? EMPTY_RESPONSE), loading: query.isLoading, refetch: query.refetch };
}
