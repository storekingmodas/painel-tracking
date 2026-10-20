import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../../common/guards/auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { TrackingPagesService } from './tracking-pages.service';

/** Tela "Pixels e páginas": cada página do site e o nicho dela. */
@Controller('tracking-pages')
@UseGuards(AuthGuard)
export class TrackingPagesController {
  constructor(private readonly pages: TrackingPagesService) {}

  @Get()
  list(@CurrentUser('id') userId: string) {
    return this.pages.list(userId);
  }

  @Post()
  create(@CurrentUser('id') userId: string, @Body() body: any) {
    return this.pages.create(userId, { slug: body?.slug, workspace_id: body?.workspace_id });
  }

  @Patch(':id')
  update(@CurrentUser('id') userId: string, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: any) {
    return this.pages.update(userId, id, { slug: body?.slug, workspace_id: body?.workspace_id });
  }

  @Delete(':id')
  remove(@CurrentUser('id') userId: string, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.pages.remove(userId, id);
  }
}
