import { describe, expect, it, jest } from '@jest/globals';
import { AccessScope } from '../generated/prisma/client.js';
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
      customerStatusHistory: { groupBy: statusChanges },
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
      customerStatusHistory: { groupBy: statusChanges },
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
