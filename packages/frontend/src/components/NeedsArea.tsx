import { useLocation } from 'react-router-dom';
import { Layers } from 'lucide-react';
import { useWorkspaceContext } from '@/contexts/WorkspaceContext';
import { selectableAreas } from '@/lib/systemAreas';

/**
 * Telas de configuração (pixel, token, integrações, regras, eventos) são de UM
 * nicho. Em "Todos os nichos" elas não teriam o que mostrar nem onde gravar,
 * então pedem o nicho — com os botões ali mesmo, sem caçar o seletor.
 */
const PER_AREA_PATHS = ['/tracking', '/integrations', '/rules', '/heatmap', '/ab-test/pagina'];

export function needsArea(pathname: string): boolean {
  return PER_AREA_PATHS.some((p) => pathname === p || pathname.startsWith(p + '/'));
}

export function NeedsAreaGate({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  const { isAllAreas, workspaces, setActiveWorkspace } = useWorkspaceContext();

  if (!isAllAreas || !needsArea(pathname)) return <>{children}</>;

  const areas = selectableAreas(workspaces, null);

  return (
    <div className="mx-auto mt-10 max-w-xl rounded-2xl border border-foreground/10 bg-foreground/[0.02] p-8 text-center">
      <Layers className="mx-auto mb-3 h-8 w-8 text-accent-readable" />
      <h2 className="text-lg font-semibold text-foreground">Escolha um nicho</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        Esta tela é de configuração e vale para um nicho de cada vez (pixel, token, integrações e eventos).
        Escolha abaixo qual você quer ver. Para voltar à visão geral, selecione "Todos os nichos" no menu.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        {areas.map((a) => (
          <button
            key={a.id}
            type="button"
            onClick={() => setActiveWorkspace(a.id)}
            className="rounded-full border border-foreground/15 px-4 py-1.5 text-xs text-foreground hover:border-primary hover:text-primary"
          >
            {a.name}
          </button>
        ))}
      </div>
    </div>
  );
}
