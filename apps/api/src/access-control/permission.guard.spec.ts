import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { ActorRequest } from '../common/actor-context.js';
import { REQUIRED_PERMISSION } from '../common/auth-metadata.js';
import { AccessControlService } from './access-control.service.js';
import { PermissionGuard } from './permission.guard.js';

describe('PermissionGuard alternative permissions', () => {
  const metadata = { keys: ['webhooks.manage', 'roles.manage'] };
  const actor = { id: 'actor', mustChangePassword: false };
  let guard: PermissionGuard;
  let assertAnyPermission: jest.Mock<(userId: string, permissionKeys: readonly string[], targetBranchId?: string) => Promise<void>>;
  let context: ExecutionContext;

  beforeEach(() => {
    assertAnyPermission = jest.fn(async () => undefined);
    const accessControl = { assertAnyPermission };
    const reflector = {
      getAllAndOverride: (key: string) => key === REQUIRED_PERMISSION ? metadata : undefined,
    } as unknown as Reflector;
    context = {
      getHandler: jest.fn(),
      getClass: jest.fn(),
      switchToHttp: () => ({
        getRequest: () => ({ actor, params: {} }) as ActorRequest,
      }),
    } as unknown as ExecutionContext;
    guard = new PermissionGuard(reflector, accessControl as unknown as AccessControlService);
  });

  it('checks all declared alternatives for the current actor', async () => {
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(assertAnyPermission).toHaveBeenCalledWith(
      actor.id,
      ['webhooks.manage', 'roles.manage'],
      undefined,
    );
  });
});
