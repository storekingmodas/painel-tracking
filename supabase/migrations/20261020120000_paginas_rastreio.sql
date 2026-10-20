-- ============================================================
-- Tabela "Pixels e páginas": cada página do site e o nicho (área) dela
-- ============================================================
-- Substitui o mapa fixo "slug -> área" do código no cabeçalho do site: o
-- código passa a perguntar ao painel (GET /api/t/tracker.js?site=&page=).
-- O pixel e o token continuam no nicho (workspaces); aqui só a página.
--
-- Só acrescenta. Nada existente muda.

CREATE TABLE IF NOT EXISTS public.tracking_pages (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  -- o primeiro pedaço do caminho, em minúsculas: meusite.com/<slug>/
  slug         text NOT NULL CHECK (slug ~ '^[a-z0-9][a-z0-9-]{0,120}$'),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, slug)
);
CREATE INDEX IF NOT EXISTS idx_tracking_pages_workspace ON public.tracking_pages (workspace_id);

-- Só o servidor lê e escreve; a tela e o site passam pela API.
ALTER TABLE public.tracking_pages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tracking_pages FROM anon, authenticated;

-- Conferência: tabela criada e protegida, sem permissão pública.
SELECT
  (SELECT count(*) FROM pg_tables WHERE schemaname = 'public' AND tablename = 'tracking_pages' AND rowsecurity) AS tabela_paginas,
  (SELECT count(*) FROM information_schema.role_table_grants
     WHERE table_schema = 'public' AND table_name = 'tracking_pages' AND grantee IN ('anon', 'authenticated')) AS permissoes_publicas;
