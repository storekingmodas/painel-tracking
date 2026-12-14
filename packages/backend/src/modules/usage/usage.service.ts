import { Injectable } from '@nestjs/common';
import { SupabaseService } from '../../shared/services/supabase.service';

/** Limites dos planos gratis. */
export const SUPABASE_FREE_DB_BYTES = 500 * 1024 * 1024; // 500 MB
export const VERCEL_FREE_CALLS_MONTH = 1_000_000; // invocacoes de funcao por mes (Hobby)

const DAY_MS = 24 * 60 * 60 * 1000;

export interface UsageLimits {
  generated_at: string;
  error: string | null;
  database: {
    size_bytes: number;
    limit_bytes: number;
    /** Tamanho estimado quando as tabelas com retencao tiverem o historico completo. */
    projected_bytes: number;
    /** Maior retencao entre as tabelas que ainda estao crescendo (0 = nenhuma). */
    projection_days: number;
    top_tables: { name: string; bytes: number; rows: number }[];
  };
  calls: {
    month_total: number;
    limit: number;
    /** No ritmo atual, quanto o mes fecha. */
    projected_month_total: number;
    by_kind: { tracking: number; webhooks: number; painel: number };
    counting_since: string | null;
  };
}

interface RetentionRow {
  name: string;
  retention_days: number;
  bytes: number;
  history_days: number | null;
}

@Injectable()
export class UsageService {
  constructor(private readonly supabase: SupabaseService) {}

  async getUsage(now = new Date()): Promise<UsageLimits> {
    const empty: UsageLimits = {
      generated_at: now.toISOString(),
      error: null,
      database: {
        size_bytes: 0,
        limit_bytes: SUPABASE_FREE_DB_BYTES,
        projected_bytes: 0,
        projection_days: 0,
        top_tables: [],
      },
      calls: {
        month_total: 0,
        limit: VERCEL_FREE_CALLS_MONTH,
        projected_month_total: 0,
        by_kind: { tracking: 0, webhooks: 0, painel: 0 },
        counting_since: null,
      },
    };

    const { data, error } = await this.supabase.getClient().rpc('usage_limits');
    if (error) {
      empty.error =
        error.code === 'PGRST202'
          ? 'Falta rodar a migration 20261214120000_uso_e_limites.sql no SQL Editor do Supabase.'
          : error.message;
      return empty;
    }

    const d = (data ?? {}) as Record<string, any>;
    const size = Number(d.database_size_bytes ?? 0);

    // Projecao do banco: tabela com retencao de N dias e so X dias de historico
    // ainda vai crescer ~N/X vezes. Menos de 1 dia de historico conta como 1.
    let projected = size;
    let projectionDays = 0;
    for (const r of (Array.isArray(d.retention) ? d.retention : []) as RetentionRow[]) {
      const history = r.history_days == null ? null : Math.max(Number(r.history_days), 1);
      const retention = Number(r.retention_days);
      if (history == null || history >= retention) continue;
      projected += Number(r.bytes ?? 0) * (retention / history - 1);
      projectionDays = Math.max(projectionDays, retention);
    }

    // Chamadas: media diaria desde que a contagem comecou neste mes, vezes os dias do mes.
    const byKindRaw = (d.calls_month ?? {}) as Record<string, number>;
    const byKind = {
      tracking: Number(byKindRaw.tracking ?? 0),
      webhooks: Number(byKindRaw.webhooks ?? 0),
      painel: Number(byKindRaw.painel ?? 0),
    };
    const monthTotal = byKind.tracking + byKind.webhooks + byKind.painel;

    const monthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
    const daysInMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
    const countingSince: string | null = d.calls_counting_since ?? null;
    const start = Math.max(monthStart, countingSince ? Date.parse(`${countingSince}T00:00:00Z`) : monthStart);
    const elapsedDays = Math.max((now.getTime() - start) / DAY_MS, 1);
    const remainingDays = Math.max((monthStart + daysInMonth * DAY_MS - now.getTime()) / DAY_MS, 0);
    const projectedCalls = Math.round(monthTotal + (monthTotal / elapsedDays) * remainingDays);

    return {
      generated_at: now.toISOString(),
      error: null,
      database: {
        size_bytes: size,
        limit_bytes: SUPABASE_FREE_DB_BYTES,
        projected_bytes: Math.round(projected),
        projection_days: projectionDays,
        top_tables: (Array.isArray(d.top_tables) ? d.top_tables : []).map((t: any) => ({
          name: String(t.name),
          bytes: Number(t.bytes ?? 0),
          rows: Number(t.rows ?? 0),
        })),
      },
      calls: {
        month_total: monthTotal,
        limit: VERCEL_FREE_CALLS_MONTH,
        projected_month_total: projectedCalls,
        by_kind: byKind,
        counting_since: countingSince,
      },
    };
  }
}
