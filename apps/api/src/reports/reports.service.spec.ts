import { describe, expect, it, jest } from '@jest/globals';
import { AccessScope, TaskStatus, TaskVerificationStatus } from '../generated/prisma/client.js';
import type { PrismaService } from '../database/prisma.service.js';
import {
  ReportsService,
  assignmentAt,
  createStatusRows,
  disbursementWithinScope,
  getReportPeriodBounds,
  reportEmployeeOptions,
  resolveReportSelection,
} from './reports.service.js';
import { ReportPeriod, ReportType } from './reports.dto.js';

describe('ReportsService customer metrics', () => {
  it('counts every status change in the selected period and authorized customer scope', async () => {
    const statusChanges = jest.fn(async (..._args: unknown[]) => [
      { toStatus: 'CONTACTED', _count: { _all: 2 } },
      { toStatus: 'QUALIFIED', _count: { _all: 1 } },
    ]);
    const prisma = {
      userRoleGrant: {
        findMany: jest.fn()
          .mockImplementationOnce(async () => [{
            branchId: 'branch-a',
            role: { permissions: [{ scope: AccessScope.BRANCH }] },
          }])
          .mockImplementationOnce(async () => [{
            branchId: 'branch-a',
            user: { id: 'adviser-a', displayName: 'Tư vấn A' },
          }]),
      },
      branch: {
        findMany: jest.fn(async () => [
          { id: 'branch-a', name: 'Chi nhánh A', parentId: null },
        ]),
      },
      customer: { findMany: jest.fn(async () => []) },
      customerStatusDefinition: {
        findMany: jest.fn(async () => [
          { code: 'CONTACTED', name: 'Đã liên hệ' },
          { code: 'QUALIFIED', name: 'Đủ điều kiện' },
        ]),
      },
      customerStatusHistory: { groupBy: statusChanges, findMany: jest.fn(async () => []) },
    } as unknown as PrismaService;
    const service = new ReportsService(prisma);

    const report = await service.getReport(
      { id: 'manager-a', type: 'STAFF' },
      ReportType.CUSTOMERS,
      { period: ReportPeriod.MONTH, offset: 0 },
    );

    expect(report.metrics.find(({ key }) => key === 'consultations')).toMatchObject({
      label: 'Lượt tư vấn',
      value: 3,
      detail: 'Cập nhật trạng thái trong kỳ',
    });
    expect(report.statuses).toEqual(expect.arrayContaining([
      { key: 'CONTACTED', label: 'Đã liên hệ', count: 2, percentage: 66.67 },
      { key: 'QUALIFIED', label: 'Đủ điều kiện', count: 1, percentage: 33.33 },
    ]));
    expect(statusChanges).toHaveBeenCalledWith({
      by: ['toStatus'],
      where: {
        createdAt: {
          gte: new Date(report.period.start),
          lt: new Date(report.period.endExclusive),
        },
        customer: {
          is: {
            AND: [{ OR: [{ branchId: { in: ['branch-a'] } }] }, { deletedAt: null }],
          },
        },
      },
      _count: { _all: true },
    });
  });

  it('limits self-scoped status change counts to updates made by the current user', async () => {
    const statusChanges = jest.fn(async (..._args: unknown[]) => [
      { toStatus: 'CONTACTED', _count: { _all: 1 } },
    ]);
    const prisma = {
      userRoleGrant: {
        findMany: jest.fn(async () => [{
          branchId: null,
          role: { permissions: [{ scope: AccessScope.ASSIGNED }] },
        }]),
      },
      user: {
        findUniqueOrThrow: jest.fn(async () => ({
          id: 'adviser-a',
          displayName: 'Tư vấn A',
        })),
      },
      customer: { findMany: jest.fn(async () => []) },
      customerStatusDefinition: { findMany: jest.fn(async () => []) },
      customerStatusHistory: { groupBy: statusChanges, findMany: jest.fn(async () => []) },
    } as unknown as PrismaService;
    const service = new ReportsService(prisma);

    const report = await service.getReport(
      { id: 'adviser-a', type: 'STAFF' },
      ReportType.CUSTOMERS,
      { period: ReportPeriod.MONTH, offset: 0 },
    );

    expect(report.metrics.find(({ key }) => key === 'consultations')).toMatchObject({
      value: 1,
      detail: 'Do bạn cập nhật trong kỳ',
    });
    expect(statusChanges).toHaveBeenCalledWith({
      by: ['toStatus'],
      where: {
        createdAt: {
          gte: new Date(report.period.start),
          lt: new Date(report.period.endExclusive),
        },
        customer: {
          is: {
            AND: [{
              OR: [{
                assignments: {
                  some: { adviserId: 'adviser-a', endedAt: null },
                },
              }],
            }, { deletedAt: null }],
          },
        },
        changedById: 'adviser-a',
      },
      _count: { _all: true },
    });
  });
});

describe('ReportsService chart series', () => {
  const bounds = getReportPeriodBounds(ReportPeriod.MONTH, 0);
  const firstBucket = new Date(bounds.start.getTime() + 2 * 24 * 60 * 60 * 1000);
  const secondBucket = new Date(bounds.start.getTime() + 9 * 24 * 60 * 60 * 1000);

  function globalScopeMocks() {
    return {
      userRoleGrant: {
        findMany: jest.fn()
          .mockImplementationOnce(async () => [{
            branchId: null,
            role: { permissions: [{ scope: AccessScope.ALL }] },
          }])
          .mockImplementationOnce(async () => []),
      },
      branch: {
        findMany: jest.fn(async () => [
          { id: 'branch-a', name: 'Chi nhánh A', parentId: null },
        ]),
      },
    };
  }

  it('returns customer, consultation, and converted trend counts with separate series', async () => {
    const prisma = {
      ...globalScopeMocks(),
      customer: {
        findMany: jest.fn(async () => [
          { id: 'customer-a', branchId: 'branch-a', status: 'CONTACTED', createdAt: firstBucket },
          { id: 'customer-b', branchId: 'branch-a', status: 'CONVERTED', createdAt: secondBucket },
          { id: 'customer-c', branchId: 'branch-a', status: 'CONVERTED', createdAt: secondBucket },
        ]),
      },
      customerStatusDefinition: {
        findMany: jest.fn(async () => [
          { code: 'CONTACTED', name: 'Đã liên hệ' },
          { code: 'CONVERTED', name: 'Đã chuyển đổi' },
        ]),
      },
      customerStatusHistory: {
        groupBy: jest.fn(async () => [
          { toStatus: 'CONTACTED', _count: { _all: 1 } },
          { toStatus: 'CONVERTED', _count: { _all: 1 } },
        ]),
        findMany: jest.fn(async () => [
          { id: 'history-a', toStatus: 'CONTACTED', createdAt: firstBucket },
          { id: 'history-b', toStatus: 'CONVERTED', createdAt: secondBucket },
        ]),
      },
    } as unknown as PrismaService;

    const report = await new ReportsService(prisma).getReport(
      { id: 'admin-a', type: 'STAFF' },
      ReportType.CUSTOMERS,
      { period: ReportPeriod.MONTH, offset: 0 },
    );

    expect(report.trendSeries).toEqual([
      { id: 'new', label: 'Khách hàng mới', values: [1, 2, 0, 0, 0] },
      { id: 'consultations', label: 'Lượt tư vấn', values: [1, 1, 0, 0, 0] },
      { id: 'converted', label: 'Đã chuyển đổi', values: [0, 2, 0, 0, 0] },
    ]);
  });

  it('builds cumulative plan totals and status counts alongside per-bucket creation counts', async () => {
    const historicalPlan = {
      id: 'plan-historic', status: 'ACTIVE', createdAt: new Date(bounds.start.getTime() - 24 * 60 * 60 * 1000),
    };
    const plans = [
      {
        id: 'plan-a', name: 'Kế hoạch A', status: 'ACTIVE', periodStart: bounds.start,
        periodEnd: bounds.endExclusive, createdAt: firstBucket, branches: [{ branch: { name: 'Chi nhánh A' } }],
      },
      {
        id: 'plan-b', name: 'Kế hoạch B', status: 'PENDING_APPROVAL', periodStart: bounds.start,
        periodEnd: bounds.endExclusive, createdAt: secondBucket, branches: [{ branch: { name: 'Chi nhánh A' } }],
      },
      {
        id: 'plan-c', name: 'Kế hoạch C', status: 'DRAFT', periodStart: bounds.start,
        periodEnd: bounds.endExclusive, createdAt: secondBucket, branches: [{ branch: { name: 'Chi nhánh A' } }],
      },
    ];
    const prisma = {
      ...globalScopeMocks(),
      plan: {
        findMany: jest.fn()
          .mockImplementationOnce(async () => plans)
          .mockImplementationOnce(async () => [historicalPlan, ...plans])
          .mockImplementationOnce(async () => plans),
      },
    } as unknown as PrismaService;

    const report = await new ReportsService(prisma).getReport(
      { id: 'admin-a', type: 'STAFF' },
      ReportType.PLANS,
      { period: ReportPeriod.MONTH, offset: 0 },
    );

    expect(report.trendSeries).toEqual([
      { id: 'total', label: 'Tổng kế hoạch lũy kế', values: [2, 4, 4, 4, 4] },
      { id: 'active', label: 'Đang thực hiện lũy kế', values: [2, 2, 2, 2, 2] },
      { id: 'created', label: 'Kế hoạch tạo mới', values: [1, 2, 0, 0, 0] },
      { id: 'pending', label: 'Chờ duyệt lũy kế', values: [0, 1, 1, 1, 1] },
    ]);
  });

  it('reports latest pending task verification and preserves branch/adviser scope', async () => {
    const tasks = [
      {
        id: 'task-a',
        title: 'Công việc A',
        status: TaskStatus.TODO,
        createdAt: firstBucket,
        dueAt: null,
        plan: { name: 'Kế hoạch A' },
        branch: { name: 'Chi nhánh A' },
        assignments: [{ results: [{ verification: { status: TaskVerificationStatus.VERIFIED } }] }],
      },
      {
        id: 'task-b',
        title: 'Công việc B',
        status: TaskStatus.IN_PROGRESS,
        createdAt: secondBucket,
        dueAt: null,
        plan: { name: 'Kế hoạch A' },
        branch: { name: 'Chi nhánh A' },
        assignments: [{ results: [{ verification: { status: TaskVerificationStatus.PENDING_VERIFICATION } }] }],
      },
      {
        id: 'task-c',
        title: 'Công việc C',
        status: TaskStatus.COMPLETED,
        createdAt: secondBucket,
        dueAt: null,
        plan: { name: 'Kế hoạch A' },
        branch: { name: 'Chi nhánh A' },
        assignments: [{ results: [] }],
      },
    ];
    const historicalTask = {
      ...tasks[2],
      id: 'task-historic',
      status: TaskStatus.COMPLETED,
      createdAt: new Date(bounds.start.getTime() - 24 * 60 * 60 * 1000),
    };
    const taskFindMany = jest.fn()
      .mockImplementationOnce(async (..._args: unknown[]) => tasks)
      .mockImplementationOnce(async (..._args: unknown[]) => [historicalTask, ...tasks])
      .mockImplementationOnce(async (..._args: unknown[]) => tasks);
    const prisma = {
      userRoleGrant: {
        findMany: jest.fn()
          .mockImplementationOnce(async () => [{
            branchId: 'branch-a',
            role: { permissions: [{ scope: AccessScope.BRANCH }] },
          }])
          .mockImplementationOnce(async () => [{
            branchId: 'branch-a',
            user: { id: 'adviser-a', displayName: 'Tư vấn A' },
          }]),
      },
      branch: {
        findMany: jest.fn(async () => [
          { id: 'branch-a', name: 'Chi nhánh A', parentId: null },
        ]),
      },
      task: { findMany: taskFindMany },
    } as unknown as PrismaService;

    const report = await new ReportsService(prisma).getReport(
      { id: 'manager-a', type: 'STAFF' },
      ReportType.TASKS,
      { period: ReportPeriod.MONTH, offset: 0, branchId: 'branch-a', adviserId: 'adviser-a' },
    );

    expect(report.metrics.find(({ key }) => key === 'pending-verification')?.value).toBe(1);
    expect(report.trendSeries).toEqual([
      { id: 'total', label: 'Tổng công việc lũy kế', values: [2, 4, 4, 4, 4] },
      { id: 'in-progress', label: 'Đang thực hiện lũy kế', values: [0, 1, 1, 1, 1] },
      { id: 'created', label: 'Công việc tạo mới', values: [1, 2, 0, 0, 0] },
      { id: 'pending-verification', label: 'Chờ xác nhận kết quả lũy kế', values: [0, 1, 1, 1, 1] },
      { id: 'completed', label: 'Hoàn thành lũy kế', values: [1, 2, 2, 2, 2] },
    ]);
    expect(taskFindMany.mock.calls[0]?.[0]).toMatchObject({
      where: {
        AND: expect.arrayContaining([
          {
            AND: expect.arrayContaining([
              { OR: [{ branchId: { in: ['branch-a'] } }] },
              { branchId: 'branch-a' },
              { assignments: { some: { assigneeId: 'adviser-a' } } },
              { deletedAt: null },
              { plan: { is: { deletedAt: null } } },
            ]),
          },
        ]),
      },
      select: {
        assignments: {
          select: {
            results: {
              orderBy: { revision: 'desc' },
              take: 1,
            },
          },
        },
      },
    });
  });
});

describe('createStatusRows', () => {
  const labels = {
    DRAFT: 'Bản nháp',
    PENDING_APPROVAL: 'Chờ duyệt',
    ACTIVE: 'Đang thực hiện',
    REJECTED: 'Bị từ chối',
    ARCHIVED: 'Đã lưu trữ',
  };

  it('includes every labeled status with zero counts when the period has no plans', () => {
    const statuses = createStatusRows(new Map(), labels, 0, true);

    expect(statuses).toHaveLength(5);
    expect(statuses).toEqual(expect.arrayContaining(
      Object.entries(labels).map(([key, label]) => ({ key, label, count: 0, percentage: 0 })),
    ));
  });

  it('preserves counts and percentages while adding labeled statuses that have no plans', () => {
    const statuses = createStatusRows(new Map([['ACTIVE', 2]]), labels, 2, true);
    const statusByKey = new Map(statuses.map((status) => [status.key, status]));

    expect(statuses).toHaveLength(5);
    expect(statusByKey.get('ACTIVE')).toEqual({
      key: 'ACTIVE',
      label: 'Đang thực hiện',
      count: 2,
      percentage: 100,
    });
    expect([...statusByKey.entries()]
      .filter(([key]) => key !== 'ACTIVE')
      .every(([, status]) => status.count === 0 && status.percentage === 0)).toBe(true);
  });

  it('does not add empty statuses unless the report opts in', () => {
    expect(createStatusRows(new Map([['ACTIVE', 2]]), labels, 2)).toHaveLength(1);
  });

  it('includes all loan contract statuses when none occurred in the report period', () => {
    const loanStatuses = {
      PENDING_REVIEW: 'Chờ duyệt',
      APPROVED: 'Đã duyệt',
      AWAITING_CUSTOMER_CONFIRMATION: 'Chờ quản lý hoàn tất',
      COMPLETED: 'Hoàn tất',
      REJECTED: 'Từ chối',
      CANCELLED: 'Đã hủy',
    };
    const statuses = createStatusRows(new Map(), loanStatuses, 0, true);

    expect(statuses).toHaveLength(6);
    expect(statuses).toEqual(expect.arrayContaining(
      Object.entries(loanStatuses).map(([key, label]) => ({ key, label, count: 0, percentage: 0 })),
    ));
  });

  it('includes configured customer statuses with zero counts when none occurred in the report period', () => {
    const customerStatuses = {
      NEW: 'Mới',
      CONTACTED: 'Đã liên hệ',
      QUALIFIED: 'Tiềm năng',
      IN_PROGRESS: 'Đang xử lý',
      CONVERTED: 'Đã chuyển đổi',
      CUSTOM_STATUS: 'Trạng thái tùy chỉnh',
    };
    const statuses = createStatusRows(new Map(), customerStatuses, 0, true);

    expect(statuses).toHaveLength(6);
    expect(statuses).toEqual(expect.arrayContaining(
      Object.entries(customerStatuses).map(([key, label]) => ({ key, label, count: 0, percentage: 0 })),
    ));
  });
});

describe('getReportPeriodBounds', () => {
  const now = new Date('2026-11-25T04:20:00.000Z');

  it('uses Asia/Ho_Chi_Minh midnight and an exclusive end for a day', () => {
    const bounds = getReportPeriodBounds(ReportPeriod.DAY, -1, now);
    expect(bounds.start.toISOString()).toBe('2026-11-23T17:00:00.000Z');
    expect(bounds.endExclusive.toISOString()).toBe('2026-11-24T17:00:00.000Z');
  });

  describe('report access filters', () => {
    const branches = [{ id: 'branch-a', name: 'Chi nhánh A' }];
    const advisers = [{ id: 'adviser-a', name: 'Tư vấn A' }];

    it('rejects branch and adviser selections outside the actor option lists', () => {
      expect(() => resolveReportSelection({ branchId: 'branch-b' }, branches, advisers))
        .toThrow(expect.objectContaining({ response: { code: 'REPORT_BRANCH_SCOPE_DENIED' } }));
      expect(() => resolveReportSelection({ adviserId: 'adviser-b' }, branches, advisers))
        .toThrow(expect.objectContaining({ response: { code: 'REPORT_ADVISER_SCOPE_DENIED' } }));
    });

    it('accepts only selections within the authorized options', () => {
      expect(resolveReportSelection({ branchId: 'branch-a', adviserId: 'adviser-a' }, branches, advisers))
        .toEqual({ branchId: 'branch-a', adviserId: 'adviser-a' });
    });

    it('allows a selected contract creator as fallback only when the customer has no active primary adviser', () => {
      const service = new ReportsService({} as PrismaService);
      const where = (service as any).contractScope(
        { id: 'manager-a', type: 'STAFF' },
        {
          all: true,
          branchIds: [],
          ownAll: false,
          ownBranchIds: [],
          assignedAll: false,
          assignedBranchIds: [],
        },
        { adviserId: 'adviser-a' },
      );

      expect(where).toEqual({
        AND: [{
          OR: [
            {
              customer: {
                assignments: {
                  some: { adviserId: 'adviser-a', isPrimary: true, endedAt: null },
                },
              },
            },
            {
              createdById: 'adviser-a',
              customer: { assignments: { none: { isPrimary: true, endedAt: null } } },
            },
          ],
        }],
      });
    });
  });

  it('keeps a pending contract in the created-in-period metric and adviser totals', async () => {
    const bounds = getReportPeriodBounds(ReportPeriod.MONTH, 0);
    const pendingContract = {
      id: 'contract-a',
      branchId: 'branch-a',
      status: 'PENDING_REVIEW',
      createdAt: new Date(bounds.start.getTime() + 24 * 60 * 60 * 1000),
      createdById: 'adviser-a',
      createdBy: { id: 'adviser-a', displayName: 'Người tạo HĐ' },
      customer: { assignments: [] },
    };
    const prisma = {
      userRoleGrant: {
        findMany: jest.fn()
          .mockImplementationOnce(async () => [{
            branchId: 'branch-a',
            role: { permissions: [{ scope: AccessScope.BRANCH }] },
          }])
          .mockImplementationOnce(async () => [{
            branchId: 'branch-a',
            user: { id: 'adviser-a', displayName: 'Tư vấn A' },
          }]),
      },
      branch: {
        findMany: jest.fn()
          .mockImplementationOnce(async () => [{ id: 'branch-a', name: 'Chi nhánh A', parentId: null }])
          .mockImplementationOnce(async () => [{ id: 'branch-a', name: 'Chi nhánh A' }]),
      },
      loanContract: {
        findMany: jest.fn()
          .mockImplementationOnce(async () => [pendingContract])
          .mockImplementationOnce(async () => []),
      },
      loanContractDisbursement: { findMany: jest.fn(async () => []) },
      loanRequest: { findMany: jest.fn(async () => []) },
    } as unknown as PrismaService;

    const report = await new ReportsService(prisma).getReport(
      { id: 'manager-a', type: 'STAFF' },
      ReportType.LOANS,
      { period: ReportPeriod.MONTH, offset: 0, branchId: 'branch-a', adviserId: 'adviser-a' },
    );

    expect(report.metrics.find(({ key }) => key === 'applications')?.value).toBe(1);
    expect(report.statuses.find(({ key }) => key === 'PENDING_REVIEW')).toMatchObject({
      count: 1,
      percentage: 100,
    });
    expect(report.staffTable?.rows).toEqual([
      expect.objectContaining({
        id: 'adviser-a',
        name: 'Người tạo HĐ',
        approved: 0,
        pending: 1,
        rejected: 0,
      }),
    ]);
    expect(report.staffTable?.footer).toMatchObject({
      name: 'Tổng cộng',
      approved: 0,
      pending: 1,
      rejected: 0,
    });
    expect(prisma.loanContract.findMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        select: expect.objectContaining({
          createdBy: { select: { id: true, displayName: true } },
        }),
      }),
    );
  });

  describe('reportEmployeeOptions', () => {
    it('includes employees with any branch role, filters by selected branch, and removes duplicates', () => {
      const grants = [
        { branchId: 'branch-a', user: { id: 'manager', displayName: 'Anh Quản lý' } },
        { branchId: 'branch-a', user: { id: 'manager', displayName: 'Anh Quản lý' } },
        { branchId: 'branch-b', user: { id: 'adviser', displayName: 'Bình Tư vấn' } },
        { branchId: null, user: { id: 'global', displayName: 'Global Admin' } },
      ];

      expect(reportEmployeeOptions(grants, 'branch-a')).toEqual([
        { id: 'manager', name: 'Anh Quản lý' },
      ]);
      expect(reportEmployeeOptions(grants)).toEqual([
        { id: 'manager', name: 'Anh Quản lý' },
        { id: 'adviser', name: 'Bình Tư vấn' },
      ]);
    });
  });

  it('counts approved contracts for the adviser who owned the customer at approval time', () => {
    const service = new ReportsService({} as PrismaService);
    const owner = {
      id: 'assignment-a',
      adviserId: 'adviser-a',
      branchId: 'branch-a',
      isPrimary: true,
      assignedAt: new Date('2026-11-01T00:00:00.000Z'),
      endedAt: null,
      adviser: { displayName: 'Tư vấn A' },
    };
    const rows = (service as any).staffBreakdown(
      {
        selection: {},
        metadata: {
          access: 'all',
          branchId: null,
          adviserId: null,
          branches: [{ id: 'branch-a', name: 'Chi nhánh A' }],
          advisers: [{ id: 'adviser-a', name: 'Tư vấn A' }],
        },
      },
      'manager-a',
      [],
      [],
      [{ owner }],
    );

    expect(rows).toEqual([
      expect.objectContaining({
        id: 'adviser-a',
        name: 'Tư vấn A',
        approved: 1,
      }),
    ]);
  });

  describe('assignmentAt', () => {
    const eventTime = new Date('2026-11-25T10:00:00.000Z');
    const assignment = (id: string, adviserId: string, assignedAt: string, endedAt: string | null, isPrimary = true) => ({
      id,
      adviserId,
      branchId: 'branch-a',
      isPrimary,
      assignedAt: new Date(assignedAt),
      endedAt: endedAt ? new Date(endedAt) : null,
      adviser: { displayName: adviserId },
    });

    it('attributes the event to the latest primary assignment active at that time', () => {
      const owner = assignmentAt([
        assignment('old', 'adviser-old', '2026-11-01T00:00:00.000Z', '2026-11-25T09:00:00.000Z'),
        assignment('current', 'adviser-current', '2026-11-25T09:00:00.000Z', null),
        assignment('secondary', 'adviser-secondary', '2026-11-25T09:30:00.000Z', null, false),
      ], eventTime);

      expect(owner?.adviserId).toBe('adviser-current');
    });

    it('treats endedAt as exclusive and returns null when no assignment owns the event', () => {
      const owner = assignmentAt([
        assignment('ended', 'adviser-old', '2026-11-01T00:00:00.000Z', eventTime.toISOString()),
      ], eventTime);

      expect(owner).toBeNull();
    });
  });

  describe('disbursementWithinScope', () => {
    const owner = {
      id: 'assignment',
      adviserId: 'adviser-a',
      branchId: 'branch-a',
      isPrimary: true,
      assignedAt: new Date('2026-11-01T00:00:00.000Z'),
      endedAt: null,
      adviser: { displayName: 'Tư vấn A' },
    };

    it('limits advisers to their own historical ownership and managers to authorized branches', () => {
      expect(disbursementWithinScope('adviser-a', {
        all: false, branchIds: [], ownAll: false, ownBranchIds: [],
        assignedAll: false, assignedBranchIds: ['branch-a'],
      }, {}, owner)).toBe(true);
      expect(disbursementWithinScope('adviser-b', {
        all: false, branchIds: [], ownAll: false, ownBranchIds: [],
        assignedAll: false, assignedBranchIds: ['branch-a'],
      }, {}, owner)).toBe(false);
      expect(disbursementWithinScope('manager', {
        all: false, branchIds: ['branch-a'], ownAll: false, ownBranchIds: [],
        assignedAll: false, assignedBranchIds: [],
      }, {}, owner)).toBe(true);
    });

    it('intersects selected filters with authorization scope', () => {
      const branchScope = {
        all: false, branchIds: ['branch-a'], ownAll: false, ownBranchIds: [],
        assignedAll: false, assignedBranchIds: [],
      };
      expect(disbursementWithinScope('manager', branchScope, { branchId: 'branch-b' }, owner)).toBe(false);
      expect(disbursementWithinScope('manager', branchScope, { adviserId: 'adviser-b' }, owner)).toBe(false);
      expect(disbursementWithinScope('admin', {
        all: true, branchIds: [], ownAll: false, ownBranchIds: [],
        assignedAll: false, assignedBranchIds: [],
      }, { adviserId: 'adviser-a' }, owner)).toBe(true);
    });
  });

  it('starts weeks on Monday in the business timezone', () => {
    const bounds = getReportPeriodBounds(ReportPeriod.WEEK, 0, now);
    expect(bounds.start.toISOString()).toBe('2026-11-22T17:00:00.000Z');
    expect(bounds.endExclusive.toISOString()).toBe('2026-11-29T17:00:00.000Z');
  });

  it('handles month, quarter, and year boundaries across UTC dates', () => {
    const month = getReportPeriodBounds(ReportPeriod.MONTH, 0, now);
    expect(month.start.toISOString()).toBe('2026-10-31T17:00:00.000Z');
    expect(month.endExclusive.toISOString()).toBe('2026-11-30T17:00:00.000Z');

    const quarter = getReportPeriodBounds(ReportPeriod.QUARTER, 0, now);
    expect(quarter.start.toISOString()).toBe('2026-09-30T17:00:00.000Z');
    expect(quarter.endExclusive.toISOString()).toBe('2026-12-31T17:00:00.000Z');

    const year = getReportPeriodBounds(ReportPeriod.YEAR, -1, now);
    expect(year.start.toISOString()).toBe('2024-12-31T17:00:00.000Z');
    expect(year.endExclusive.toISOString()).toBe('2025-12-31T17:00:00.000Z');
  });
});
