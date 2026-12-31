import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { AccessScope } from '../generated/prisma/client.js';
import { AccessControlService } from './access-control.service.js';

describe('AccessControlService resource scopes', () => {
  const userId = 'actor';
  const branchId = 'branch-parent';
  const childId = 'branch-child';
  let grants: any[];
  let prisma: any;
  let service: AccessControlService;

  beforeEach(() => {
    grants = [];
    prisma = {
      userRoleGrant: { findMany: jest.fn(async () => grants) },
      branch: { findUnique: jest.fn(async ({ where }: any) => where.id === childId ? { parentId: branchId } : null) },
    };
    service = new AccessControlService(prisma);
  });

  const grant = (scope: AccessScope, grantBranchId: string | null = null) => [{
    branchId: grantBranchId,
    role: { permissions: [{ permissionKey: 'customers.read', scope }] },
  }];

  it('applies OWN and ASSIGNED to the corresponding identity field', async () => {
    grants = grant(AccessScope.OWN);
    await expect(service.hasResourceAccess(userId, 'customers.read', undefined, { ownerId: userId })).resolves.toBe(true);
    await expect(service.hasResourceAccess(userId, 'customers.read', undefined, { ownerId: 'other' })).resolves.toBe(false);
    grants = grant(AccessScope.ASSIGNED);
    await expect(service.hasResourceAccess(userId, 'customers.read', undefined, { assigneeId: userId })).resolves.toBe(true);
    await expect(service.hasResourceAccess(userId, 'customers.read', undefined, { assigneeId: 'other' })).resolves.toBe(false);
  });

  it('allows assigned resources outside the role grant branch', async () => {
    grants = grant(AccessScope.ASSIGNED, branchId);

    await expect(service.hasResourceAccess(userId, 'customers.read', undefined, {
      assigneeId: userId,
      branchId: 'outside',
    })).resolves.toBe(true);
    await expect(service.hasResourceAccess(userId, 'customers.read', undefined, {
      assigneeId: 'other',
      branchId: 'outside',
    })).resolves.toBe(false);
  });

  it('restricts branch grants to the branch and its descendants', async () => {
    grants = grant(AccessScope.BRANCH, branchId);
    await expect(service.hasResourceAccess(userId, 'customers.read', undefined, { branchId: childId })).resolves.toBe(true);
    await expect(service.hasResourceAccess(userId, 'customers.read', undefined, { branchId: 'outside' })).resolves.toBe(false);
    await expect(service.hasResourceAccess(userId, 'customers.read', undefined, {})).resolves.toBe(false);
  });

  it('does not let a branch-bound ALL grant become global', async () => {
    grants = grant(AccessScope.ALL, branchId);
    await expect(service.hasResourceAccess(userId, 'customers.read', undefined, { branchId: childId })).resolves.toBe(false);
    grants = grant(AccessScope.ALL);
    await expect(service.hasResourceAccess(userId, 'customers.read', undefined, { branchId: 'outside' })).resolves.toBe(true);
  });

  it('does not inherit permissions removed from MANAGE defaults', async () => {
    grants = [
      {
        branchId,
        role: { key: 'MANAGE', permissions: [] },
      },
      {
        branchId,
        role: {
          key: 'CUSTOM_MANAGE_KA',
          permissions: [{ permissionKey: 'customers.read', scope: AccessScope.BRANCH }],
        },
      },
    ];

    for (const permission of [
      'tasks.read',
      'plans.read',
      'reports.read',
      'users.read',
      'branches.read',
      'roles.read',
      'audit.read',
      'loan-products.manage',
    ]) {
      await expect(service.hasPermission(userId, permission, AccessScope.BRANCH, branchId)).resolves.toBe(false);
    }

    grants[1].role.permissions.push({
      permissionKey: 'loan-products.manage',
      scope: AccessScope.BRANCH,
    });
    await expect(service.hasPermission(userId, 'loan-products.manage', AccessScope.BRANCH, branchId)).resolves.toBe(true);
  });

  it('allows any explicitly requested permission and denies when none are granted', async () => {
    grants = [{
      branchId: null,
      role: { permissions: [{ permissionKey: 'roles.manage', scope: AccessScope.ALL }] },
    }];

    await expect(service.assertAnyPermission(userId, ['webhooks.manage', 'roles.manage'])).resolves.toBeUndefined();

    grants = [];
    await expect(service.assertAnyPermission(userId, ['webhooks.manage', 'roles.manage']))
      .rejects.toMatchObject({ response: { code: 'PERMISSION_DENIED' } });
  });
});
