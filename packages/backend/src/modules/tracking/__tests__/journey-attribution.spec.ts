import { buildCustomerJourneys, JourneyOrderRow, JourneyTouchRow, mergeCreativeSpend } from '../journey-attribution';

function touch(over: Partial<JourneyTouchRow> & { started_at: string }): JourneyTouchRow {
  return {
    session_id: over.session_id ?? `s-${over.started_at}`,
    landing_page: 'https://loja.com/',
    referrer: null,
    utm_source: 'facebook',
    utm_campaign: null,
    utm_content: null,
    device_type: 'mobile',
    had_checkout_click: false,
    has_fbclid: false,
    has_gclid: false,
    is_purchase_session: false,
    creative_key: null,
    ad_name: null,
    campaign_name: null,
    ...over,
  };
}

function order(key: string, amount: number | string, touches: JourneyTouchRow[], soldAt = '2026-11-20T15:00:00Z'): JourneyOrderRow {
  return {
    order_key: key,
    sold_at: soldAt,
    amount,
    items: 1,
    customer_name: 'Fulano',
    product_name: 'Curso',
    visitor_id: `v-${key}`,
    purchase_session_id: touches.find((t) => t.is_purchase_session)?.session_id ?? null,
    match_method: 'sck',
    touches,
  };
}

describe('buildCustomerJourneys', () => {
  it('dá o last click ao criativo da visita do indexador e assistência aos outros', () => {
    const r = buildCustomerJourneys({
      total_orders: 3,
      orders: [
        order('p1', 100, [
          touch({ started_at: '2026-11-18T10:00:00Z', creative_key: 'A', ad_name: 'Vídeo A' }),
          touch({ started_at: '2026-11-19T10:00:00Z', creative_key: 'B', ad_name: 'Vídeo B' }),
          touch({ started_at: '2026-11-20T14:50:00Z', creative_key: 'C', is_purchase_session: true }),
        ]),
      ],
    });

    const by = Object.fromEntries(r.creatives.map((c) => [c.key, c]));
    expect(by.C).toMatchObject({ lastClickSales: 1, lastClickRevenue: 100, assistedSales: 0 });
    expect(by.A).toMatchObject({ lastClickSales: 0, assistedSales: 1, assistedRevenue: 100, name: 'Vídeo A' });
    expect(by.B).toMatchObject({ assistedSales: 1, assistedRevenue: 100 });
    // Linear: 100 dividido em três, soma o faturamento.
    const linear = r.creatives.reduce((s, c) => s + c.linearRevenue, 0);
    expect(linear).toBeCloseTo(100, 1);
    expect(r.journeys[0].touches.map((t) => t.role)).toEqual(['assist', 'assist', 'last_click']);
    expect(r.summary).toMatchObject({ totalOrders: 3, trackedOrders: 1, multiCreativeOrders: 1, ordersWithCreative: 1 });
  });

  it('visita da compra sem criativo: vale o último criativo antes dela', () => {
    const r = buildCustomerJourneys({
      total_orders: 1,
      orders: [
        order('p1', 50, [
          touch({ started_at: '2026-11-18T10:00:00Z', creative_key: 'A' }),
          touch({ started_at: '2026-11-19T10:00:00Z', creative_key: 'B' }),
          touch({ started_at: '2026-11-20T14:00:00Z', utm_source: null, is_purchase_session: true }),
        ]),
      ],
    });
    const j = r.journeys[0];
    expect(j.lastClickCreative).toBe('B');
    expect(j.touches.map((t) => t.role)).toEqual(['assist', 'last_click', 'none']);
    expect(j.touches[2].source).toBe('Acesso direto');
    expect(j.touches[2].isPurchaseSession).toBe(true);
  });

  it('o mesmo criativo visto duas vezes não vira assistência de si mesmo', () => {
    const r = buildCustomerJourneys({
      total_orders: 1,
      orders: [
        order('p1', 80, [
          touch({ started_at: '2026-11-18T10:00:00Z', creative_key: 'A' }),
          touch({ started_at: '2026-11-20T14:00:00Z', creative_key: 'A', is_purchase_session: true }),
        ]),
      ],
    });
    expect(r.creatives).toHaveLength(1);
    expect(r.creatives[0]).toMatchObject({ lastClickSales: 1, assistedSales: 0, linearSales: 1, touches: 2 });
    expect(r.journeys[0].touches.map((t) => t.role)).toEqual(['repeat', 'last_click']);
    expect(r.summary.multiCreativeOrders).toBe(0);
  });

  it('jornada sem nenhum criativo fica fora da tabela de criativos', () => {
    const r = buildCustomerJourneys({
      total_orders: 1,
      orders: [order('p1', 30, [touch({ started_at: '2026-11-20T14:00:00Z', is_purchase_session: true })])],
    });
    expect(r.creatives).toEqual([]);
    expect(r.journeys[0].lastClickCreative).toBeNull();
    expect(r.summary.ordersWithCreative).toBe(0);
  });

  it('soma vários pedidos por criativo e mede o tempo até a compra', () => {
    const r = buildCustomerJourneys({
      total_orders: 2,
      orders: [
        order('p1', '97.00', [
          touch({ started_at: '2026-11-19T15:00:00Z', creative_key: '120245519580910309' }),
          touch({ started_at: '2026-11-20T14:00:00Z', creative_key: 'B', is_purchase_session: true }),
        ]),
        order('p2', 200, [
          touch({ started_at: '2026-11-20T13:00:00Z', creative_key: '120245519580910309', is_purchase_session: true }),
        ]),
      ],
    });
    const a = r.creatives.find((c) => c.key === '120245519580910309')!;
    expect(a).toMatchObject({
      name: 'Anúncio 120245519580910309',
      lastClickSales: 1,
      lastClickRevenue: 200,
      assistedSales: 1,
      assistedRevenue: 97,
      linearSales: 1.5,
      linearRevenue: 248.5,
    });
    expect(r.journeys[0].hoursToPurchase).toBe(24);
    expect(r.summary.trackedRevenue).toBe(297);
    expect(r.summary.averageTouches).toBe(1.5);
  });

  it('junta gasto, impressões e compras da Meta e calcula os dois ROAS', () => {
    const { creatives } = buildCustomerJourneys({
      total_orders: 2,
      orders: [
        order('p1', 100, [
          touch({ started_at: '2026-11-18T10:00:00Z', creative_key: 'A' }),
          touch({ started_at: '2026-11-20T14:00:00Z', creative_key: 'B', is_purchase_session: true }),
        ]),
        order('p2', 300, [touch({ started_at: '2026-11-20T13:00:00Z', creative_key: 'A', is_purchase_session: true })]),
      ],
    });
    const merged = mergeCreativeSpend(creatives, [
      { facebook_ad_id: 'A', impressions: '10000', spend: '200.00', meta_purchases: '3', ad_name: 'Vídeo A', campaign_name: 'Camp' },
      { facebook_ad_id: 'Z', impressions: 5000, spend: 80, meta_purchases: 0, ad_name: 'Sem venda', campaign_name: null },
      { facebook_ad_id: 'Y', impressions: 0, spend: 0, meta_purchases: 0, ad_name: 'Parado', campaign_name: null },
    ]);
    const by = Object.fromEntries(merged.map((c) => [c.key, c]));

    // A: last click 300, ajudou 100 → ROAS 1,5 e 2.
    expect(by.A).toMatchObject({ impressions: 10000, spend: 200, metaPurchases: 3, roasLastClick: 1.5, roasTotal: 2 });
    // B vendeu sem gasto sincronizado: ROAS indefinido, não zero.
    expect(by.B).toMatchObject({ spend: 0, roasLastClick: null, roasTotal: null, lastClickRevenue: 100 });
    // Z gastou e não vendeu: aparece com ROAS zero.
    expect(by.Z).toMatchObject({ name: 'Sem venda', spend: 80, lastClickSales: 0, roasLastClick: 0, roasTotal: 0 });
    // Y sem gasto nem venda: fica de fora.
    expect(by.Y).toBeUndefined();
    expect(merged.map((c) => c.key)).toEqual(['A', 'B', 'Z']);
  });
});
