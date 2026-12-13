import { Module } from '@nestjs/common';
import { AIAgentController } from './ai-agent.controller.js';
import { AIAgentPersistenceService } from './ai-agent-persistence.service.js';

@Module({
  controllers: [AIAgentController],
  providers: [AIAgentPersistenceService],
  exports: [AIAgentPersistenceService],
})
export class AIAgentModule {}
