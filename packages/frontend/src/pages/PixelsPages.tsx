import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDistanceToNow } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Copy, Plus, Trash2 } from 'lucide-react';
import { DashboardLayout } from '@/components/DashboardLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { api } from '@/lib/api';
import { absoluteApiUrl } from '@/lib/apiUrl';
import { toast } from '@/hooks/use-toast';
import { useWorkspaces } from '@/hooks/useWorkspaces';

interface PageRow { id: string; slug: string; workspace_id: string }
interface Niche {
  id: string;
  name: string;
  meta_pixel_id: string | null;
  has_token: boolean;
  test_code: string | null;
  last_event: { status: string; at: string; event: string; error: string | null } | null;
}
interface PagesResponse { site: string; pages: PageRow[]; niches: Niche[] }

const NEW_NICHE = '__novo__';

/**
 * Pixels e páginas: a configuração de rastreio inteira numa tabela, como o
 * container do GTM — cada linha é uma página do site, com o nicho, o pixel e
 * o token. O pixel e o token pertencem ao NICHO: editar numa linha vale para
 * todas as páginas daquele nicho (a tela avisa quais).
 */
export default function PixelsPages() {
  const qc = useQueryClient();
  const { createWorkspace } = useWorkspaces();
  const { data, isLoading, error } = useQuery({
    queryKey: ['tracking-pages'],
    queryFn: () => api.get<PagesResponse>('/tracking-pages'),
  });
  const [edits, setEdits] = useState<Record<string, { pixel?: string; token?: string }>>({});
  const [savingNiche, setSavingNiche] = useState<string | null>(null);
  const [draft, setDraft] = useState({ slug: '', niche: '', newName: '', pixel: '', token: '' });
  const [adding, setAdding] = useState(false);

  const niches = data?.niches ?? [];
  const nicheById = useMemo(() => Object.fromEntries(niches.map((n) => [n.id, n])), [niches]);
  const pagesOf = (nicheId: string) => (data?.pages ?? []).filter((p) => p.workspace_id === nicheId).map((p) => p.slug);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['tracking-pages'] });
    qc.invalidateQueries({ queryKey: ['workspaces'] });
  };

  const saveNiche = async (nicheId: string) => {
    const e = edits[nicheId] ?? {};
    const payload: Record<string, string> = { workspace_id: nicheId };
    if (e.pixel !== undefined) payload.meta_pixel_id = e.pixel.trim();
    if (e.token) payload.meta_capi_token = e.token.trim();
    if (Object.keys(payload).length === 1) return;
    setSavingNiche(nicheId);
    try {
      await api.patch('/capi/settings', payload);
      toast({ title: `Pixel e token de ${nicheById[nicheId]?.name ?? 'nicho'} salvos` });
      setEdits((s) => ({ ...s, [nicheId]: {} }));
      refresh();
    } catch (err: any) {
      toast({ title: 'Não foi possível salvar', description: err?.message, variant: 'destructive' });
    } finally {
      setSavingNiche(null);
    }
  };

  const changePageNiche = async (page: PageRow, workspaceId: string) => {
    try {
      await api.patch(`/tracking-pages/${page.id}`, { workspace_id: workspaceId });
      toast({ title: `Página ${page.slug} agora é de ${nicheById[workspaceId]?.name}` });
      refresh();
    } catch (err: any) {
      toast({ title: 'Não foi possível mudar', description: err?.message, variant: 'destructive' });
    }
  };

  const removePage = async (page: PageRow) => {
    try {
      await api.delete(`/tracking-pages/${page.id}`);
      toast({ title: `Página ${page.slug} removida do rastreio` });
      refresh();
    } catch (err: any) {
      toast({ title: 'Não foi possível remover', description: err?.message, variant: 'destructive' });
    }
  };

  const addPage = async () => {
    setAdding(true);
    try {
      let nicheId = draft.niche;
      if (nicheId === NEW_NICHE) {
        if (!draft.newName.trim()) throw new Error('Dê um nome ao nicho novo');
        const ws = await createWorkspace(draft.newName.trim());
        if (!ws?.id) throw new Error('O nicho não foi criado');
        nicheId = ws.id;
      }
      if (!nicheId) throw new Error('Escolha o nicho');
      if (draft.pixel.trim() || draft.token.trim()) {
        await api.patch('/capi/settings', {
          workspace_id: nicheId,
          ...(draft.pixel.trim() ? { meta_pixel_id: draft.pixel.trim() } : {}),
          ...(draft.token.trim() ? { meta_capi_token: draft.token.trim() } : {}),
        });
      }
      await api.post('/tracking-pages', { slug: draft.slug, workspace_id: nicheId });
      toast({ title: 'Página adicionada', description: 'Em até 1 minuto o rastreio passa a valer nela.' });
      setDraft({ slug: '', niche: '', newName: '', pixel: '', token: '' });
      refresh();
    } catch (err: any) {
      toast({ title: 'Não foi possível adicionar', description: err?.message, variant: 'destructive' });
    } finally {
      setAdding(false);
    }
  };

  const status = (n: Niche | undefined) => {
    if (!n) return <span className="text-muted-foreground">—</span>;
    if (!n.meta_pixel_id) return <span className="text-amber-600 dark:text-amber-400">Sem pixel</span>;
    if (!n.has_token) return <span className="text-amber-600 dark:text-amber-400">Sem token</span>;
    if (n.test_code) return <span className="text-amber-600 dark:text-amber-400">Em modo teste ({n.test_code})</span>;
    if (!n.last_event) return <span className="text-muted-foreground">Sem envios ainda</span>;
    const when = formatDistanceToNow(new Date(n.last_event.at), { locale: ptBR, addSuffix: true });
    return n.last_event.status === 'sent' ? (
      <span className="text-emerald-600 dark:text-emerald-400">✅ Enviando · {n.last_event.event} {when}</span>
    ) : (
      <span className="text-destructive" title={n.last_event.error ?? ''}>
        ❌ Recusado pelo Meta {when}{n.last_event.error ? ` · ${n.last_event.error.slice(0, 90)}` : ''}
      </span>
    );
  };

  const headerCode = useMemo(() => {
    if (!data) return '';
    const base = absoluteApiUrl();
    const reserva = (data.pages ?? []).map((p) => `      '${p.slug}': '${p.workspace_id}'`).join(',\n');
    return `<!-- Rastreio do painel (API de Conversões) - as paginas vem da tela "Pixels e paginas" -->
<script>
(function () {
  var SITE = '${data.site}';
  var BASE = '${base}/t/tracker.js';
  // Reserva: usada so se o painel nao conseguir responder qual nicho e a pagina.
  var RESERVA = {
${reserva}
  };
  var slug = (location.pathname.split('/').filter(Boolean)[0] || '').toLowerCase();
  if (!slug) return;
  window.sentinel = window.sentinel || function () { (window.sentinel.q = window.sentinel.q || []).push(arguments); };
  function carregar(src) { var js = document.createElement('script'); js.async = 1; js.src = src; document.head.appendChild(js); }
  window.__stlReserva = function () { var area = RESERVA[slug]; if (area) carregar(BASE + '?tid=' + area); };
  carregar(BASE + '?site=' + SITE + '&page=' + encodeURIComponent(slug));
})();
</script>`;
  }, [data]);

  const copy = (text: string) =>
    navigator.clipboard?.writeText(text).then(() => toast({ title: 'Copiado' }), () => toast({ title: 'Selecione e copie com Ctrl+C' }));

  return (
    <DashboardLayout>
      <div className="space-y-6 animate-sentinel-in">
        <div>
          <h1 className="text-xl font-semibold text-foreground">Pixels e páginas</h1>
          <p className="text-sm text-muted-foreground/70 mt-1">
            Todo o rastreio num lugar: cada página do site, o nicho dela, o pixel e o token
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Páginas rastreadas</CardTitle>
            <CardDescription>
              O pixel e o token são do nicho: trocar numa linha vale para todas as páginas daquele nicho. O token nunca aparece
              depois de salvo; cole um novo só para trocar.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="space-y-2">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
            ) : error ? (
              <p className="text-sm text-destructive">Não foi possível carregar: {(error as Error).message}</p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="min-w-[180px]">Página</TableHead>
                      <TableHead className="min-w-[170px]">Nicho</TableHead>
                      <TableHead className="min-w-[170px]">Pixel</TableHead>
                      <TableHead className="min-w-[190px]">Token</TableHead>
                      <TableHead className="min-w-[220px]">Situação</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(data?.pages ?? []).map((p) => {
                      const n = nicheById[p.workspace_id];
                      const e = edits[p.workspace_id] ?? {};
                      const others = pagesOf(p.workspace_id).filter((s) => s !== p.slug);
                      const dirty = e.pixel !== undefined || !!e.token;
                      return (
                        <TableRow key={p.id}>
                          <TableCell className="font-mono text-xs">/{p.slug}</TableCell>
                          <TableCell>
                            <Select value={p.workspace_id} onValueChange={(v) => changePageNiche(p, v)}>
                              <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                              <SelectContent>{niches.map((x) => <SelectItem key={x.id} value={x.id}>{x.name}</SelectItem>)}</SelectContent>
                            </Select>
                          </TableCell>
                          <TableCell>
                            <Input
                              className="h-9 font-mono text-xs"
                              value={e.pixel ?? n?.meta_pixel_id ?? ''}
                              onChange={(ev) => setEdits((s) => ({ ...s, [p.workspace_id]: { ...s[p.workspace_id], pixel: ev.target.value } }))}
                              placeholder="ID do pixel"
                            />
                          </TableCell>
                          <TableCell>
                            <Input
                              className="h-9 text-xs"
                              type="password"
                              value={e.token ?? ''}
                              onChange={(ev) => setEdits((s) => ({ ...s, [p.workspace_id]: { ...s[p.workspace_id], token: ev.target.value } }))}
                              placeholder={n?.has_token ? '•••••• salvo — cole para trocar' : 'Colar token'}
                            />
                          </TableCell>
                          <TableCell className="text-xs">{status(n)}</TableCell>
                          <TableCell>
                            <div className="flex items-center gap-1">
                              {dirty && (
                                <Button size="sm" onClick={() => saveNiche(p.workspace_id)} disabled={savingNiche === p.workspace_id}
                                  title={others.length ? `Vale também para: ${others.join(', ')}` : undefined}>
                                  Salvar{others.length ? ` (${others.length + 1} páginas)` : ''}
                                </Button>
                              )}
                              <Button size="icon" variant="ghost" title="Tirar esta página do rastreio" onClick={() => removePage(p)}>
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}

                    <TableRow>
                      <TableCell>
                        <Input id="nova-pagina" className="h-9 font-mono text-xs" placeholder="ex.: reels-dermatologia"
                          value={draft.slug} onChange={(e) => setDraft((d) => ({ ...d, slug: e.target.value }))} />
                      </TableCell>
                      <TableCell>
                        <div className="space-y-1">
                          <Select value={draft.niche || undefined} onValueChange={(v) => setDraft((d) => ({ ...d, niche: v }))}>
                            <SelectTrigger className="h-9"><SelectValue placeholder="Nicho…" /></SelectTrigger>
                            <SelectContent>
                              {niches.map((x) => <SelectItem key={x.id} value={x.id}>{x.name}</SelectItem>)}
                              <SelectItem value={NEW_NICHE}>+ Nicho novo</SelectItem>
                            </SelectContent>
                          </Select>
                          {draft.niche === NEW_NICHE && (
                            <Input id="novo-nicho" className="h-9" placeholder="Nome do nicho" value={draft.newName}
                              onChange={(e) => setDraft((d) => ({ ...d, newName: e.target.value }))} />
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Input id="novo-pixel" className="h-9 font-mono text-xs"
                          placeholder={draft.niche && draft.niche !== NEW_NICHE ? nicheById[draft.niche]?.meta_pixel_id ?? 'ID do pixel' : 'ID do pixel'}
                          value={draft.pixel} onChange={(e) => setDraft((d) => ({ ...d, pixel: e.target.value }))} />
                      </TableCell>
                      <TableCell>
                        <Input id="novo-token" className="h-9 text-xs" type="password"
                          placeholder={draft.niche && draft.niche !== NEW_NICHE && nicheById[draft.niche]?.has_token ? 'usa o do nicho' : 'Colar token'}
                          value={draft.token} onChange={(e) => setDraft((d) => ({ ...d, token: e.target.value }))} />
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {draft.niche && draft.niche !== NEW_NICHE ? 'Herda o pixel e o token do nicho, se não preencher' : 'Nicho novo: preencha pixel e token'}
                      </TableCell>
                      <TableCell>
                        <Button size="sm" onClick={addPage} disabled={adding || !draft.slug.trim() || !draft.niche}>
                          <Plus className="mr-1 h-4 w-4" /> Adicionar
                        </Button>
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        {data && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Código do cabeçalho do site (WPCode)</CardTitle>
              <CardDescription>
                Cole uma vez no lugar do código atual. Depois disso, página nova é só uma linha na tabela acima, sem mexer no
                site. Ele leva junto as páginas de hoje como reserva, caso o painel não responda.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              <Button variant="outline" size="sm" onClick={() => copy(headerCode)}><Copy className="mr-1 h-4 w-4" /> Copiar código</Button>
              <pre className="max-h-80 overflow-auto rounded-md bg-foreground/[0.04] p-3 text-xs">{headerCode}</pre>
            </CardContent>
          </Card>
        )}
      </div>
    </DashboardLayout>
  );
}
