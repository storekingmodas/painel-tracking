import { normalizeSlug, TrackingPagesService } from '../tracking-pages.service';

const SITE = '0f8fad5b-d9cb-469f-a165-70867728950e';
const AREA = '7e72d6b6-a44d-4d81-bbaa-6e3746bbf21e';

function serviceWith(result: { data?: any; error?: any } | (() => never)) {
  const calls = { n: 0 };
  const chain: any = {
    select: () => chain,
    eq: () => chain,
    maybeSingle: async () => {
      calls.n++;
      if (typeof result === 'function') return result();
      return result;
    },
  };
  const supabase: any = { getClient: () => ({ from: () => chain }) };
  return { svc: new TrackingPagesService(supabase), calls };
}

describe('normalizeSlug', () => {
  it('pega o primeiro pedaço do caminho, em minúsculas', () => {
    expect(normalizeSlug('reels-psiquiatra')).toBe('reels-psiquiatra');
    expect(normalizeSlug('/Reels-Psiquiatra/')).toBe('reels-psiquiatra');
    expect(normalizeSlug('reels-psiquiatra?utm_source=fb')).toBe('reels-psiquiatra');
    expect(normalizeSlug('reels-psiquiatra#topo')).toBe('reels-psiquiatra');
    expect(normalizeSlug('reels-psiquiatra/obrigado')).toBe('reels-psiquiatra');
  });
  it('recusa o que não é slug', () => {
    expect(normalizeSlug('')).toBeNull();
    expect(normalizeSlug('/')).toBeNull();
    expect(normalizeSlug('<script>')).toBeNull();
    expect(normalizeSlug(undefined)).toBeNull();
  });
});

describe('TrackingPagesService.resolve', () => {
  it('página cadastrada devolve o nicho, e a segunda consulta vem do cache', async () => {
    const { svc, calls } = serviceWith({ data: { workspace_id: AREA }, error: null });
    expect(await svc.resolve(SITE, 'Reels-Psiquiatra/')).toBe(AREA);
    expect(await svc.resolve(SITE, 'reels-psiquiatra')).toBe(AREA);
    expect(calls.n).toBe(1);
  });
  it('página não cadastrada devolve null (nada carrega)', async () => {
    const { svc } = serviceWith({ data: null, error: null });
    expect(await svc.resolve(SITE, 'pagina-nova')).toBeNull();
  });
  it('consulta que falha devolve undefined (o site usa a reserva)', async () => {
    const { svc } = serviceWith({ data: null, error: { message: 'relation "tracking_pages" does not exist' } });
    expect(await svc.resolve(SITE, 'reels-psiquiatra')).toBeUndefined();
  });
  it('chave do site inválida devolve null sem consultar', async () => {
    const { svc, calls } = serviceWith({ data: { workspace_id: AREA }, error: null });
    expect(await svc.resolve('nao-e-uuid', 'reels-psiquiatra')).toBeNull();
    expect(calls.n).toBe(0);
  });
});
