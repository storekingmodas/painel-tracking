import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { SupabaseService } from '../../shared/services/supabase.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9][a-z0-9-]{0,120}$/;
const CACHE_MS = 60_000;
/** Áreas que o painel cria sozinho; não são nichos (ver lib/systemAreas no front). */
const SYSTEM_AREAS = ['Sem área', 'Testes'];

/**
 * Normaliza o que a página manda: o primeiro pedaço do caminho, em
 * minúsculas, sem barra, parâmetro ou âncora. "Reels-Psiquiatra/" e
 * "reels-psiquiatra?x=1" viram "reels-psiquiatra".
 */
export function normalizeSlug(raw: string | null | undefined): string | null {
  const first = String(raw ?? '')
    .trim()
    .toLowerCase()
    .split(/[?#]/)[0]
    .split('/')
    .filter(Boolean)[0];
  return first && SLUG.test(first) ? first : null;
}

/**
 * A tabela "Pixels e páginas": cada página do site e o nicho (área) dela. O
 * pixel e o token continuam no nicho (workspaces), como sempre — a tela só
 * junta tudo num lugar. É desta tabela que o código do cabeçalho do site
 * pergunta qual nicho é cada página, no lugar do mapa fixo no WPCode.
 */
@Injectable()
export class TrackingPagesService {
  private readonly logger = new Logger(TrackingPagesService.name);
  private readonly cache = new Map<string, { workspaceId: string | null; at: number }>();

  constructor(private readonly supabase: SupabaseService) {}

  /**
   * Nicho da página, para o rastreio. undefined = não deu para consultar
   * (o código do site usa o mapa de reserva); null = página não cadastrada.
   */
  async resolve(site: string, page: string): Promise<string | null | undefined> {
    const slug = normalizeSlug(page);
    if (!UUID.test(site) || !slug) return null;
    const key = `${site.toLowerCase()}|${slug}`;
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.workspaceId;
    try {
      const { data, error } = await this.supabase
        .getClient()
        .from('tracking_pages')
        .select('workspace_id')
        .eq('user_id', site.toLowerCase())
        .eq('slug', slug)
        .maybeSingle();
      if (error) throw new Error(error.message);
      const workspaceId = (data?.workspace_id as string) ?? null;
      this.cache.set(key, { workspaceId, at: Date.now() });
      return workspaceId;
    } catch (err: any) {
      this.logger.warn(`resolve ${slug}: ${err?.message}`);
      return hit ? hit.workspaceId : undefined;
    }
  }

  async list(userId: string) {
    const client = this.supabase.getClient();
    const [{ data: pages, error: pErr }, { data: areas, error: aErr }] = await Promise.all([
      client.from('tracking_pages').select('id, slug, workspace_id, created_at').eq('user_id', userId).order('created_at'),
      client
        .from('workspaces')
        .select('id, name, meta_pixel_id, meta_capi_token, meta_test_event_code, created_at')
        .eq('user_id', userId)
        .order('created_at'),
    ]);
    if (pErr) throw new Error(pErr.message);
    if (aErr) throw new Error(aErr.message);

    const niches = await Promise.all(
      (areas ?? [])
        .filter((a: any) => !SYSTEM_AREAS.includes(a.name))
        .map(async (a: any) => {
          const { data: last } = await client
            .from('capi_events')
            .select('status, created_at, error, event_name')
            .eq('workspace_id', a.id)
            .neq('status', 'pending')
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();
          return {
            id: a.id,
            name: a.name,
            meta_pixel_id: a.meta_pixel_id,
            has_token: !!a.meta_capi_token,
            test_code: a.meta_test_event_code ?? null,
            last_event: last
              ? { status: last.status, at: last.created_at, event: last.event_name, error: last.error ? String(last.error).slice(0, 200) : null }
              : null,
          };
        }),
    );

    return { site: userId, pages: pages ?? [], niches };
  }

  private async assertArea(userId: string, workspaceId: string) {
    const { data } = await this.supabase
      .getClient()
      .from('workspaces')
      .select('id, name')
      .eq('id', workspaceId)
      .eq('user_id', userId)
      .maybeSingle();
    if (!data) throw new BadRequestException('Nicho invalido');
    if (SYSTEM_AREAS.includes(data.name)) throw new BadRequestException('Escolha um nicho, nao uma area do sistema');
  }

  async create(userId: string, body: { slug?: string; workspace_id?: string }) {
    const slug = normalizeSlug(body.slug);
    if (!slug) throw new BadRequestException('Endereco da pagina invalido. Use o que vem depois do dominio, ex.: reels-psiquiatra');
    if (!body.workspace_id || !UUID.test(body.workspace_id)) throw new BadRequestException('Escolha o nicho');
    await this.assertArea(userId, body.workspace_id);
    const { data, error } = await this.supabase
      .getClient()
      .from('tracking_pages')
      .insert({ user_id: userId, slug, workspace_id: body.workspace_id })
      .select('id, slug, workspace_id, created_at')
      .single();
    if (error) {
      if (/duplicate|unique/i.test(error.message)) throw new BadRequestException(`A pagina "${slug}" ja esta cadastrada`);
      throw new Error(error.message);
    }
    this.cache.clear();
    return data;
  }

  async update(userId: string, id: string, body: { slug?: string; workspace_id?: string }) {
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (body.slug !== undefined) {
      const slug = normalizeSlug(body.slug);
      if (!slug) throw new BadRequestException('Endereco da pagina invalido');
      patch.slug = slug;
    }
    if (body.workspace_id !== undefined) {
      if (!UUID.test(body.workspace_id)) throw new BadRequestException('Escolha o nicho');
      await this.assertArea(userId, body.workspace_id);
      patch.workspace_id = body.workspace_id;
    }
    const { data, error } = await this.supabase
      .getClient()
      .from('tracking_pages')
      .update(patch)
      .eq('id', id)
      .eq('user_id', userId)
      .select('id, slug, workspace_id, created_at')
      .maybeSingle();
    if (error) {
      if (/duplicate|unique/i.test(error.message)) throw new BadRequestException('Essa pagina ja esta cadastrada');
      throw new Error(error.message);
    }
    if (!data) throw new NotFoundException('Pagina nao encontrada');
    this.cache.clear();
    return data;
  }

  async remove(userId: string, id: string) {
    const { error } = await this.supabase.getClient().from('tracking_pages').delete().eq('id', id).eq('user_id', userId);
    if (error) throw new Error(error.message);
    this.cache.clear();
    return { ok: true };
  }
}
