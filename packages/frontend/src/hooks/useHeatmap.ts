import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { useRefetch } from '@/contexts/RefetchContext';
import { useWorkspaceContext } from '@/contexts/WorkspaceContext';
import type { DateRange } from '@/components/DateRangeFilter';
import { api } from '@/lib/api';

export type HeatDevice = 'mobile' | 'desktop';

export interface HeatmapPage {
  url: string;
  views: number;
  mobile: number;
  desktop: number;
}

export interface HeatmapData {
  /** Exibições da página que entraram no mapa. */
  views: number;
  /** Altura mediana da página, em px, no aparelho escolhido. */
  docHeight: number;
  /** Até onde rolaram, em % da altura, em média. */
  averageDepth: number;
  /** [coluna de 2% da largura (0-49), linha de 0,25% da altura (0-399), cliques]. */
  clicks: [number, number, number][];
  /** % das exibições que chegaram a cada faixa de 5% da página (20 faixas). */
  reach: number[];
  /** Segundos médios em que cada faixa esteve na tela (20 faixas). */
  attention: number[];
}

export interface AdEngagement {
  adKey: string;
  adName: string | null;
  campaignName: string | null;
  views: number;
  /** % da página, em média. */
  averageDepth: number;
  /** % das exibições que passaram da metade / chegaram a 90%. */
  reachHalf: number;
  reachEnd: number;
  clicksPerView: number;
  averageSeconds: number;
  /** % das exibições cuja visita foi ao checkout. */
  checkoutRate: number;
}

function rangeParams(workspaceId: string, dateRange: DateRange, extra: Record<string, string | null | undefined> = {}) {
  const params = new URLSearchParams({ workspace_id: workspaceId });
  if (dateRange.allTime) params.set('period', 'all');
  else {
    params.set('from', format(dateRange.from, 'yyyy-MM-dd'));
    params.set('to', format(dateRange.to, 'yyyy-MM-dd'));
  }
  for (const [k, v] of Object.entries(extra)) if (v) params.set(k, v);
  return params.toString();
}

/** O mapa está ligado na área? Ligar faz o tracker.js levar o bloco do mapa. */
export function useHeatmapSettings() {
  const { activeWorkspaceId } = useWorkspaceContext();
  const queryClient = useQueryClient();
  const key = ['heatmap-settings', activeWorkspaceId];

  const query = useQuery<{ enabled: boolean }, Error>({
    queryKey: key,
    enabled: !!activeWorkspaceId,
    retry: false,
    queryFn: () => api.get(`/tracking/heatmap/settings?workspace_id=${activeWorkspaceId}`),
  });

  const mutation = useMutation<{ enabled: boolean }, Error, boolean>({
    mutationFn: (enabled) => api.patch('/tracking/heatmap/settings', { workspace_id: activeWorkspaceId, enabled }),
    onSuccess: (data) => queryClient.setQueryData(key, data),
  });

  return {
    enabled: query.data?.enabled ?? false,
    loading: query.isLoading,
    error: query.error?.message ?? null,
    setEnabled: mutation.mutateAsync,
    saving: mutation.isPending,
  };
}

export function useHeatmapPages(dateRange: DateRange) {
  const { activeWorkspaceId } = useWorkspaceContext();
  const { refetchSignal } = useRefetch();
  const qs = activeWorkspaceId ? rangeParams(activeWorkspaceId, dateRange) : '';
  const query = useQuery<HeatmapPage[], Error>({
    queryKey: ['heatmap-pages', qs, refetchSignal],
    enabled: !!activeWorkspaceId,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    retry: false,
    queryFn: () => api.get<HeatmapPage[]>(`/tracking/heatmap/pages?${qs}`),
  });
  return { pages: query.data ?? [], loading: query.isLoading, error: query.error?.message ?? null };
}

export function useHeatmap(dateRange: DateRange, url: string | null, device: HeatDevice, adKey: string | null) {
  const { activeWorkspaceId } = useWorkspaceContext();
  const { refetchSignal } = useRefetch();
  const qs = activeWorkspaceId && url ? rangeParams(activeWorkspaceId, dateRange, { url, device, ad_key: adKey }) : '';
  const query = useQuery<HeatmapData, Error>({
    queryKey: ['heatmap', qs, refetchSignal],
    enabled: !!qs,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    retry: false,
    queryFn: () => api.get<HeatmapData>(`/tracking/heatmap?${qs}`),
  });
  return { data: query.data ?? null, loading: query.isLoading && !!qs, error: query.error?.message ?? null };
}

export function useHeatmapAds(dateRange: DateRange, url: string | null) {
  const { activeWorkspaceId } = useWorkspaceContext();
  const { refetchSignal } = useRefetch();
  const qs = activeWorkspaceId ? rangeParams(activeWorkspaceId, dateRange, { url }) : '';
  const query = useQuery<AdEngagement[], Error>({
    queryKey: ['heatmap-ads', qs, refetchSignal],
    enabled: !!activeWorkspaceId,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    retry: false,
    queryFn: () => api.get<AdEngagement[]>(`/tracking/heatmap/ads?${qs}`),
  });
  return { ads: query.data ?? [], loading: query.isLoading, error: query.error?.message ?? null };
}
