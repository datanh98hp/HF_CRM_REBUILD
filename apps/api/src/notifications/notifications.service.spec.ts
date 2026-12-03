import { describe, expect, it, jest } from '@jest/globals';
import { NotificationsService } from './notifications.service.js';

describe('NotificationsService', () => {
  it('defaults notification settings to enabled', async () => {
    const prisma = {
      userNotificationSetting: {
        findUnique: jest.fn(async () => null),
      },
    };
    const service = new NotificationsService(prisma as any);

    await expect(service.setting('manager-id')).resolves.toEqual({ enabled: true });
  });

  it('lists only the 10 newest unread notifications', async () => {
    const prisma = {
      userNotification: {
        findMany: jest.fn(async (..._args: unknown[]) => [{
          id: 'notification-id',
          actorId: 'actor-id',
          action: 'customer.updated',
          targetType: 'customer',
          targetId: 'customer-id',
          branchId: 'branch-id',
          title: 'Cập nhật khách hàng',
          body: 'Nhân viên đã cập nhật customer',
          readAt: null,
          createdAt: new Date('2026-12-03T04:00:00.000Z'),
        }]),
      },
    };
    const service = new NotificationsService(prisma as any);

    await service.list('manager-id');

    expect(prisma.userNotification.findMany).toHaveBeenCalledWith({
      where: { recipientId: 'manager-id', readAt: null },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });
  });

  it('publishes to branch manager and parent manager, skipping the actor', async () => {
    const tx: any = {
      userRoleGrant: {
        findMany: jest.fn(async ({ where }: any) => where?.role
          ? []
          : [{ branchId: 'child-branch' }, { branchId: 'unrelated-branch' }]),
      },
      branch: {
        findUnique: jest.fn(async ({ where }: any) => {
          if (where.id === 'unrelated-branch') {
            return { id: 'unrelated-branch', parentId: null, managerUserId: 'unrelated-manager' };
          }
          if (where.id === 'child-branch') {
            return { id: 'child-branch', parentId: 'parent-branch', managerUserId: 'child-manager' };
          }
          if (where.id === 'parent-branch') {
            return { id: 'parent-branch', parentId: null, managerUserId: 'parent-manager' };
          }
          return null;
        }),
      },
      user: {
        findUnique: jest.fn(async () => ({ displayName: 'Tư vấn viên An', username: 'adviser_an' })),
      },
      userNotificationSetting: {
        findMany: jest.fn(async () => [
          { userId: 'child-manager', enabled: true },
          { userId: 'parent-manager', enabled: false },
          { userId: 'unrelated-manager', enabled: true },
        ]),
      },
      userNotification: {
        create: jest.fn(async ({ data }: any) => ({
          id: `notification-${data.recipientId}`,
          actorId: data.actorId,
          recipientId: data.recipientId,
          action: data.action,
          targetType: data.targetType,
          targetId: data.targetId,
          branchId: data.branchId,
          title: data.title,
          body: data.body,
          createdAt: new Date('2026-12-03T04:00:00.000Z'),
        })),
      },
    };
    const service = new NotificationsService({} as any);

    await service.publishFromAudit(tx, {
      actor: { id: 'adviser-an', type: 'STAFF' },
      action: 'customer.status.changed',
      targetType: 'customer',
      targetId: 'customer-id',
      branchId: 'child-branch',
      reason: 'Đã liên hệ khách hàng',
    });

    expect(tx.userNotification.create).toHaveBeenCalledTimes(1);
    expect(tx.userNotification.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        recipientId: 'child-manager',
        actorId: 'adviser-an',
        action: 'customer.status.changed',
        body: 'Tư vấn viên An đã đổi trạng thái customer · Đã liên hệ khách hàng',
      }),
    }));
    expect(tx.userNotification.create).not.toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ recipientId: 'parent-manager' }),
    }));
    expect(tx.userNotification.create).not.toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ recipientId: 'unrelated-manager' }),
    }));
  });

  it('prefers an active branch-scoped manager role over a stale branch manager assignment', async () => {
    const tx: any = {
      userRoleGrant: {
        findMany: jest.fn(async ({ where }: any) =>
          where?.role ? [{ userId: 'role-manager' }] : []),
      },
      branch: {
        findUnique: jest.fn(async () => ({
          id: 'branch-id',
          parentId: null,
          managerUserId: 'stale-manager',
        })),
      },
      user: {
        findUnique: jest.fn(async () => ({ displayName: 'Tư vấn viên An', username: 'adviser_an' })),
      },
      userNotificationSetting: {
        findMany: jest.fn(async () => [{ userId: 'role-manager', enabled: true }]),
      },
      userNotification: {
        create: jest.fn(async ({ data }: any) => ({ id: 'notification-id', ...data })),
      },
    };
    const service = new NotificationsService({} as any);

    await service.publishFromAudit(tx, {
      actor: { id: 'adviser-an', type: 'STAFF' },
      action: 'customer.status.changed',
      targetType: 'customer',
      targetId: 'customer-id',
      branchId: 'branch-id',
    });

    expect(tx.userRoleGrant.findMany).toHaveBeenCalledWith({
      where: {
        branchId: 'branch-id',
        user: { status: 'ACTIVE' },
        role: {
          permissions: {
            some: { permissionKey: 'roles.manage', scope: 'BRANCH' },
          },
        },
      },
      select: { userId: true },
    });
    expect(tx.userNotification.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ recipientId: 'role-manager', action: 'customer.status.changed' }),
    }));
    expect(tx.userNotification.create).not.toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ recipientId: 'stale-manager' }),
    }));
  });

  it('streams only persisted notifications for the requested recipient after the cutoff', async () => {
    const createdAt = new Date('2026-12-03T04:00:00.000Z');
    const prisma = {
      userNotification: {
        findMany: jest.fn(async (..._args: unknown[]) => [{
          id: 'notification-id',
          actorId: 'actor-id',
          action: 'customer.updated',
          targetType: 'customer',
          targetId: 'customer-id',
          branchId: 'branch-id',
          title: 'Cập nhật khách hàng',
          body: 'Nhân viên đã cập nhật customer',
          readAt: null,
          createdAt,
        }]),
      },
    };
    const service = new NotificationsService(prisma as any);
    const cutoff = new Date('2026-12-03T03:59:30.000Z');

    await expect(service.streamItems('manager-id', cutoff)).resolves.toEqual([{
      id: 'notification-id',
      actorId: 'actor-id',
      action: 'customer.updated',
      targetType: 'customer',
      targetId: 'customer-id',
      branchId: 'branch-id',
      title: 'Cập nhật khách hàng',
      body: 'Nhân viên đã cập nhật customer',
      readAt: null,
      createdAt: createdAt.toISOString(),
    }]);
    expect(prisma.userNotification.findMany).toHaveBeenCalledWith({
      where: { recipientId: 'manager-id', createdAt: { gte: cutoff } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: 500,
    });
  });
});
