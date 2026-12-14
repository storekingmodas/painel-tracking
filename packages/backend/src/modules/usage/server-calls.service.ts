import { Injectable, Logger } from '@nestjs/common';
import { waitUntil } from '@vercel/functions';
import { SupabaseService } from '../../shared/services/supabase.service';

export type ServerCallKind = 'tracking' | 'webhooks' | 'painel';

/** Pausa depois que o banco nao tem a funcao (migration nao rodou). */
const MISSING_FUNCTION_BACKOFF_MS = 10 * 60 * 1000;

/**
 * Conta as chamadas a funcao da Vercel, sem token nem variavel de ambiente.
 *
 * Toda requisicao da API passa por uma unica funcao (api/index.ts), e cada
 * uma e uma "invocacao" no limite da Vercel. O hook em bootstrap.ts chama
 * record() para cada requisicao.
 *
 * Para nao dobrar as escritas no banco em pico (o rastreio da pagina e o
 * caminho mais quente), as chamadas se juntam em memoria e vao num lote so:
 * enquanto um lote esta sendo gravado, as que chegam esperam o proximo. Com
 * pouco trafego, cada chamada grava sozinha; com muito, uma escrita leva
 * dezenas. Se a instancia morrer com algo no lote, essas chamadas se perdem:
 * por isso o numero fica um pouco abaixo do oficial.
 */
@Injectable()
export class ServerCallsService {
  private readonly logger = new Logger(ServerCallsService.name);
  private readonly pending = new Map<string, number>();
  private flushing: Promise<void> | null = null;
  private pausedUntil = 0;

  constructor(private readonly supabase: SupabaseService) {}

  static classify(url: string): ServerCallKind {
    const path = (url || '').split('?')[0].replace(/^\/api(?=\/|$)/, '');
    if (path === '/t' || path.startsWith('/t/')) return 'tracking';
    if (path === '/webhooks' || path.startsWith('/webhooks/')) return 'webhooks';
    return 'painel';
  }

  record(url: string, now = new Date()): void {
    if (Date.now() < this.pausedUntil) return;

    const day = now.toISOString().slice(0, 10); // UTC, como o mes da Vercel
    const key = `${day}|${ServerCallsService.classify(url)}`;
    this.pending.set(key, (this.pending.get(key) ?? 0) + 1);
    this.kick();
  }

  /** Para testes: espera o lote em andamento. */
  async drain(): Promise<void> {
    while (this.flushing) await this.flushing;
  }

  private kick(): void {
    if (this.flushing) return;
    this.flushing = this.flushLoop().finally(() => {
      this.flushing = null;
    });
    // Na Vercel a funcao congela ao responder; waitUntil a mantem viva ate gravar.
    if (process.env.VERCEL) waitUntil(this.flushing);
  }

  private async flushLoop(): Promise<void> {
    while (this.pending.size > 0) {
      const rows = [...this.pending.entries()].map(([key, calls]) => {
        const [day, kind] = key.split('|');
        return { day, kind, calls };
      });
      this.pending.clear();

      try {
        const { error } = await this.supabase.getClient().rpc('record_server_calls', { p_rows: rows });
        if (error) {
          if (error.code === 'PGRST202') {
            this.pausedUntil = Date.now() + MISSING_FUNCTION_BACKOFF_MS;
            this.logger.warn('record_server_calls nao existe: rode a migration 20261214120000_uso_e_limites.sql.');
            this.pending.clear();
            return;
          }
          this.logger.warn(`Falha ao gravar contagem de chamadas: ${error.message}`);
        }
      } catch (err) {
        this.logger.warn(`Falha ao gravar contagem de chamadas: ${err instanceof Error ? err.message : err}`);
      }
    }
  }
}
