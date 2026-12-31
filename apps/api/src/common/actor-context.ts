import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export type ActorType = 'STAFF';

export interface ActorContext {
  id: string;
  type: ActorType;
  sessionId?: string;
  mustChangePassword?: boolean;
}

export interface ActorRequest {
  actor?: ActorContext;
  headers: Record<string, string | string[] | undefined>;
  params: Record<string, string | undefined>;
  body?: unknown;
  rawBody?: Buffer;
  ip?: string;
}

export const CurrentActor = createParamDecorator(
  (_data: unknown, context: ExecutionContext): ActorContext | undefined =>
    context.switchToHttp().getRequest<ActorRequest>().actor,
);
