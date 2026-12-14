import { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { Workspace } from '@/hooks/useWorkspaces';

/**
 * "Todos os nichos": a visão padrão. As telas de leitura (Dashboard, Vendas,
 * Campanhas, Financeiro) somam todas as áreas; as de configuração pedem um
 * nicho. O valor viaja como activeWorkspaceId e o cliente HTTP o tira da URL
 * nas leituras (sem workspace_id o backend já soma tudo) e barra as escritas.
 */
export const ALL_AREAS = 'all';

const STORAGE_KEY = 'sentinel_active_workspace';
// Chave nova: quem já tinha um nicho salvo passa a abrir em "Todos" uma vez.
const ALL_DEFAULT_KEY = 'sentinel_all_areas_default_v1';

interface WorkspaceContextType {
  activeWorkspaceId: string | null;
  activeWorkspace: Workspace | null;
  isAllAreas: boolean;
  workspaces: Workspace[];
  setActiveWorkspace: (id: string) => void;
  setWorkspaces: (workspaces: Workspace[]) => void;
}

const WorkspaceContext = createContext<WorkspaceContextType>({
  activeWorkspaceId: null,
  activeWorkspace: null,
  isAllAreas: false,
  workspaces: [],
  setActiveWorkspace: () => {},
  setWorkspaces: () => {},
});

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  const [workspaces, setWorkspacesState] = useState<Workspace[]>([]);

  useEffect(() => {
    if (workspaces.length > 0 && !activeWorkspaceId) {
      if (!localStorage.getItem(ALL_DEFAULT_KEY)) {
        localStorage.setItem(ALL_DEFAULT_KEY, '1');
        localStorage.setItem(STORAGE_KEY, ALL_AREAS);
      }
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === ALL_AREAS || (saved && workspaces.find(w => w.id === saved))) {
        setActiveWorkspaceId(saved);
      } else {
        setActiveWorkspaceId(ALL_AREAS);
      }
    }
    if (
      activeWorkspaceId &&
      activeWorkspaceId !== ALL_AREAS &&
      workspaces.length > 0 &&
      !workspaces.find(w => w.id === activeWorkspaceId)
    ) {
      setActiveWorkspaceId(ALL_AREAS);
    }
    if (workspaces.length === 0) {
      setActiveWorkspaceId(null);
    }
  }, [workspaces]);

  const setActiveWorkspace = useCallback((id: string) => {
    setActiveWorkspaceId(id);
    localStorage.setItem(STORAGE_KEY, id);
  }, []);

  const setWorkspaces = useCallback((ws: Workspace[]) => {
    setWorkspacesState(ws);
  }, []);

  const isAllAreas = activeWorkspaceId === ALL_AREAS;
  const activeWorkspace = isAllAreas ? null : workspaces.find(w => w.id === activeWorkspaceId) || null;

  return (
    <WorkspaceContext.Provider
      value={{
        activeWorkspaceId,
        activeWorkspace,
        isAllAreas,
        workspaces,
        setActiveWorkspace,
        setWorkspaces,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspaceContext() {
  return useContext(WorkspaceContext);
}
