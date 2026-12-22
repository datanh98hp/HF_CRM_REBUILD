import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { AccessScope } from '../generated/prisma/client.js';
import { DashboardService } from './dashboard.service.js';

describe('DashboardService task statistics', () => {
  const actor = { id: 'staff-id', type: 'STAFF' as const };
  let prisma: any;
  let access: any;
  let service: DashboardService;

  beforeEach(() => {
    prisma = {
      customerStatusHistory: { count: jest.fn(async () => 0) },
      loanContract: { count: jest.fn(async () => 0) },
      loanRequest: { count: jest.fn(async () => 0) },
      customer: { groupBy: jest.fn(async () => []) },
      task: {
        findMany: jest.fn(async () => []),
        count: jest.fn(async () => 0),
      },
      customerStatusDefinition: { findMany: jest.fn(async () => []) },
    };
    access = {
      effectivePermissions: jest.fn(async () => ({
        permissions: [{ key: 'tasks.read', scopes: [AccessScope.ALL] }],
      })),
    };
    service = new DashboardService(prisma, access);
  });

  it('counts unique in-progress and overdue tasks across all creation dates', async () => {
    await service.getSummary(actor);

    expect(prisma.task.count).toHaveBeenNthCalledWith(1, {
      where: {
        deletedAt: null,
        plan: { is: { deletedAt: null } },
        assignments: { some: { status: 'IN_PROGRESS' } },
      },
    });

    const overdueWhere = prisma.task.count.mock.calls[1][0].where;
    expect(overdueWhere).toMatchObject({
      deletedAt: null,
      plan: { is: { deletedAt: null } },
      assignments: { some: { status: { not: 'COMPLETED' } } },
    });
    expect(overdueWhere.dueAt.lt).toBeInstanceOf(Date);
    expect(overdueWhere).not.toHaveProperty('createdAt');
  });

  it('returns a single update timestamp for the task counts', async () => {
    const summary = await service.getSummary(actor);

    expect(summary.taskStats.asOf).toEqual(expect.any(String));
    expect(summary.taskStats).not.toHaveProperty('from');
  });
});
