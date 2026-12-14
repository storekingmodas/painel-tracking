import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, Eye, EyeOff, Layers, Route as RouteIcon, ShoppingBag, X } from 'lucide-react';
import { DashboardLayout } from '@/components/DashboardLayout';
import { DateRangeFilter, DateRange, getDefaultDateRange } from '@/components/DateRangeFilter';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { CreativeContributionCard } from '@/components/journey/CreativeContribution';
import { brl } from '@/components/journey/format';
import { JourneyList } from '@/components/journey/JourneyList';
import { usePrivacyMode } from '@/hooks/usePrivacyMode';
import { useCustomerJourneys, type CreativeContribution } from '@/hooks/useTracking';
import { cn } from '@/lib/utils';

function Tile({
  title,
  value,
  subtitle,
  icon,
  loading,
  blur,
}: {
  title: string;
  value: string;
  subtitle?: string;
  icon: React.ReactNode;
  loading: boolean;
  blur?: boolean;
}) {
  const b = cn('transition-[filter] duration-200 ease-out', blur && 'blur-md select-none');
  return (
    <Card>
      <CardContent className="p-4 pb-3 space-y-1.5">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{title}</p>
          <div className="text-muted-foreground/60">{icon}</div>
        </div>
        {loading ? (
          <Skeleton className="h-9 w-24 bg-foreground/5" />
        ) : (
          <p className={cn('metric-number text-foreground', b)}>{value}</p>
        )}
        {!loading && subtitle && <p className={cn('text-xs text-muted-foreground/85 leading-snug', b)}>{subtitle}</p>}
      </CardContent>
    </Card>
  );
}

function hoursLabel(h: number | null) {
  if (h == null) return '—';
  if (h < 48) return `${h.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h`;
  return `${(h / 24).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} dias`;
}

export default function CustomerJourney() {
  const [dateRange, setDateRange] = useState<DateRange>(() => getDefaultDateRange());
  const [selected, setSelected] = useState<string | null>(null);
  const { isHidden, toggle } = usePrivacyMode();
  const { data, loading, error } = useCustomerJourneys(dateRange);

  const creativeMap = useMemo(
    () => new Map<string, CreativeContribution>((data?.creatives ?? []).map((c) => [c.key, c])),
    [data],
  );
  const journeys = useMemo(
    () => (data?.journeys ?? []).filter((j) => !selected || j.creatives.includes(selected)),
    [data, selected],
  );
  const s = data?.summary;
  const selectedName = selected ? creativeMap.get(selected)?.name ?? selected : null;

  return (
    <DashboardLayout>
      <div className="space-y-6 animate-sentinel-in">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-semibold text-foreground">Jornada do cliente</h1>
            <p className="text-sm text-muted-foreground/80 mt-1">
              Por quais criativos cada comprador passou até comprar, ligados pelo indexador
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <DateRangeFilter dateRange={dateRange} onDateRangeChange={setDateRange} />
            <Button
              variant="outline"
              size="sm"
              onClick={toggle}
              aria-label={isHidden ? 'Mostrar dados' : 'Ocultar dados'}
              aria-pressed={isHidden}
              className="px-3"
            >
              {isHidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </Button>
          </div>
        </div>

        {error && !data ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              Não foi possível carregar as jornadas: {error}
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
              <Tile
                title="Compradores rastreados"
                value={s ? s.trackedOrders.toLocaleString('pt-BR') : '—'}
                subtitle={s ? `de ${s.totalOrders.toLocaleString('pt-BR')} vendas do período · ${brl(s.trackedRevenue)}` : undefined}
                icon={<ShoppingBag className="h-4 w-4" />}
                loading={loading}
                blur={isHidden}
              />
              <Tile
                title="Acessos até comprar"
                value={s ? s.averageTouches.toLocaleString('pt-BR') : '—'}
                subtitle="média de visitas por comprador"
                icon={<RouteIcon className="h-4 w-4" />}
                loading={loading}
              />
              <Tile
                title="Mais de um criativo"
                value={s ? s.multiCreativeOrders.toLocaleString('pt-BR') : '—'}
                subtitle={
                  s && s.ordersWithCreative > 0
                    ? `${Math.round((s.multiCreativeOrders / s.ordersWithCreative) * 100)}% das vendas com criativo`
                    : undefined
                }
                icon={<Layers className="h-4 w-4" />}
                loading={loading}
              />
              <Tile
                title="Tempo até a compra"
                value={hoursLabel(s?.averageHoursToPurchase ?? null)}
                subtitle="do primeiro acesso à compra, em média"
                icon={<Clock className="h-4 w-4" />}
                loading={loading}
              />
            </div>

            {s && s.totalOrders > 0 && s.trackedOrders === 0 && (
              <Card className="border-dashed border-foreground/10">
                <CardContent className="py-8 text-center text-sm text-muted-foreground">
                  Nenhuma venda do período voltou com o indexador. Confira se o{' '}
                  <Link to="/pixels" className="underline text-foreground">
                    código de rastreio
                  </Link>{' '}
                  está na página de vendas e se o checkout devolve o parâmetro no webhook.
                </CardContent>
              </Card>
            )}

            <CreativeContributionCard
              creatives={data?.creatives ?? []}
              loading={loading}
              blurValues={isHidden}
              selected={selected}
              onSelect={setSelected}
            />

            <Card>
              <CardHeader>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <CardTitle>Jornadas</CardTitle>
                    <CardDescription>
                      Cada acesso do comprador nos {data?.lookbackDays ?? 30} dias antes da compra, com dia e horário.
                      Clique para abrir.
                    </CardDescription>
                  </div>
                  {selectedName && (
                    <Button variant="outline" size="sm" onClick={() => setSelected(null)} className="max-w-full">
                      <span className="truncate">Só com: {selectedName}</span>
                      <X className="ml-1 h-3.5 w-3.5 shrink-0" />
                    </Button>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                <JourneyList
                  key={selected ?? 'all'}
                  journeys={journeys}
                  creatives={creativeMap}
                  loading={loading}
                  blurValues={isHidden}
                />
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
