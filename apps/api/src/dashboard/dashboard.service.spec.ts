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
    const task = {
      id: 'task-id',
      title: 'Follow up',
      dueAt: new Date('2026-01-01T00:00:00.000Z'),
      plan: { name: 'Plan' },
      assignments: [
        { assignee: { displayName: 'Adviser One' } },
        { assignee: { displayName: 'Adviser Two' } },
      ],
    };
    prisma.task.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([task])
      .mockResolvedValueOnce([task]);

    const summary = await service.getSummary(actor);

    const inProgressWhere = prisma.task.findMany.mock.calls[1][0].where;
    expect(inProgressWhere).toMatchObject({
      deletedAt: null,
      plan: { is: { deletedAt: null } },
      assignments: { some: { status: 'IN_PROGRESS' } },
    });
    expect(inProgressWhere).not.toHaveProperty('createdAt');

    const overdueWhere = prisma.task.findMany.mock.calls[2][0].where;
    expect(overdueWhere).toMatchObject({
      deletedAt: null,
      plan: { is: { deletedAt: null } },
      assignments: { some: { status: { not: 'COMPLETED' } } },
    });
    expect(overdueWhere.dueAt.lt).toBeInstanceOf(Date);
    expect(overdueWhere).not.toHaveProperty('createdAt');
    expect(summary.taskStats.inProgress).toBe(1);
    expect(summary.taskStats.overdue).toBe(1);
    expect(summary.taskStats.inProgressTasks[0].assignees).toEqual(['Adviser One', 'Adviser Two']);
  });

  it('returns a single update timestamp for the task counts', async () => {
    const summary = await service.getSummary(actor);

    expect(summary.taskStats.asOf).toEqual(expect.any(String));
    expect(summary.taskStats).not.toHaveProperty('from');
  });
});
