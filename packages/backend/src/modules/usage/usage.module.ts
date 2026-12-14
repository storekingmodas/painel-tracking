import { Module } from '@nestjs/common';
import { UsageController } from './usage.controller';
import { UsageService } from './usage.service';
import { ServerCallsService } from './server-calls.service';

@Module({
  controllers: [UsageController],
  providers: [UsageService, ServerCallsService],
  exports: [ServerCallsService],
})
export class UsageModule {}
