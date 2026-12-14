import { Controller, Get, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../common/guards/auth.guard';
import { UsageService } from './usage.service';

/** Aba "Uso e Limites": consumo da instalacao. O painel e de uma usuaria so,
 *  entao basta estar logada (o papel admin nao e garantido nesta instalacao). */
@Controller('usage')
@UseGuards(AuthGuard)
export class UsageController {
  constructor(private readonly usage: UsageService) {}

  @Get()
  getUsage() {
    return this.usage.getUsage();
  }
}
