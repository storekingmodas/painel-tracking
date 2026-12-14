import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { format } from 'date-fns';
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw } from 'lucide-react';
import { DashboardLayout } from '@/components/DashboardLayout';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

interface UsageLimitsData {
  generated_at: string;
  error: string | null;
  database: {
    size_bytes: number;
    limit_bytes: number;
    projected_bytes: number;
    projection_days: number;
    top_tables: { name: string; bytes: number; rows: number }[];
  };
  calls: {
    month_total: number;
    limit: number;
    projected_month_total: number;
    by_kind: { tracking: number; webhooks: number; painel: number };
    counting_since: string | null;
  };
}

const KEY = ['usage-limits'];

// Nomes que quem usa o painel reconhece; o resto aparece como esta no banco.
const TABLE_LABEL: Record<string, string> = {
  sales: 'Vendas',
  daily_ad_spend: 'Gasto por anúncio',
  tracking_events: 'Eventos das visitas',
  tracking_sessions: 'Sessões das visitas',
  tracking_visitors: 'Visitantes',
  capi_events: 'Eventos enviados ao Meta',
  campaigns: 'Campanhas',
  ad_sets: 'Conjuntos de anúncios',
  ads: 'Anúncios',
  profiles: 'Usuários',
  sync_logs: 'Histórico de sincronização',
  gtm_events: 'Eventos do GTM',
  financial_entries: 'Lançamentos financeiros',
  automation_rule_executions: 'Execuções das regras',
};

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(Math.round(bytes / 1024), bytes > 0 ? 1 : 0)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;
  return `${(bytes / 1024 ** 3).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} GB`;
}

const formatInt = (n: number) => Math.round(n).toLocaleString('pt-BR');
const formatPct = (p: number) => `${p.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

function status(pct: number) {
  if (pct >= 100) return { label: 'Acima do limite', className: 'text-destructive', icon: AlertTriangle };
  if (pct >= 80) return { label: 'Perto do limite', className: 'text-warning', icon: AlertTriangle };
  if (pct >= 50) return { label: 'Metade usada', className: 'text-muted-foreground', icon: CheckCircle2 };
  return { label: 'Folgado', className: 'text-success', icon: CheckCircle2 };
}

function UsageBar({ pct }: { pct: number }) {
  const color = pct >= 100 ? 'bg-destructive' : pct >= 80 ? 'bg-warning' : 'bg-primary';
  return (
    <div className="space-y-1.5">
      <div className="relative h-2 w-full rounded-full bg-foreground/5">
        <div className={cn('h-full rounded-full transition-all', color)} style={{ width: `${Math.min(Math.max(pct, pct > 0 ? 1 : 0), 100)}%` }} />
        <div className="absolute -top-1 bottom-[-4px] w-px bg-foreground/20" style={{ left: '80%' }} />
      </div>
      <div className="relative h-4 text-[11px] text-muted-foreground/70">
        <span className="absolute left-0">0</span>
        <span className="absolute -translate-x-1/2" style={{ left: '80%' }}>80%</span>
        <span className="absolute right-0">100%</span>
      </div>
    </div>
  );
}

function UsageCard({
  title,
  subtitle,
  pct,
  children,
}: {
  title: string;
  subtitle: string;
  pct: number;
  children: React.ReactNode;
}) {
  const st = status(pct);
  return (
    <div className="rounded-xl border border-foreground/8 bg-foreground/[0.02] p-6">
      <div className="mb-5 flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium uppercase tracking-wider text-muted-foreground">{title}</p>
          <p className="text-sm text-muted-foreground/80">{subtitle}</p>
        </div>
        <span className={cn('inline-flex items-center gap-1.5 text-xs font-medium', st.className)}>
          <st.icon className="h-3.5 w-3.5" />
          {st.label}
        </span>
      </div>
      {children}
    </div>
  );
}

function ListBox({ title, rows }: { title: string; rows: { key: string; label: string; hint?: string; value: React.ReactNode }[] }) {
  return (
    <div className="mt-6 space-y-2">
      <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{title}</p>
      <div className="divide-y divide-foreground/5 rounded-lg border border-foreground/8">
        {rows.map((r) => (
          <div key={r.key} className="flex items-center justify-between gap-4 px-3 py-2.5">
            <div>
              <p className="text-sm font-medium text-foreground">{r.label}</p>
              {r.hint && <p className="text-xs text-muted-foreground/70">{r.hint}</p>}
            </div>
            <div className="text-sm font-medium text-foreground">{r.value}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function UsageLimits() {
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const { data, isLoading, error } = useQuery({
    queryKey: KEY,
    queryFn: () => api.get<UsageLimitsData>('/usage'),
    staleTime: 1000 * 60,
  });

  const refresh = async () => {
    setRefreshing(true);
    try {
      queryClient.setQueryData(KEY, await api.get<UsageLimitsData>('/usage'));
    } finally {
      setRefreshing(false);
    }
  };

  const db = data?.database;
  const calls = data?.calls;
  const dbPct = db ? (db.size_bytes / db.limit_bytes) * 100 : 0;
  const dbProjectedPct = db ? (db.projected_bytes / db.limit_bytes) * 100 : 0;
  const callsPct = calls ? (calls.month_total / calls.limit) * 100 : 0;
  const callsProjectedPct = calls ? (calls.projected_month_total / calls.limit) * 100 : 0;
  const withinFree = dbPct < 100 && callsPct < 100;
  const month = data ? MONTHS[new Date(data.generated_at).getMonth()] : '';

  const kindRows = calls
    ? ([
        ['tracking', 'Rastreio da página'],
        ['webhooks', 'Webhooks de vendas'],
        ['painel', 'Painel'],
      ] as const).map(([k, label]) => {
        const n = calls.by_kind[k];
        const share = calls.month_total > 0 ? (n / calls.month_total) * 100 : 0;
        return {
          key: k,
          label,
          value: (
            <span>
              {formatInt(n)} <span className="ml-1 text-xs font-normal text-muted-foreground/70">{formatPct(share)}</span>
            </span>
          ),
        };
      })
    : [];

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-semibold text-foreground">Uso e Limites</h1>
          <p className="mt-1 text-sm text-muted-foreground/70">
            Banco de dados (Supabase) e chamadas ao servidor (Vercel), contra os limites dos planos grátis
          </p>
        </div>

        <div className="flex items-center justify-between gap-4">
          <p className="text-sm text-muted-foreground">
            {data && !data.error && (
              <>
                {withinFree ? (
                  <>
                    Custo do mês: <span className="font-semibold text-foreground">R$ 0</span>, enquanto tudo ficar dentro dos planos grátis.
                  </>
                ) : (
                  <span className="text-destructive">Acima do plano grátis: pode haver cobrança ou bloqueio.</span>
                )}{' '}
                Atualizado {format(new Date(data.generated_at), "dd/MM 'às' HH:mm")}.
              </>
            )}
          </p>
          <Button variant="outline" onClick={refresh} disabled={refreshing || isLoading}>
            <RefreshCw className={cn('mr-2 h-4 w-4', refreshing && 'animate-spin')} />
            Atualizar
          </Button>
        </div>

        {error ? (
          <div className="flex h-64 items-center justify-center text-destructive">Erro ao carregar: {(error as Error).message}</div>
        ) : isLoading || !data || !db || !calls ? (
          <div className="flex h-64 items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        ) : data.error ? (
          <div className="rounded-xl border border-destructive/30 p-6 text-sm text-destructive">{data.error}</div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-2">
            <UsageCard title="Banco de dados" subtitle={`Supabase grátis: ${formatBytes(db.limit_bytes)}`} pct={Math.max(dbPct, dbProjectedPct)}>
              <p>
                <span className="text-2xl font-semibold text-foreground">{formatBytes(db.size_bytes)}</span>{' '}
                <span className="text-sm text-muted-foreground">
                  de {formatBytes(db.limit_bytes)} · {formatPct(dbPct)}
                </span>
              </p>
              <p className="mb-4 mt-1 text-xs text-muted-foreground/80">
                {db.projection_days > 0
                  ? `Com ${db.projection_days} dias de histórico completos: ~${formatBytes(db.projected_bytes)} (${formatPct(dbProjectedPct)})`
                  : 'Histórico de rastreio já completo: o tamanho deve ficar estável.'}
              </p>
              <UsageBar pct={dbPct} />
              <ListBox
                title="Maiores tabelas"
                rows={db.top_tables.map((t) => ({
                  key: t.name,
                  label: TABLE_LABEL[t.name] ?? t.name,
                  hint: `${formatInt(t.rows)} linhas`,
                  value: formatBytes(t.bytes),
                }))}
              />
            </UsageCard>

            <UsageCard
              title="Chamadas ao servidor"
              subtitle={`Vercel grátis: ${formatInt(calls.limit / 1_000_000)} milhão por mês`}
              pct={Math.max(callsPct, callsProjectedPct)}
            >
              <p>
                <span className="text-2xl font-semibold text-foreground">{formatInt(calls.month_total)}</span>{' '}
                <span className="text-sm text-muted-foreground">
                  em {month} · {formatPct(callsPct)}
                </span>
              </p>
              <p className="mb-4 mt-1 text-xs text-muted-foreground/80">
                No ritmo atual, o mês fecha em ~{formatInt(calls.projected_month_total)} ({formatPct(callsProjectedPct)})
              </p>
              <UsageBar pct={callsPct} />
              <ListBox title="Por tipo, no mês" rows={kindRows} />
              <p className="mt-4 text-xs text-muted-foreground/70">
                {calls.counting_since
                  ? `Contado pelo próprio painel desde ${format(new Date(`${calls.counting_since}T12:00:00`), 'dd/MM/yyyy')}. `
                  : 'A contagem começa na primeira chamada depois desta atualização. '}
                Pode ficar um pouco abaixo do número oficial, que está em Vercel → projeto → Usage.
              </p>
            </UsageCard>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
