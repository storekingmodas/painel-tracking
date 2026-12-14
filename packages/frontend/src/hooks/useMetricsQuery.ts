import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { useImpersonation } from '@/contexts/ImpersonationContext';
import { useRefetch } from '@/contexts/RefetchContext';
import { useWorkspaceContext } from '@/contexts/WorkspaceContext';
import { api } from '@/lib/api';

/**
 * Quanto tempo uma resposta de /metrics/* é reaproveitada no navegador.
 * Trocar de aba ou de página e voltar não chama o servidor de novo; o botão
 * Atualizar (refetchSignal) sim, porque o sinal faz parte da chave.
 */
export const METRICS_STALE_MS = 5 * 60_000;

/** Contexto comum das consultas de métricas: quem, qual área, se está impersonando. */
export function useMetricsContext() {
  const { user } = useAuth();
  const { getEffectiveUserId, isImpersonating, target } = useImpersonation();
  const effectiveId = getEffectiveUserId(user?.id);
  const { activeWorkspaceId } = useWorkspaceContext();
  return {
    effectiveId,
    activeWorkspaceId,
    targetUserId: isImpersonating && target ? target.userId : null,
  };
}

/**
 * GET em `path` com os `params` dados, guardado pelo React Query. `params`
 * nulo = ainda não dá para buscar (sem usuário, área ou período).
 *
 * A chave é o caminho + a query string: dois hooks que pedem exatamente a
 * mesma coisa (ex.: top anúncios e a aba de anúncios sem filtro) dividem uma
 * única requisição.
 */
export function useMetricsQuery<T>(path: string, params: URLSearchParams | null) {
  const { refetchSignal } = useRefetch();
  const queryClient = useQueryClient();
  const qs = params ? params.toString() : null;
  const queryKey = ['metrics', path, qs, refetchSignal] as const;

  const query = useQuery<T, Error>({
    queryKey,
    enabled: qs !== null,
    staleTime: METRICS_STALE_MS,
    queryFn: () => api.get<T>(`${path}?${qs}`),
  });

  /** Altera o que está em cache (ex.: status ou orçamento editado na tabela). */
  const patch = (updater: (prev: T) => T) => {
    queryClient.setQueryData<T>(queryKey, (prev) => (prev === undefined ? prev : updater(prev)));
  };

  return { ...query, patch };
}
