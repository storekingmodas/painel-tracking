-- >>>>>>>>>>>>>>>>>>>> 20261129120000_mapa_de_calor.sql <<<<<<<<<<<<<<<<<<<<

-- Mapa de calor das páginas e engajamento por anúncio.
--
-- O tracker, quando a área liga o mapa de calor, manda junto de cada page_exit
-- um campo "heat" com os cliques, a rolagem e o tempo em cada faixa da página.
-- Nada muda para quem não liga: o script continua o mesmo e nada novo é gravado.

-- 1. A chave por área ----------------------------------------------------------
ALTER TABLE public.workspaces
  ADD COLUMN IF NOT EXISTS heatmap_enabled boolean NOT NULL DEFAULT false;

-- 2. Gravação: o "heat" do evento vai para o metadata -------------------------
CREATE OR REPLACE FUNCTION public.tracking_ingest(
  p_workspace_id uuid,
  p_visitor_id text,
  p_session_id text,
  p_ctx jsonb,
  p_events jsonb
)
RETURNS int
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := now();
  v_first jsonb;
  v_pageviews int;
  v_clicked boolean;
  v_exit boolean;
  v_exit_duration int;
  v_new_session boolean;
  v_count int;
BEGIN
  IF p_events IS NULL OR jsonb_array_length(p_events) = 0 THEN
    RETURN 0;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM workspaces WHERE id = p_workspace_id) THEN
    RETURN 0;
  END IF;

  SELECT
    COUNT(*) FILTER (WHERE e->>'type' = 'pageview'),
    COALESCE(bool_or(e->>'type' = 'checkout_click'), false),
    COALESCE(bool_or(e->>'type' = 'page_exit'), false),
    MAX((e->>'duration_seconds')::int) FILTER (WHERE e->>'type' = 'page_exit')
  INTO v_pageviews, v_clicked, v_exit, v_exit_duration
  FROM jsonb_array_elements(p_events) e;

  SELECT e INTO v_first
  FROM jsonb_array_elements(p_events) WITH ORDINALITY AS t(e, i)
  ORDER BY (e->>'type' = 'pageview') DESC, i
  LIMIT 1;

  INSERT INTO tracking_sessions AS s (
    workspace_id, visitor_id, session_id, started_at, ended_at, duration_seconds,
    utm_source, utm_medium, utm_campaign, utm_content, utm_term,
    fbclid, gclid, ad_id, landing_page, referrer,
    user_agent, screen_resolution, language, device_type, country, region, city,
    fbp, fbc, ip_address,
    pageviews, had_checkout_click, checkout_clicked_at
  ) VALUES (
    p_workspace_id, p_visitor_id, p_session_id, v_now, v_now,
    CASE WHEN v_exit THEN v_exit_duration END,
    v_first->>'utm_source', v_first->>'utm_medium', v_first->>'utm_campaign',
    v_first->>'utm_content', v_first->>'utm_term',
    v_first->>'fbclid', v_first->>'gclid', v_first->>'ad_id',
    COALESCE(v_first->>'url', ''), v_first->>'referrer',
    p_ctx->>'user_agent', p_ctx->>'screen_resolution', p_ctx->>'language',
    p_ctx->>'device_type', p_ctx->>'country', p_ctx->>'region', p_ctx->>'city',
    p_ctx->>'fbp', p_ctx->>'fbc', p_ctx->>'ip_address',
    v_pageviews, v_clicked, CASE WHEN v_clicked THEN v_now END
  )
  ON CONFLICT (workspace_id, session_id) DO UPDATE SET
    ended_at = v_now,
    pageviews = s.pageviews + EXCLUDED.pageviews,
    had_checkout_click = s.had_checkout_click OR EXCLUDED.had_checkout_click,
    checkout_clicked_at = COALESCE(s.checkout_clicked_at, EXCLUDED.checkout_clicked_at),
    duration_seconds = CASE
      WHEN v_exit THEN GREATEST(
        COALESCE(s.duration_seconds, 0),
        COALESCE(EXCLUDED.duration_seconds, 0),
        EXTRACT(EPOCH FROM (v_now - s.started_at))::int
      )
      ELSE s.duration_seconds
    END,
    utm_source   = COALESCE(s.utm_source,   EXCLUDED.utm_source),
    utm_medium   = COALESCE(s.utm_medium,   EXCLUDED.utm_medium),
    utm_campaign = COALESCE(s.utm_campaign, EXCLUDED.utm_campaign),
    utm_content  = COALESCE(s.utm_content,  EXCLUDED.utm_content),
    utm_term     = COALESCE(s.utm_term,     EXCLUDED.utm_term),
    fbclid       = COALESCE(s.fbclid,       EXCLUDED.fbclid),
    gclid        = COALESCE(s.gclid,        EXCLUDED.gclid),
    ad_id        = COALESCE(s.ad_id,        EXCLUDED.ad_id),
    fbp          = COALESCE(s.fbp,          EXCLUDED.fbp),
    fbc          = COALESCE(EXCLUDED.fbc,   s.fbc),
    ip_address   = COALESCE(EXCLUDED.ip_address, s.ip_address),
    user_agent   = COALESCE(EXCLUDED.user_agent, s.user_agent),
    landing_page = CASE WHEN s.landing_page = '' THEN EXCLUDED.landing_page ELSE s.landing_page END
  RETURNING (xmax = 0) INTO v_new_session;

  INSERT INTO tracking_visitors AS v (
    workspace_id, visitor_id, first_seen_at, last_seen_at, total_sessions, total_pageviews,
    first_utm_source, first_utm_medium, first_utm_campaign, first_utm_content, first_referrer,
    country, region, city, device_type
  ) VALUES (
    p_workspace_id, p_visitor_id, v_now, v_now, 1, v_pageviews,
    v_first->>'utm_source', v_first->>'utm_medium', v_first->>'utm_campaign',
    v_first->>'utm_content', v_first->>'referrer',
    p_ctx->>'country', p_ctx->>'region', p_ctx->>'city', p_ctx->>'device_type'
  )
  ON CONFLICT (workspace_id, visitor_id) DO UPDATE SET
    last_seen_at = v_now,
    total_pageviews = v.total_pageviews + EXCLUDED.total_pageviews,
    total_sessions = v.total_sessions + CASE WHEN v_new_session THEN 1 ELSE 0 END,
    country = COALESCE(EXCLUDED.country, v.country),
    region = COALESCE(EXCLUDED.region, v.region),
    city = COALESCE(EXCLUDED.city, v.city),
    device_type = COALESCE(EXCLUDED.device_type, v.device_type);

  INSERT INTO tracking_events (workspace_id, session_id, visitor_id, event_type, event_name, url, metadata, occurred_at)
  SELECT
    p_workspace_id, p_session_id, p_visitor_id,
    e->>'type', e->>'name', e->>'url',
    NULLIF(jsonb_strip_nulls(jsonb_build_object(
      'event_id', e->'event_id',
      'duration_seconds', e->'duration_seconds',
      'page_id', e->'page_id',
      'referrer', e->'referrer',
      'props', e->'props',
      'heat', e->'heat'
    )), '{}'::jsonb),
    v_now
  FROM jsonb_array_elements(p_events) e;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.tracking_ingest(uuid, text, text, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tracking_ingest(uuid, text, text, jsonb, jsonb) TO service_role;

-- 3. Leitura ------------------------------------------------------------------
-- Cada exibição de página manda até 3 page_exit, cada um com o acumulado até
-- ali. Vale o último (maior duração) de cada (sessão, page_id).
--
-- heat = { w: largura da janela, h: altura da página, d: rolagem máxima (%),
--          c: [[x em ‰ da largura, y em px], ...], a: [segundos em cada faixa
--          de 5% da altura, 20 faixas] }
-- Celular: janela com menos de 768px.
--
-- O anúncio da visita sai como na Jornada: ad_id da URL; senão o id numérico
-- dentro do utm_content; senão o próprio utm_content.

CREATE OR REPLACE FUNCTION public.tracking_heat_views(
  p_workspace_id uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_url text DEFAULT NULL
)
RETURNS TABLE (
  session_id text,
  url text,
  heat jsonb,
  duration_seconds int,
  device text,
  depth int,
  doc_height int,
  ad_key text,
  had_checkout_click boolean
)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  WITH exits AS (
    SELECT DISTINCT ON (e.session_id, e.metadata->>'page_id')
      e.session_id, e.url, e.metadata->'heat' AS heat,
      (e.metadata->>'duration_seconds')::int AS duration_seconds
    FROM tracking_events e
    WHERE e.workspace_id = p_workspace_id
      AND e.event_type = 'page_exit'
      AND e.occurred_at >= p_from
      AND e.occurred_at < p_to
      AND e.metadata ? 'heat'
      AND (p_url IS NULL OR e.url = p_url)
    ORDER BY e.session_id, e.metadata->>'page_id',
      (e.metadata->>'duration_seconds')::int DESC NULLS LAST, e.occurred_at DESC
  )
  SELECT
    x.session_id, x.url, x.heat, x.duration_seconds,
    CASE WHEN (x.heat->>'w')::int < 768 THEN 'mobile' ELSE 'desktop' END,
    LEAST(100, GREATEST(0, (x.heat->>'d')::int)),
    GREATEST(1, (x.heat->>'h')::int),
    COALESCE(
      NULLIF(btrim(t.ad_id), ''),
      substring(t.utm_content FROM '(\d{6,})'),
      NULLIF(btrim(t.utm_content), '')
    ),
    COALESCE(t.had_checkout_click, false)
  FROM exits x
  LEFT JOIN tracking_sessions t
    ON t.workspace_id = p_workspace_id AND t.session_id = x.session_id;
$$;

REVOKE ALL ON FUNCTION public.tracking_heat_views(uuid, timestamptz, timestamptz, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tracking_heat_views(uuid, timestamptz, timestamptz, text) TO service_role;

-- Páginas que têm mapa no período, com quantas exibições em cada aparelho.
CREATE OR REPLACE FUNCTION public.tracking_heatmap_pages(
  p_user_id uuid,
  p_workspace_id uuid,
  p_from timestamptz,
  p_to timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  v_rows jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM workspaces WHERE id = p_workspace_id AND user_id = p_user_id) THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(jsonb_agg(p ORDER BY p.views DESC), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT v.url,
      count(*) AS views,
      count(*) FILTER (WHERE v.device = 'mobile') AS mobile,
      count(*) FILTER (WHERE v.device = 'desktop') AS desktop
    FROM tracking_heat_views(p_workspace_id, p_from, p_to) v
    WHERE v.url IS NOT NULL
    GROUP BY v.url
    ORDER BY count(*) DESC
    LIMIT 50
  ) p;

  RETURN v_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.tracking_heatmap_pages(uuid, uuid, timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tracking_heatmap_pages(uuid, uuid, timestamptz, timestamptz) TO service_role;

-- O mapa de uma página num aparelho, opcionalmente só das visitas de um
-- anúncio. Cliques agrupados em quadros de 2% da largura por 0,25% da altura
-- (a altura de cada visita é normalizada, porque a página muda de tamanho
-- conforme a tela); alcance e atenção nas 20 faixas de 5%.
CREATE OR REPLACE FUNCTION public.tracking_heatmap(
  p_user_id uuid,
  p_workspace_id uuid,
  p_url text,
  p_device text,
  p_from timestamptz,
  p_to timestamptz,
  p_ad_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  v_result jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM workspaces WHERE id = p_workspace_id AND user_id = p_user_id) THEN
    RETURN NULL;
  END IF;

  WITH v AS (
    SELECT * FROM tracking_heat_views(p_workspace_id, p_from, p_to, p_url) hv
    WHERE hv.device = p_device
      AND (p_ad_key IS NULL OR hv.ad_key = p_ad_key)
  ),
  bands AS (SELECT generate_series(0, 19) AS i),
  clicks AS (
    SELECT
      LEAST(49, GREATEST(0, (c->>0)::int / 20)) AS xb,
      LEAST(399, GREATEST(0, floor((c->>1)::numeric / v.doc_height * 400)::int)) AS yb,
      count(*) AS n
    FROM v, jsonb_array_elements(CASE WHEN jsonb_typeof(v.heat->'c') = 'array' THEN v.heat->'c' ELSE '[]'::jsonb END) c
    GROUP BY 1, 2
    ORDER BY n DESC
    LIMIT 3000
  )
  SELECT jsonb_build_object(
    'views', (SELECT count(*) FROM v),
    'doc_height', (SELECT round(percentile_cont(0.5) WITHIN GROUP (ORDER BY v.doc_height))::int FROM v),
    'avg_depth', (SELECT round(avg(v.depth))::int FROM v),
    'clicks', COALESCE((SELECT jsonb_agg(jsonb_build_array(xb, yb, n)) FROM clicks), '[]'::jsonb),
    'reach', (
      SELECT jsonb_agg(
        CASE WHEN (SELECT count(*) FROM v) = 0 THEN 0
        ELSE round((SELECT count(*) FROM v WHERE v.depth > b.i * 5)::numeric / (SELECT count(*) FROM v) * 100, 1) END
        ORDER BY b.i)
      FROM bands b
    ),
    'attention', (
      SELECT jsonb_agg(
        COALESCE((SELECT round(avg(COALESCE((v.heat->'a'->>b.i)::numeric, 0)), 1) FROM v), 0)
        ORDER BY b.i)
      FROM bands b
    )
  ) INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.tracking_heatmap(uuid, uuid, text, text, timestamptz, timestamptz, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tracking_heatmap(uuid, uuid, text, text, timestamptz, timestamptz, text) TO service_role;

-- Engajamento na página por anúncio: quanto rolaram, quantos chegaram à
-- metade e ao fim, cliques, tempo e quantos foram ao checkout.
CREATE OR REPLACE FUNCTION public.tracking_ad_engagement(
  p_user_id uuid,
  p_workspace_id uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_url text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  v_rows jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM workspaces WHERE id = p_workspace_id AND user_id = p_user_id) THEN
    RETURN NULL;
  END IF;

  WITH g AS (
    SELECT
      v.ad_key,
      count(*) AS views,
      round(avg(v.depth), 1) AS avg_depth,
      round(avg((v.depth >= 50)::int) * 100, 1) AS reach_half,
      round(avg((v.depth >= 90)::int) * 100, 1) AS reach_end,
      round(avg(CASE WHEN jsonb_typeof(v.heat->'c') = 'array' THEN jsonb_array_length(v.heat->'c') ELSE 0 END), 2) AS clicks_per_view,
      round(avg(v.duration_seconds) FILTER (WHERE v.duration_seconds IS NOT NULL)) AS avg_seconds,
      round(avg(v.had_checkout_click::int) * 100, 1) AS checkout_rate
    FROM tracking_heat_views(p_workspace_id, p_from, p_to, p_url) v
    WHERE v.ad_key IS NOT NULL
    GROUP BY v.ad_key
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'ad_key', g.ad_key,
    'ad_name', n.name,
    'campaign_name', n.campaign_name,
    'views', g.views,
    'avg_depth', g.avg_depth,
    'reach_half', g.reach_half,
    'reach_end', g.reach_end,
    'clicks_per_view', g.clicks_per_view,
    'avg_seconds', g.avg_seconds,
    'checkout_rate', g.checkout_rate
  ) ORDER BY g.views DESC), '[]'::jsonb) INTO v_rows
  FROM g
  LEFT JOIN LATERAL (
    SELECT a.name, c.name AS campaign_name
    FROM ads a
    LEFT JOIN ad_sets aset ON aset.id = a.ad_set_id
    LEFT JOIN campaigns c ON c.id = aset.campaign_id
    WHERE a.user_id = p_user_id AND a.facebook_ad_id = g.ad_key
    ORDER BY a.updated_at DESC
    LIMIT 1
  ) n ON true;

  RETURN v_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.tracking_ad_engagement(uuid, uuid, timestamptz, timestamptz, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tracking_ad_engagement(uuid, uuid, timestamptz, timestamptz, text) TO service_role;

NOTIFY pgrst, 'reload schema';

-- Conferência: deve devolver 1 linha por função nova e a coluna da área.
SELECT p.proname AS criado
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN ('tracking_heat_views','tracking_heatmap_pages','tracking_heatmap','tracking_ad_engagement')
UNION ALL
SELECT 'workspaces.heatmap_enabled' FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'workspaces' AND column_name = 'heatmap_enabled'
ORDER BY 1;
