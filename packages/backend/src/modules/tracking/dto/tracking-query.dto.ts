import { IsBoolean, IsIn, IsOptional, IsString, IsUrl, IsUUID, MaxLength } from 'class-validator';

export class TrackingQueryDto {
  @IsUUID()
  workspace_id!: string;

  @IsOptional()
  @IsString()
  from?: string;

  @IsOptional()
  @IsString()
  to?: string;

  /** `'all'` para "todo período", como no Dashboard. */
  @IsOptional()
  @IsString()
  period?: string;
}

export class TrackingBreakdownQueryDto extends TrackingQueryDto {
  @IsIn(['page', 'source', 'campaign'])
  by!: 'page' | 'source' | 'campaign';
}

export class TrackingStatusQueryDto {
  @IsUUID()
  workspace_id!: string;
}

/** Jornada do cliente: sem workspace_id = "Todos os nichos". */
export class JourneysQueryDto {
  @IsOptional()
  @IsUUID()
  workspace_id?: string;

  @IsOptional()
  @IsString()
  from?: string;

  @IsOptional()
  @IsString()
  to?: string;

  @IsOptional()
  @IsString()
  period?: string;
}

/** Mapa de uma página: a URL (sem query), o aparelho e, se quiser, um anúncio. */
export class HeatmapQueryDto extends TrackingQueryDto {
  @IsUrl({ require_tld: false, require_protocol: true })
  @MaxLength(1000)
  url!: string;

  @IsIn(['mobile', 'desktop'])
  device!: 'mobile' | 'desktop';

  @IsOptional()
  @IsString()
  @MaxLength(300)
  ad_key?: string;
}

/** Engajamento por anúncio, de todas as páginas ou de uma. */
export class HeatmapAdsQueryDto extends TrackingQueryDto {
  @IsOptional()
  @IsUrl({ require_tld: false, require_protocol: true })
  @MaxLength(1000)
  url?: string;
}

export class HeatmapSettingsDto {
  @IsUUID()
  workspace_id!: string;

  @IsBoolean()
  enabled!: boolean;
}
