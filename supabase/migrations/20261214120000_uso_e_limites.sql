-- ============================================================
-- Uso e Limites: banco (Supabase) e chamadas ao servidor (Vercel)
-- ============================================================
-- Sem token e sem variavel de ambiente:
--   * o tamanho do banco sai do proprio Postgres;
--   * as chamadas ao servidor sao contadas pelo backend: cada requisicao a
--     funcao da Vercel (api/index.ts) soma 1 em server_calls_daily.
-- So a service_role le e escreve; o backend libera a tela so para admin.
-- Prazos de retencao conforme o job tracking-retention DESTE painel:
-- tracking_events 90 dias, tracking_sessions 1 ano (sem venda), capi_events 10 dias.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Contagem diaria de chamadas ao servidor
-- ------------------------------------------------------------
-- kind: tracking (script e coleta da pagina, /api/t/*), webhooks (checkouts,
-- /api/webhooks/*) e painel (todo o resto).
CREATE TABLE IF NOT EXISTS public.server_calls_daily (
  day   date   NOT NULL,
  kind  text   NOT NULL CHECK (kind IN ('tracking', 'webhooks', 'painel')),
  calls bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (day, kind)
);

ALTER TABLE public.server_calls_daily ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.server_calls_daily FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.server_calls_daily TO service_role;

-- Soma um lote: [{ "day": "2026-11-30", "kind": "painel", "calls": 3 }, ...].
-- O backend junta as chamadas em memoria e manda um lote por vez, para nao
-- dobrar as escritas no banco em horario de pico.
CREATE OR REPLACE FUNCTION public.record_server_calls(p_rows jsonb)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  INSERT INTO public.server_calls_daily (day, kind, calls)
  SELECT (r->>'day')::date, r->>'kind', SUM((r->>'calls')::bigint)
    FROM jsonb_array_elements(p_rows) r
   WHERE (r->>'calls')::bigint > 0
   GROUP BY 1, 2
  ON CONFLICT (day, kind)
  DO UPDATE SET calls = public.server_calls_daily.calls + EXCLUDED.calls;
$$;

REVOKE ALL ON FUNCTION public.record_server_calls(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_server_calls(jsonb) TO service_role;

-- ------------------------------------------------------------
-- 2. Leitura para a tela
-- ------------------------------------------------------------
-- retention: tabelas que o job tracking-retention apaga depois de N dias.
-- Enquanto o projeto tem menos historico que isso, elas ainda vao crescer;
-- o backend usa history_days para projetar o tamanho com historico completo.
CREATE OR REPLACE FUNCTION public.usage_limits()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    -- Mesma soma do relatorio de banco do Supabase (todas as databases)
    'database_size_bytes', (SELECT COALESCE(SUM(pg_database_size(d.datname)), 0)::bigint
                              FROM pg_catalog.pg_database d
                             WHERE NOT d.datistemplate),
    'top_tables', (SELECT COALESCE(jsonb_agg(t ORDER BY t.bytes DESC), '[]'::jsonb)
                     FROM (
                       SELECT s.relname AS name,
                              pg_total_relation_size(s.relid) AS bytes,
                              s.n_live_tup AS rows
                         FROM pg_catalog.pg_stat_user_tables s
                        WHERE s.schemaname = 'public'
                        ORDER BY pg_total_relation_size(s.relid) DESC
                        LIMIT 6
                     ) t),
    'retention', jsonb_build_array(
      jsonb_build_object(
        'name', 'tracking_events', 'retention_days', 90,
        'bytes', pg_total_relation_size('public.tracking_events'),
        'history_days', (SELECT EXTRACT(EPOCH FROM now() - MIN(occurred_at)) / 86400 FROM public.tracking_events)),
      jsonb_build_object(
        'name', 'tracking_sessions', 'retention_days', 365,
        'bytes', pg_total_relation_size('public.tracking_sessions'),
        'history_days', (SELECT EXTRACT(EPOCH FROM now() - MIN(started_at)) / 86400 FROM public.tracking_sessions)),
      jsonb_build_object(
        'name', 'capi_events', 'retention_days', 10,
        'bytes', pg_total_relation_size('public.capi_events'),
        'history_days', (SELECT EXTRACT(EPOCH FROM now() - MIN(created_at)) / 86400 FROM public.capi_events))
    ),
    'calls_month', (SELECT COALESCE(jsonb_object_agg(kind, total), '{}'::jsonb)
                      FROM (
                        SELECT kind, SUM(calls)::bigint AS total
                          FROM public.server_calls_daily
                         WHERE day >= date_trunc('month', now() AT TIME ZONE 'UTC')::date
                         GROUP BY kind
                      ) c),
    'calls_counting_since', (SELECT MIN(day) FROM public.server_calls_daily),
    'generated_at', now()
  );
$$;

REVOKE ALL ON FUNCTION public.usage_limits() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.usage_limits() TO service_role;

-- Conferencia: deve devolver um JSON com database_size_bytes e top_tables.
SELECT public.usage_limits();
