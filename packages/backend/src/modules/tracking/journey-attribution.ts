/**
 * Jornada do cliente: quem comprou, por quais criativos passou antes, e quanto
 * cada criativo vendeu sozinho (last click) e ajudou a vender (assistência).
 *
 * O vínculo é o indexador: a venda volta com stl_<sessão>, a sessão aponta o
 * visitante, e o visitante junta todas as visitas anteriores à compra. A
 * função SQL tracking_customer_journeys entrega isso pronto; aqui só se
 * distribui o crédito.
 *
 * Regras de crédito, por pedido:
 *  - Last click: o criativo da visita apontada pelo indexador (a que levou ao
 *    checkout). Se essa visita não tem criativo (voltou direto, orgânico), vale
 *    o último criativo visto antes dela. Sem nenhum criativo: pedido sem
 *    criativo, fora da tabela de criativos.
 *  - Assistência: cada outro criativo distinto que apareceu na jornada. Ele
 *    "contribuiu para a venda de outro". Repetir o criativo do last click mais
 *    cedo não conta como assistência.
 *  - Contribuição (linear): o valor do pedido dividido em partes iguais entre os
 *    criativos distintos da jornada. Soma exatamente o faturamento rastreado.
 */

export interface JourneyTouchRow {
  session_id: string;
  started_at: string;
  landing_page: string | null;
  referrer: string | null;
  utm_source: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  device_type: string | null;
  had_checkout_click: boolean;
  has_fbclid: boolean;
  has_gclid: boolean;
  is_purchase_session: boolean;
  creative_key: string | null;
  ad_name: string | null;
  campaign_name: string | null;
}

export interface JourneyOrderRow {
  order_key: string;
  sold_at: string;
  amount: number | string;
  items: number;
  customer_name: string | null;
  product_name: string | null;
  visitor_id: string;
  purchase_session_id: string | null;
  match_method: string | null;
  touches: JourneyTouchRow[];
}

export interface JourneysRpc {
  total_orders: number;
  orders: JourneyOrderRow[];
}

export type TouchRole = 'last_click' | 'assist' | 'repeat' | 'none';

export interface JourneyTouch {
  sessionId: string;
  startedAt: string;
  creativeKey: string | null;
  creativeName: string | null;
  campaignName: string | null;
  source: string;
  landingPage: string | null;
  deviceType: string | null;
  hadCheckoutClick: boolean;
  isPurchaseSession: boolean;
  /**
   * last_click: o criativo que levou a venda. assist: criativo que ajudou.
   * repeat: o criativo do last click visto antes (não é assistência).
   * none: visita sem criativo.
   */
  role: TouchRole;
}

export interface CustomerJourney {
  orderKey: string;
  soldAt: string;
  amount: number;
  items: number;
  customerName: string | null;
  productName: string | null;
  matchMethod: string | null;
  lastClickCreative: string | null;
  creatives: string[];
  /** Do primeiro acesso da jornada até a compra. */
  hoursToPurchase: number | null;
  touches: JourneyTouch[];
}

export interface CreativeContribution {
  key: string;
  name: string;
  campaignName: string | null;
  lastClickSales: number;
  lastClickRevenue: number;
  assistedSales: number;
  assistedRevenue: number;
  linearSales: number;
  linearRevenue: number;
  /** Visitas que este criativo trouxe, dentro das jornadas de compradores. */
  touches: number;
  /** Da Meta, no período (daily_ad_spend). Zero quando o anúncio não está sincronizado. */
  impressions: number;
  spend: number;
  /** Compras que o pixel da Meta marcou para o anúncio. */
  metaPurchases: number;
  /** Receita do last click ÷ gasto. null sem gasto. */
  roasLastClick: number | null;
  /** (Receita do last click + receita em que ajudou) ÷ gasto. null sem gasto. */
  roasTotal: number | null;
}

/** Linha de tracking_creative_spend. */
export interface CreativeSpendRow {
  facebook_ad_id: string;
  impressions: number | string;
  spend: number | string;
  meta_purchases: number | string;
  ad_name: string | null;
  campaign_name: string | null;
}

export interface JourneysSummary {
  totalOrders: number;
  trackedOrders: number;
  trackedRevenue: number;
  ordersWithCreative: number;
  multiCreativeOrders: number;
  averageTouches: number;
  averageHoursToPurchase: number | null;
}

export interface CustomerJourneysResult {
  summary: JourneysSummary;
  creatives: CreativeContribution[];
  journeys: CustomerJourney[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** De onde veio a visita, em poucas palavras. */
export function touchSource(t: Pick<JourneyTouchRow, 'utm_source' | 'referrer' | 'has_fbclid' | 'has_gclid'>): string {
  const src = t.utm_source?.toLowerCase() ?? '';
  if (/^(fb|facebook|ig|instagram|meta)/.test(src)) return 'Facebook Ads';
  if (/^(google|gads|adwords)/.test(src)) return 'Google Ads';
  if (t.utm_source) return t.utm_source;
  if (t.has_fbclid) return 'Facebook Ads';
  if (t.has_gclid) return 'Google Ads';
  if (t.referrer) {
    const host = /^https?:\/\/(?:www\.)?([^/:?#]+)/i.exec(t.referrer)?.[1];
    if (host) return host;
  }
  return 'Acesso direto';
}

/** Nome do criativo: o do anúncio sincronizado, ou o que veio na URL. */
function creativeLabel(key: string, adName: string | null): string {
  if (adName) return adName;
  return /^\d{6,}$/.test(key) ? `Anúncio ${key}` : key;
}

const roas = (revenue: number, spend: number) => (spend > 0 ? Math.round((revenue / spend) * 100) / 100 : null);

/**
 * Junta o que a Meta reporta (impressões, gasto, compras do pixel) aos
 * criativos da jornada, pelo id do anúncio. Anúncio que gastou e não aparece
 * em nenhuma jornada entra com vendas zero: é o criativo de ROAS zero, e
 * escondê-lo deixaria a tabela otimista.
 */
export function mergeCreativeSpend(
  creatives: CreativeContribution[],
  spendRows: CreativeSpendRow[],
): CreativeContribution[] {
  const byKey = new Map(creatives.map((c) => [c.key, { ...c }]));

  for (const row of spendRows) {
    const spend = Number(row.spend) || 0;
    const impressions = Number(row.impressions) || 0;
    const metaPurchases = Number(row.meta_purchases) || 0;
    let c = byKey.get(row.facebook_ad_id);
    if (!c) {
      if (spend <= 0 && impressions <= 0 && metaPurchases <= 0) continue;
      c = {
        key: row.facebook_ad_id,
        name: creativeLabel(row.facebook_ad_id, row.ad_name),
        campaignName: row.campaign_name,
        lastClickSales: 0,
        lastClickRevenue: 0,
        assistedSales: 0,
        assistedRevenue: 0,
        linearSales: 0,
        linearRevenue: 0,
        touches: 0,
        impressions: 0,
        spend: 0,
        metaPurchases: 0,
        roasLastClick: null,
        roasTotal: null,
      };
      byKey.set(c.key, c);
    }
    c.impressions += impressions;
    c.spend = round2(c.spend + spend);
    c.metaPurchases += metaPurchases;
    if (!c.campaignName && row.campaign_name) c.campaignName = row.campaign_name;
  }

  return [...byKey.values()]
    .map((c) => ({
      ...c,
      roasLastClick: roas(c.lastClickRevenue, c.spend),
      roasTotal: roas(c.lastClickRevenue + c.assistedRevenue, c.spend),
    }))
    .sort(
      (a, b) =>
        b.lastClickRevenue + b.assistedRevenue - (a.lastClickRevenue + a.assistedRevenue) ||
        b.spend - a.spend ||
        a.name.localeCompare(b.name),
    );
}

export function buildCustomerJourneys(rpc: JourneysRpc): CustomerJourneysResult {
  const creatives = new Map<string, CreativeContribution>();
  const journeys: CustomerJourney[] = [];

  const creativeOf = (key: string, t: JourneyTouchRow): CreativeContribution => {
    let c = creatives.get(key);
    if (!c) {
      c = {
        key,
        name: creativeLabel(key, t.ad_name),
        campaignName: t.campaign_name,
        lastClickSales: 0,
        lastClickRevenue: 0,
        assistedSales: 0,
        assistedRevenue: 0,
        linearSales: 0,
        linearRevenue: 0,
        touches: 0,
        impressions: 0,
        spend: 0,
        metaPurchases: 0,
        roasLastClick: null,
        roasTotal: null,
      };
      creatives.set(key, c);
    } else if (!c.campaignName && t.campaign_name) {
      c.campaignName = t.campaign_name;
    }
    return c;
  };

  let totalTouches = 0;
  let hoursSum = 0;
  let hoursCount = 0;
  let ordersWithCreative = 0;
  let multiCreativeOrders = 0;
  let trackedRevenue = 0;

  for (const order of rpc.orders) {
    const amount = Number(order.amount) || 0;
    trackedRevenue += amount;
    const touches = [...(order.touches ?? [])].sort(
      (a, b) => new Date(a.started_at).getTime() - new Date(b.started_at).getTime(),
    );
    totalTouches += touches.length;

    // A visita do indexador; sem ela (saiu pela retenção), a última da jornada.
    let purchaseIdx = touches.findIndex((t) => t.is_purchase_session);
    if (purchaseIdx < 0) purchaseIdx = touches.length - 1;

    let lastClick: string | null = null;
    for (let i = purchaseIdx; i >= 0; i--) {
      if (touches[i].creative_key) {
        lastClick = touches[i].creative_key;
        break;
      }
    }

    const distinct: string[] = [];
    for (const t of touches) {
      if (!t.creative_key) continue;
      creativeOf(t.creative_key, t).touches += 1;
      if (!distinct.includes(t.creative_key)) distinct.push(t.creative_key);
    }

    if (lastClick) {
      ordersWithCreative += 1;
      const c = creatives.get(lastClick)!;
      c.lastClickSales += 1;
      c.lastClickRevenue += amount;
    }
    if (distinct.length > 1) multiCreativeOrders += 1;
    for (const key of distinct) {
      const c = creatives.get(key)!;
      if (key !== lastClick) {
        c.assistedSales += 1;
        c.assistedRevenue += amount;
      }
      c.linearSales += 1 / distinct.length;
      c.linearRevenue += amount / distinct.length;
    }

    // O papel de cada visita, para a linha do tempo.
    const lastClickIdx = lastClick
      ? (() => {
          for (let i = purchaseIdx; i >= 0; i--) if (touches[i].creative_key === lastClick) return i;
          return -1;
        })()
      : -1;

    const first = touches[0];
    const hours = first
      ? (new Date(order.sold_at).getTime() - new Date(first.started_at).getTime()) / 3_600_000
      : null;
    if (hours != null && hours >= 0) {
      hoursSum += hours;
      hoursCount += 1;
    }

    journeys.push({
      orderKey: order.order_key,
      soldAt: order.sold_at,
      amount: round2(amount),
      items: order.items,
      customerName: order.customer_name,
      productName: order.product_name,
      matchMethod: order.match_method,
      lastClickCreative: lastClick,
      creatives: distinct,
      hoursToPurchase: hours != null && hours >= 0 ? Math.round(hours * 10) / 10 : null,
      touches: touches.map((t, i) => ({
        sessionId: t.session_id,
        startedAt: t.started_at,
        creativeKey: t.creative_key,
        creativeName: t.creative_key ? creatives.get(t.creative_key)!.name : null,
        campaignName: t.campaign_name ?? (t.creative_key ? creatives.get(t.creative_key)!.campaignName : null),
        source: touchSource(t),
        landingPage: t.landing_page,
        deviceType: t.device_type,
        hadCheckoutClick: t.had_checkout_click,
        isPurchaseSession: i === purchaseIdx && t.is_purchase_session,
        role: !t.creative_key
          ? 'none'
          : i === lastClickIdx
            ? 'last_click'
            : t.creative_key === lastClick
              ? 'repeat'
              : 'assist',
      })),
    });
  }

  const list = [...creatives.values()]
    .map((c) => ({
      ...c,
      lastClickRevenue: round2(c.lastClickRevenue),
      assistedRevenue: round2(c.assistedRevenue),
      linearSales: Math.round(c.linearSales * 100) / 100,
      linearRevenue: round2(c.linearRevenue),
    }))
    .sort((a, b) => b.linearRevenue - a.linearRevenue || b.lastClickSales - a.lastClickSales || a.name.localeCompare(b.name));

  const tracked = rpc.orders.length;
  return {
    summary: {
      totalOrders: rpc.total_orders,
      trackedOrders: tracked,
      trackedRevenue: round2(trackedRevenue),
      ordersWithCreative,
      multiCreativeOrders,
      averageTouches: tracked > 0 ? Math.round((totalTouches / tracked) * 10) / 10 : 0,
      averageHoursToPurchase: hoursCount > 0 ? Math.round((hoursSum / hoursCount) * 10) / 10 : null,
    },
    creatives: list,
    journeys,
  };
}
