import { ServerCallsService } from '../server-calls.service';
import { UsageService } from '../usage.service';

const MB = 1024 * 1024;

function supabaseWith(rpc: jest.Mock) {
  return { getClient: () => ({ rpc }) } as any;
}

describe('ServerCallsService', () => {
  it('classifica pelo caminho', () => {
    expect(ServerCallsService.classify('/api/t/collect')).toBe('tracking');
    expect(ServerCallsService.classify('/api/t/tracker.js?id=1')).toBe('tracking');
    expect(ServerCallsService.classify('/api/webhooks/kiwify/abc')).toBe('webhooks');
    expect(ServerCallsService.classify('/api/tracking/stats')).toBe('painel');
    expect(ServerCallsService.classify('/api/sales')).toBe('painel');
    expect(ServerCallsService.classify('/health')).toBe('painel');
  });

  it('junta as chamadas que chegam durante uma gravacao no lote seguinte', async () => {
    let release!: () => void;
    const rpc = jest
      .fn()
      .mockImplementationOnce(() => new Promise((r) => (release = () => r({ error: null }))))
      .mockResolvedValue({ error: null });
    const svc = new ServerCallsService(supabaseWith(rpc));
    const now = new Date('2026-11-30T12:00:00Z');

    svc.record('/api/t/collect', now); // 1o lote, fica preso
    svc.record('/api/t/collect', now);
    svc.record('/api/t/collect', now);
    svc.record('/api/sales', now);
    release();
    await svc.drain();

    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc.mock.calls[0][1].p_rows).toEqual([{ day: '2026-11-30', kind: 'tracking', calls: 1 }]);
    expect(rpc.mock.calls[1][1].p_rows).toEqual([
      { day: '2026-11-30', kind: 'tracking', calls: 2 },
      { day: '2026-11-30', kind: 'painel', calls: 1 },
    ]);
  });

  it('para de tentar quando a migration nao rodou', async () => {
    const rpc = jest.fn().mockResolvedValue({ error: { code: 'PGRST202', message: 'nope' } });
    const svc = new ServerCallsService(supabaseWith(rpc));
    svc.record('/api/sales');
    await svc.drain();
    svc.record('/api/sales');
    await svc.drain();
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});

describe('UsageService', () => {
  it('projeta banco e chamadas', async () => {
    const rpc = jest.fn().mockResolvedValue({
      error: null,
      data: {
        database_size_bytes: 20 * MB,
        top_tables: [{ name: 'sales', bytes: 152 * 1024, rows: 10 }],
        retention: [
          // 10 dias de historico, retencao 30: ainda cresce 3x -> +2 x 3 MB
          { name: 'tracking_events', retention_days: 30, bytes: 3 * MB, history_days: 10 },
          // ja completa
          { name: 'capi_events', retention_days: 10, bytes: 1 * MB, history_days: 15 },
          // vazia
          { name: 'tracking_sessions', retention_days: 90, bytes: 8192, history_days: null },
        ],
        calls_month: { painel: 60, tracking: 8 },
        calls_counting_since: '2026-11-30',
      },
    });
    const out = await new UsageService(supabaseWith(rpc)).getUsage(new Date('2026-11-30T17:32:00Z'));

    expect(out.error).toBeNull();
    expect(out.database.projected_bytes).toBe(26 * MB);
    expect(out.database.projection_days).toBe(30);
    expect(out.calls.month_total).toBe(68);
    expect(out.calls.by_kind).toEqual({ tracking: 8, webhooks: 0, painel: 60 });
    // menos de 1 dia contando: ritmo = 68/dia; faltam ~0,27 dia
    expect(out.calls.projected_month_total).toBe(Math.round(68 + 68 * ((6 * 60 + 28) / 1440)));
  });

  it('avisa quando a migration nao rodou', async () => {
    const rpc = jest.fn().mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'x' } });
    const out = await new UsageService(supabaseWith(rpc)).getUsage();
    expect(out.error).toMatch(/migration/);
  });
});
