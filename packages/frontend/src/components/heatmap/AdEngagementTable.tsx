import { useMemo, useState } from 'react';
import { ArrowDown } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { AdEngagement } from '@/hooks/useHeatmap';
import { cn } from '@/lib/utils';

/** Abaixo disso a média de um anúncio oscila demais para comparar. */
export const MIN_VIEWS = 10;

type SortKey = 'views' | 'averageDepth' | 'reachHalf' | 'reachEnd' | 'clicksPerView' | 'averageSeconds' | 'checkoutRate';

const pct = (v: number) => `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
const num = (v: number, d = 1) => v.toLocaleString('pt-BR', { maximumFractionDigits: d });

function duration(s: number) {
  if (s < 60) return `${Math.round(s)} s`;
  const m = Math.floor(s / 60);
  return `${m} min ${Math.round(s % 60)} s`;
}

const COLUMNS: { key: SortKey; label: string; hint: string; format: (r: AdEngagement) => string }[] = [
  { key: 'views', label: 'Exibições', hint: 'Exibições da página vindas do anúncio', format: (r) => num(r.views, 0) },
  { key: 'averageDepth', label: 'Rolagem média', hint: 'Até onde rolaram, em % da página', format: (r) => pct(r.averageDepth) },
  { key: 'reachHalf', label: 'Passaram da metade', hint: '% que rolou pelo menos até a metade', format: (r) => pct(r.reachHalf) },
  { key: 'reachEnd', label: 'Chegaram ao fim', hint: '% que rolou até 90% da página', format: (r) => pct(r.reachEnd) },
  { key: 'clicksPerView', label: 'Cliques por exibição', hint: 'Cliques na página, em média', format: (r) => num(r.clicksPerView, 2) },
  { key: 'averageSeconds', label: 'Tempo médio', hint: 'Tempo na página por exibição', format: (r) => duration(r.averageSeconds) },
  { key: 'checkoutRate', label: 'Foram ao checkout', hint: '% das exibições cuja visita clicou para o checkout', format: (r) => pct(r.checkoutRate) },
];

/**
 * Quanto a página prende quem chega de cada anúncio. Clicar num anúncio
 * filtra o mapa de calor para as visitas dele.
 */
export function AdEngagementTable({
  ads,
  loading,
  selected,
  onSelect,
}: {
  ads: AdEngagement[];
  loading: boolean;
  selected: string | null;
  onSelect: (key: string | null) => void;
}) {
  const [sort, setSort] = useState<SortKey>('reachHalf');

  // Anúncios com poucas exibições vão para o fim, seja qual for a ordem.
  const rows = useMemo(
    () =>
      [...ads].sort((a, b) => {
        const fewA = a.views < MIN_VIEWS ? 1 : 0;
        const fewB = b.views < MIN_VIEWS ? 1 : 0;
        return fewA - fewB || b[sort] - a[sort] || b.views - a.views;
      }),
    [ads, sort],
  );

  // O melhor valor de cada coluna entre os anúncios comparáveis.
  const best = useMemo(() => {
    const comparable = ads.filter((a) => a.views >= MIN_VIEWS);
    const out = {} as Record<SortKey, number>;
    if (comparable.length < 2) return out;
    for (const c of COLUMNS) out[c.key] = Math.max(...comparable.map((a) => a[c.key]));
    return out;
  }, [ads]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Engajamento na página por anúncio</CardTitle>
        <CardDescription>
          Quanto quem chega de cada anúncio rola, clica e fica na página. Clique num anúncio para ver o mapa só das visitas
          dele; clique no título de uma coluna para ordenar. Anúncios com menos de {MIN_VIEWS} exibições ficam no fim.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
          <Skeleton className="h-40 w-full bg-foreground/5" />
        ) : ads.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground/80">
            Nenhuma visita com anúncio identificado no período. O anúncio vem do ad_id ou do utm_content da URL.
          </p>
        ) : (
          <div className="max-h-[520px] overflow-auto rounded-lg border border-foreground/5">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Anúncio</TableHead>
                  {COLUMNS.map((c) => (
                    <TableHead key={c.key} className="whitespace-nowrap text-right" title={c.hint}>
                      <button
                        type="button"
                        onClick={() => setSort(c.key)}
                        className={cn(
                          'inline-flex items-center gap-1 hover:text-foreground',
                          sort === c.key && 'font-semibold text-foreground',
                        )}
                        aria-sort={sort === c.key ? 'descending' : undefined}
                      >
                        {c.label}
                        {sort === c.key && <ArrowDown className="h-3 w-3" aria-hidden />}
                      </button>
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => {
                  const few = r.views < MIN_VIEWS;
                  const active = selected === r.adKey;
                  return (
                    <TableRow
                      key={r.adKey}
                      onClick={() => onSelect(active ? null : r.adKey)}
                      className={cn('cursor-pointer', active && 'bg-foreground/[0.06]', few && 'text-muted-foreground')}
                      aria-selected={active}
                    >
                      <TableCell className="max-w-[280px]">
                        <p className="truncate font-medium" title={r.adName ?? r.adKey}>
                          {r.adName ?? r.adKey}
                        </p>
                        <p className="truncate text-xs text-muted-foreground" title={r.campaignName ?? undefined}>
                          {r.campaignName ?? (r.adName ? r.adKey : 'Anúncio sem nome sincronizado')}
                        </p>
                      </TableCell>
                      {COLUMNS.map((c) => {
                        const top = !few && c.key !== 'views' && best[c.key] !== undefined && r[c.key] === best[c.key] && r[c.key] > 0;
                        return (
                          <TableCell key={c.key} className="whitespace-nowrap text-right tabular-nums">
                            <span className={cn(top && 'rounded bg-green-500/10 px-1.5 py-0.5 font-medium text-foreground')}>
                              {c.format(r)}
                            </span>
                            {top && <span className="sr-only"> (melhor)</span>}
                          </TableCell>
                        );
                      })}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
