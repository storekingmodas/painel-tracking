import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../common/guards/auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { TrackingService } from './tracking.service';
import { TrackingIngestService } from './tracking-ingest.service';
import {
  HeatmapAdsQueryDto,
  HeatmapQueryDto,
  HeatmapSettingsDto,
  JourneysQueryDto,
  TrackingBreakdownQueryDto,
  TrackingQueryDto,
  TrackingStatusQueryDto,
} from './dto/tracking-query.dto';

/** Leitura do rastreio, para o painel. Tudo escopado ao dono da área. */
@Controller('tracking')
@UseGuards(AuthGuard)
export class TrackingController {
  constructor(
    private readonly trackingService: TrackingService,
    private readonly ingestService: TrackingIngestService,
  ) {}

  /** Cards, funil e série diária. O funil vem junto porque sai da mesma consulta. */
  @Get('stats')
  getStats(@CurrentUser('id') userId: string, @Query() query: TrackingQueryDto) {
    return this.trackingService.getStats(userId, query.workspace_id, query);
  }

  /** Mesmos dados, só o funil — para quem precisa apenas das etapas. */
  @Get('funnel')
  async getFunnel(@CurrentUser('id') userId: string, @Query() query: TrackingQueryDto) {
    const { funnel } = await this.trackingService.getStats(userId, query.workspace_id, query);
    return funnel;
  }

  /** Quebra por página de entrada, origem ou campanha. */
  @Get('breakdown')
  getBreakdown(@CurrentUser('id') userId: string, @Query() query: TrackingBreakdownQueryDto) {
    return this.trackingService.getBreakdown(userId, query.workspace_id, query.by, query);
  }

  /** Estado do snippet: eventos de hoje e o último recebido. */
  @Get('status')
  getStatus(@CurrentUser('id') userId: string, @Query() query: TrackingStatusQueryDto) {
    return this.trackingService.getStatus(userId, query.workspace_id);
  }

  /** Jornada de cada comprador do período e o crédito de cada criativo. */
  @Get('customer-journeys')
  getCustomerJourneys(@CurrentUser('id') userId: string, @Query() query: JourneysQueryDto) {
    return this.trackingService.getCustomerJourneys(userId, query.workspace_id, query);
  }

  /** O mapa de calor está ligado na área? */
  @Get('heatmap/settings')
  getHeatmapSettings(@CurrentUser('id') userId: string, @Query() query: TrackingStatusQueryDto) {
    return this.trackingService.getHeatmapSettings(userId, query.workspace_id);
  }

  /**
   * Liga ou desliga o mapa. O tracker.js fica até 5 minutos no cache da CDN,
   * então as páginas passam a mandar (ou param) em alguns minutos.
   */
  @Patch('heatmap/settings')
  async setHeatmapSettings(@CurrentUser('id') userId: string, @Body() dto: HeatmapSettingsDto) {
    const result = await this.trackingService.setHeatmapEnabled(userId, dto.workspace_id, dto.enabled);
    this.ingestService.forgetHeatmap(dto.workspace_id);
    return result;
  }

  /** Páginas que têm mapa de calor no período. */
  @Get('heatmap/pages')
  getHeatmapPages(@CurrentUser('id') userId: string, @Query() query: TrackingQueryDto) {
    return this.trackingService.getHeatmapPages(userId, query.workspace_id, query);
  }

  /** Engajamento na página por anúncio. */
  @Get('heatmap/ads')
  getHeatmapAds(@CurrentUser('id') userId: string, @Query() query: HeatmapAdsQueryDto) {
    return this.trackingService.getHeatmapAds(userId, query.workspace_id, query);
  }

  /** Cliques, alcance e atenção de uma página. */
  @Get('heatmap')
  getHeatmap(@CurrentUser('id') userId: string, @Query() query: HeatmapQueryDto) {
    return this.trackingService.getHeatmap(userId, query.workspace_id, query);
  }

  /** Jornada do comprador de uma venda. */
  @Get('journey/:saleId')
  getJourney(
    @CurrentUser('id') userId: string,
    @Param('saleId', new ParseUUIDPipe()) saleId: string,
  ) {
    return this.trackingService.getJourney(userId, saleId);
  }
}
