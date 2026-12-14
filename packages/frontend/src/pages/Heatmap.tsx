import { useEffect, useMemo, useState } from 'react';
import { Clock, Eye, MousePointerClick, ScrollText, X } from 'lucide-react';
import { DashboardLayout } from '@/components/DashboardLayout';
import { DateRangeFilter, DateRange, getDefaultDateRange } from '@/components/DateRangeFilter';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { AdEngagementTable } from '@/components/heatmap/AdEngagementTable';
import { HeatmapLegend, HeatmapView, type HeatMode } from '@/components/heatmap/HeatmapView';
import { toast } from '@/hooks/use-toast';
import { useHeatmap, useHeatmapAds, useHeatmapPages, useHeatmapSettings, type HeatDevice } from '@/hooks/useHeatmap';
import { errorMessage } from '@/lib/utils';

function Tile({ title, value, subtitle, icon, loading }: { title: string; value: string; subtitle?: string; icon: React.ReactNode; loading: boolean }) {
  return (
    <Card>
      <CardContent className="p-4 pb-3 space-y-1.5">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{title}</p>
          <div className="text-muted-foreground/60">{icon}</div>
        </div>
        {loading ? <Skeleton className="h-9 w-24 bg-foreground/5" /> : <p className="metric-number text-foreground">{value}</p>}
        {!loading && subtitle && <p className="text-xs text-muted-foreground/85 leading-snug">{subtitle}</p>}
      </CardContent>
    </Card>
  );
}

function shortUrl(url: string) {
  try {
    const u = new URL(url);
    return `${u.hostname.replace(/^www\./, '')}${u.pathname === '/' ? '' : u.pathname}`;
  } catch {
    return url;
  }
}

export default function Heatmap() {
  const [dateRange, setDateRange] = useState<DateRange>(() => getDefaultDateRange());
  const [url, setUrl] = useState<string | null>(null);
  const [device, setDevice] = useState<HeatDevice>('mobile');
  const [mode, setMode] = useState<HeatMode>('both');
  const [showPage, setShowPage] = useState(true);
  const [adKey, setAdKey] = useState<string | null>(null);

  const settings = useHeatmapSettings();
  const { pages, loading: pagesLoading } = useHeatmapPages(dateRange);
  const { data, loading: mapLoading, error: mapError } = useHeatmap(dateRange, url, device, adKey);
  const { ads, loading: adsLoading } = useHeatmapAds(dateRange, url);

  // Abre na página com mais exibições, e no aparelho de onde veio a maioria.
  useEffect(() => {
    if (pages.length === 0) return;
    if (!url || !pages.some((p) => p.url === url)) {
      setUrl(pages[0].url);
      setDevice(pages[0].mobile >= pages[0].desktop ? 'mobile' : 'desktop');
    }
  }, [pages, url]);

  const page = pages.find((p) => p.url === url) ?? null;
  const selectedAd = useMemo(() => ads.find((a) => a.adKey === adKey) ?? null, [ads, adKey]);
  const totalClicks = data ? data.clicks.reduce((s, c) => s + c[2], 0) : 0;
  const topBand = useMemo(() => {
    if (!data || data.views === 0) return null;
    let best: { i: number; s: number } | null = null;
    data.attention.forEach((s, i) => {
      if (s > 0 && (!best || s > best.s)) best = { i, s };
    });
    return best as { i: number; s: number } | null;
  }, [data]);

  const toggleEnabled = async (enabled: boolean) => {
    try {
      await settings.setEnabled(enabled);
      toast({
        title: enabled ? 'Mapa de calor ligado' : 'Mapa de calor desligado',
        description: enabled
          ? 'As páginas com o código de rastreio começam a mandar os dados em alguns minutos.'
          : 'As páginas param de mandar os dados em alguns minutos. O que já foi gravado continua aqui.',
      });
    } catch (e) {
      toast({ title: 'Não foi possível salvar', description: errorMessage(e), variant: 'destructive' });
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6 animate-sentinel-in">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-semibold text-foreground">Mapa de calor</h1>
            <p className="text-sm text-muted-foreground/80 mt-1">
              Onde as pessoas clicam e em que parte da página passam o tempo, e quais anúncios trazem quem mais se engaja
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 rounded-md border border-foreground/10 px-3 py-1.5">
              <Switch
                id="heatmap-enabled"
                checked={settings.enabled}
                disabled={settings.loading || settings.saving || !!settings.error}
                onCheckedChange={toggleEnabled}
              />
              <Label htmlFor="heatmap-enabled" className="text-sm">
                Coletar
              </Label>
            </div>
            <DateRangeFilter dateRange={dateRange} onDateRangeChange={setDateRange} />
          </div>
        </div>

        {settings.error && (
          <Card className="border-dashed border-foreground/10">
            <CardContent className="py-4 text-sm text-muted-foreground">
              Não foi possível ler a configuração do mapa de calor ({settings.error}). Se o banco ainda não tem o mapa de calor, rode no SQL Editor do Supabase o arquivo{' '}
              <code className="text-foreground">supabase/migrations/20261214140000_mapa_de_calor.sql</code>.
            </CardContent>
          </Card>
        )}

        {!pagesLoading && pages.length === 0 ? (
          <Card className="border-dashed border-foreground/10">
            <CardContent className="py-10 text-center text-sm text-muted-foreground space-y-2">
              {settings.enabled ? (
                <p>
                  O mapa está ligado. Os dados chegam quando os visitantes saem da página — volte em alguns minutos depois
                  das primeiras visitas.
                </p>
              ) : (
                <>
                  <p>Nenhum mapa de calor no período.</p>
                  <p>
                    Ligue <span className="font-medium text-foreground">Coletar</span> acima: o código de rastreio passa a
                    registrar os cliques, a rolagem e o tempo em cada parte das suas páginas. Nada muda na instalação.
                  </p>
                </>
              )}
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <Select value={url ?? undefined} onValueChange={(v) => setUrl(v)}>
                <SelectTrigger className="w-full lg:w-[420px]" aria-label="Página">
                  <SelectValue placeholder="Escolha a página" />
                </SelectTrigger>
                <SelectContent>
                  {pages.map((p) => (
                    <SelectItem key={p.url} value={p.url}>
                      {shortUrl(p.url)} · {p.views.toLocaleString('pt-BR')} exibições
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <div className="flex flex-wrap items-center gap-3">
                <ToggleGroup type="single" variant="outline" size="sm" value={device} onValueChange={(v) => v && setDevice(v as HeatDevice)}>
                  <ToggleGroupItem value="mobile">Celular{page ? ` (${page.mobile})` : ''}</ToggleGroupItem>
                  <ToggleGroupItem value="desktop">Computador{page ? ` (${page.desktop})` : ''}</ToggleGroupItem>
                </ToggleGroup>
                <ToggleGroup type="single" variant="outline" size="sm" value={mode} onValueChange={(v) => v && setMode(v as HeatMode)}>
                  <ToggleGroupItem value="both">Calor + cliques</ToggleGroupItem>
                  <ToggleGroupItem value="attention">Só calor</ToggleGroupItem>
                  <ToggleGroupItem value="clicks">Só cliques</ToggleGroupItem>
                </ToggleGroup>
                <div className="flex items-center gap-2">
                  <Switch id="heatmap-show-page" checked={showPage} onCheckedChange={setShowPage} />
                  <Label htmlFor="heatmap-show-page" className="text-sm">
                    Mostrar página
                  </Label>
                </div>
              </div>
            </div>

            <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
              <Tile
                title="Exibições"
                value={data ? data.views.toLocaleString('pt-BR') : '—'}
                subtitle={device === 'mobile' ? 'no celular' : 'no computador'}
                icon={<Eye className="h-4 w-4" />}
                loading={mapLoading}
              />
              <Tile
                title="Rolagem média"
                value={data ? `${data.averageDepth}%` : '—'}
                subtitle="da página, até onde rolaram"
                icon={<ScrollText className="h-4 w-4" />}
                loading={mapLoading}
              />
              <Tile
                title="Cliques"
                value={totalClicks.toLocaleString('pt-BR')}
                subtitle={data && data.views > 0 ? `${(totalClicks / data.views).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} por exibição` : undefined}
                icon={<MousePointerClick className="h-4 w-4" />}
                loading={mapLoading}
              />
              <Tile
                title="Parte mais vista"
                value={topBand ? `${topBand.i * 5}–${(topBand.i + 1) * 5}%` : '—'}
                subtitle={topBand ? `da página · ${topBand.s.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} s na tela, em média` : undefined}
                icon={<Clock className="h-4 w-4" />}
                loading={mapLoading}
              />
            </div>

            <Card>
              <CardHeader>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <CardTitle>{mode === 'clicks' ? 'Onde clicaram' : mode === 'attention' ? 'Onde passaram o tempo' : 'Onde passaram o tempo e onde clicaram'}</CardTitle>
                    <CardDescription>
                      {mode === 'both'
                        ? 'O fundo mostra o tempo na tela (quanto mais quente, mais tempo) e as manchas mostram os cliques (quanto mais vermelhas, mais cliques); as linhas marcam onde 75%, 50% e 25% das pessoas ainda estavam. Passe o mouse para ver os números.'
                        : mode === 'clicks'
                        ? 'Cada mancha é onde os visitantes clicaram; quanto mais quente (vermelha), mais cliques. Passe o mouse para ver quantos.'
                        : 'Quanto mais quente (vermelho), mais tempo a parte ficou na tela, em média; as linhas mostram onde 75%, 50% e 25% das pessoas ainda estavam. Passe o mouse numa faixa para ver os números.'}{' '}
                      A página aparece sem scripts; se ela ficar em branco, o site não permite ser aberto dentro de outro — desligue
                      "Mostrar página".
                    </CardDescription>
                  </div>
                  <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
                    <HeatmapLegend mode={mode} />
                    {adKey && (
                      <Button variant="outline" size="sm" onClick={() => setAdKey(null)} className="max-w-full">
                        <span className="truncate">Só do anúncio: {selectedAd?.adName ?? adKey}</span>
                        <X className="ml-1 h-3.5 w-3.5 shrink-0" />
                      </Button>
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {mapError ? (
                  <p className="py-6 text-center text-sm text-muted-foreground">Não foi possível carregar o mapa: {mapError}</p>
                ) : !data || mapLoading ? (
                  <Skeleton className="h-[480px] w-full bg-foreground/5" />
                ) : data.views === 0 ? (
                  <p className="py-10 text-center text-sm text-muted-foreground">
                    Nenhuma exibição desta página {device === 'mobile' ? 'no celular' : 'no computador'}
                    {adKey ? ' vinda deste anúncio' : ''} no período.
                  </p>
                ) : (
                  <HeatmapView url={url!} device={device} data={data} mode={mode} showPage={showPage} />
                )}
              </CardContent>
            </Card>

            <AdEngagementTable ads={ads} loading={adsLoading} selected={adKey} onSelect={setAdKey} />
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
