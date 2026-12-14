import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { useImpersonation } from '@/contexts/ImpersonationContext';
import { useRefetch } from '@/contexts/RefetchContext';
import { useWorkspaceContext } from '@/contexts/WorkspaceContext';
import { api } from '@/lib/api';

export interface CampaignOption {
  id: string;
  name: string;
}

/**
 * Campanhas para o filtro de Vendas, lidas do banco (id interno, o mesmo de
 * sales.campaign_id). Não passa pelo Facebook. (Vindo do TRACK 3.0.)
 */
export function useSalesCampaigns() {
  const { user } = useAuth();
  const { getEffectiveUserId } = useImpersonation();
  const effectiveId = getEffectiveUserId(user?.id);
  const { refetchSignal } = useRefetch();
  const { activeWorkspaceId } = useWorkspaceContext();

  const query = useQuery<CampaignOption[], Error>({
    queryKey: ['sales-campaigns', effectiveId, activeWorkspaceId, refetchSignal],
    enabled: !!effectiveId && !!activeWorkspaceId,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const params = new URLSearchParams();
      params.set('workspace_id', activeWorkspaceId!);
      return api.get<CampaignOption[]>(`/sales/campaigns?${params}`);
    },
  });

  return { campaigns: query.data ?? [] };
}
