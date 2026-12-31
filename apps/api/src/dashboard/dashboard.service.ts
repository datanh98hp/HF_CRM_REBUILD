import { Injectable, UnauthorizedException } from '@nestjs/common';
import { AccessScope, Prisma } from '../generated/prisma/client.js';
import type { ActorContext } from '../common/actor-context.js';
import { AccessControlService } from '../access-control/access-control.service.js';
import { PrismaService } from '../database/prisma.service.js';

const vietnamDateParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
});

function todayRange(now = new Date()) {
  const parts = Object.fromEntries(vietnamDateParts.formatToParts(now).map((part) => [part.type, part.value]));
  const start = new Date(`${parts.year}-${parts.month}-${parts.day}T00:00:00+07:00`);
  return { date: `${parts.year}-${parts.month}-${parts.day}`, start, end: new Date(start.getTime() + 86_400_000) };
}

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService, private readonly access: AccessControlService) {}

  async getSummary(actor: ActorContext) {
    if (actor.type !== 'STAFF') throw new UnauthorizedException();
    const { date, start, end } = todayRange();
    const asOf = new Date();
    const weekEnd = new Date(start.getTime() + 7 * 86_400_000);
    const permissions = await this.access.effectivePermissions(actor.id);
    const scopesFor = (key: string) => permissions.permissions.find((item) => item.key === key)?.scopes ?? [];
    const customerScopes = scopesFor('customers.read');
    const contractScopes = scopesFor('loan-contracts.read');
    const loanRequestScopes = scopesFor('loan-requests.read');
    const taskScopes = scopesFor('tasks.read');

    const customerBranches = await this.accessibleBranches(actor.id, 'customers.read', customerScopes);
    const contractBranches = await this.accessibleBranches(actor.id, 'loan-contracts.read', contractScopes);
    const loanRequestBranches = await this.accessibleBranches(actor.id, 'loan-requests.read', loanRequestScopes);
    const taskBranches = await this.accessibleBranches(actor.id, 'tasks.read', taskScopes);
    const customerWhere: Prisma.CustomerWhereInput = {
      deletedAt: null,
      ...(customerBranches ? { branchId: { in: customerBranches } } : {}),
      ...(customerScopes.includes(AccessScope.ASSIGNED) && !customerScopes.includes(AccessScope.ALL)
        ? { assignments: { some: { adviserId: actor.id, endedAt: null } } } : {}),
      ...(customerScopes.includes(AccessScope.OWN) && !customerScopes.some((scope) => [AccessScope.ALL, AccessScope.BRANCH, AccessScope.ASSIGNED].some((broad) => broad === scope))
        ? { createdById: actor.id } : {}),
    };
    const careCustomerWhere: Prisma.CustomerStatusHistoryWhereInput = {
      changedById: actor.id,
      changedByCustomerId: null,
      customer: {
        deletedAt: null,
        ...(customerBranches ? { branchId: { in: customerBranches } } : {}),
      ...(customerScopes.includes(AccessScope.ASSIGNED) && !customerScopes.includes(AccessScope.ALL)
          ? { assignments: { some: { adviserId: actor.id, endedAt: null } } } : {}),
      },
    };
    const contractWhere: Prisma.LoanContractWhereInput = {
      ...(contractBranches ? { branchId: { in: contractBranches } } : {}),
      ...(contractScopes.includes(AccessScope.ASSIGNED) && !contractScopes.includes(AccessScope.ALL)
        ? { OR: [{ createdById: actor.id }, { customer: { assignments: { some: { adviserId: actor.id, endedAt: null } } } }] } : {}),
      ...(contractScopes.includes(AccessScope.OWN) && !contractScopes.some((scope) => [AccessScope.ALL, AccessScope.BRANCH, AccessScope.ASSIGNED].some((broad) => broad === scope))
        ? { createdById: actor.id } : {}),
    };
    const loanRequestWhere: Prisma.LoanRequestWhereInput = {
      createdAt: { gte: start, lt: end },
      ...(loanRequestBranches ? { branchId: { in: loanRequestBranches } } : {}),
      ...(loanRequestScopes.includes(AccessScope.ASSIGNED) && !loanRequestScopes.includes(AccessScope.ALL)
        ? { customer: { assignments: { some: { adviserId: actor.id, endedAt: null } } } } : {}),
      ...(loanRequestScopes.includes(AccessScope.OWN) && !loanRequestScopes.some((scope) => [AccessScope.ALL, AccessScope.BRANCH, AccessScope.ASSIGNED].some((broad) => broad === scope))
        ? { OR: [{ recordedById: actor.id }, { customer: { createdById: actor.id } }] } : {}),
    };
    const taskWhere: Prisma.TaskWhereInput = {
      deletedAt: null,
      dueAt: { gte: start, lt: weekEnd },
      plan: { is: { deletedAt: null } },
      ...(taskBranches ? { branchId: { in: taskBranches } } : {}),
      assignments: {
        some: {
          ...(taskScopes.includes(AccessScope.ASSIGNED) && !taskScopes.includes(AccessScope.ALL) ? { assigneeId: actor.id } : {}),
          ...(taskScopes.includes(AccessScope.OWN) && !taskScopes.some((scope) => [AccessScope.ALL, AccessScope.BRANCH, AccessScope.ASSIGNED].some((broad) => broad === scope)) ? { assigneeId: actor.id } : {}),
        },
      },
    };
    const scopedTaskAssignmentWhere = {
      ...(taskScopes.includes(AccessScope.ASSIGNED) && !taskScopes.includes(AccessScope.ALL) ? { assigneeId: actor.id } : {}),
      ...(taskScopes.includes(AccessScope.OWN) && !taskScopes.some((scope) => [AccessScope.ALL, AccessScope.BRANCH, AccessScope.ASSIGNED].some((broad) => broad === scope)) ? { assigneeId: actor.id } : {}),
    };
    const taskStatsWhere: Prisma.TaskWhereInput = {
      deletedAt: null,
      plan: { is: { deletedAt: null } },
      ...(taskBranches ? { branchId: { in: taskBranches } } : {}),
    };

    const [careToday, contractsToday, loanRequestsToday, statusGroups, tasks, inProgressTasks, overdueTasks, recentLoanRequests] = await Promise.all([
      customerScopes.length ? this.prisma.customerStatusHistory.count({
        where: { ...careCustomerWhere, createdAt: { gte: start, lt: end } },
      }) : 0,
      contractScopes.length ? this.prisma.loanContract.count({
        where: { ...contractWhere, createdAt: { gte: start, lt: end } },
      }) : 0,
      loanRequestScopes.length ? this.prisma.loanRequest.count({ where: loanRequestWhere }) : 0,
      customerScopes.length ? this.prisma.customer.groupBy({
        by: ['status'], where: customerWhere, _count: { _all: true }, orderBy: { status: 'asc' },
      }) : [],
      taskScopes.length ? this.prisma.task.findMany({
        where: taskWhere,
        orderBy: [{ dueAt: 'asc' }, { title: 'asc' }],
        select: {
          id: true, title: true, dueAt: true,
          plan: { select: { name: true } },
          assignments: {
            where: {
              ...(taskScopes.includes(AccessScope.ASSIGNED) && !taskScopes.includes(AccessScope.ALL) ? { assigneeId: actor.id } : {}),
              ...(taskScopes.includes(AccessScope.OWN) && !taskScopes.some((scope) => [AccessScope.ALL, AccessScope.BRANCH, AccessScope.ASSIGNED].some((broad) => broad === scope)) ? { assigneeId: actor.id } : {}),
            },
            select: { id: true, status: true, assignee: { select: { displayName: true } } },
          },
        },
      }) : [],
      taskScopes.length ? this.prisma.task.findMany({
        where: { ...taskStatsWhere, assignments: { some: { ...scopedTaskAssignmentWhere, status: 'IN_PROGRESS' } } },
        orderBy: [{ dueAt: 'asc' }, { title: 'asc' }],
        select: { id: true, title: true, dueAt: true, plan: { select: { name: true } }, assignments: { where: { ...scopedTaskAssignmentWhere, status: 'IN_PROGRESS' }, select: { assignee: { select: { displayName: true } } } } },
      }) : [],
      taskScopes.length ? this.prisma.task.findMany({
        where: { ...taskStatsWhere, dueAt: { lt: asOf }, assignments: { some: { ...scopedTaskAssignmentWhere, status: { not: 'COMPLETED' } } } },
        orderBy: [{ dueAt: 'asc' }, { title: 'asc' }],
        select: { id: true, title: true, dueAt: true, plan: { select: { name: true } }, assignments: { where: { ...scopedTaskAssignmentWhere, status: { not: 'COMPLETED' } }, select: { assignee: { select: { displayName: true } } } } },
      }) : [],
      loanRequestScopes.length ? this.prisma.loanRequest.findMany({
        where: {
          ...(loanRequestBranches ? { branchId: { in: loanRequestBranches } } : {}),
          ...(loanRequestScopes.includes(AccessScope.ASSIGNED) && !loanRequestScopes.includes(AccessScope.ALL)
            ? { customer: { assignments: { some: { adviserId: actor.id, endedAt: null } } } } : {}),
          ...(loanRequestScopes.includes(AccessScope.OWN) && !loanRequestScopes.some((scope) => [AccessScope.ALL, AccessScope.BRANCH, AccessScope.ASSIGNED].some((broad) => broad === scope))
            ? { OR: [{ recordedById: actor.id }, { customer: { createdById: actor.id } }] } : {}),
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 5,
        select: {
          id: true, topic: true, notes: true, status: true, source: true, requestedAmount: true, requestedTermMonths: true, createdAt: true,
          customer: { select: { fullName: true } }, product: { select: { name: true } }, branch: { select: { name: true } },
        },
      }) : [],
    ]);

    const definitions = await this.prisma.customerStatusDefinition.findMany({
      where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }], select: { code: true, name: true, color: true },
    });
    const counts = new Map(statusGroups.map((item) => [item.status, item._count._all]));
    return {
      date,
      taskStats: {
        asOf: asOf.toISOString(), inProgress: inProgressTasks.length, overdue: overdueTasks.length,
        inProgressTasks: inProgressTasks.map((task) => ({ id: task.id, title: task.title, dueAt: task.dueAt?.toISOString() ?? null, planName: task.plan.name, assignees: task.assignments.map((item) => item.assignee.displayName) })),
        overdueTasks: overdueTasks.map((task) => ({ id: task.id, title: task.title, dueAt: task.dueAt?.toISOString() ?? null, planName: task.plan.name, assignees: task.assignments.map((item) => item.assignee.displayName) })),
      },
      careToday,
      contractsToday,
      loanRequestsToday,
      recentLoanRequests: recentLoanRequests.map((item) => ({
        id: item.id, topic: item.topic, notes: item.notes, status: item.status, source: item.source,
        requestedAmount: item.requestedAmount?.toString() ?? null, requestedTermMonths: item.requestedTermMonths,
        createdAt: item.createdAt.toISOString(), customerName: item.customer?.fullName ?? null,
        productName: item.product?.name ?? null, branchName: item.branch.name,
      })),
      customerStatuses: definitions.map((item) => ({ ...item, count: counts.get(item.code) ?? 0 })),
      tasksToday: (taskScopes.length ? tasks : []).filter((task) => task.dueAt !== null && task.dueAt >= start && task.dueAt < end).flatMap((task) => task.assignments.map((assignment) => ({
        id: assignment.id, title: task.title, dueAt: task.dueAt?.toISOString() ?? null,
        planName: task.plan.name, status: assignment.status, assignee: assignment.assignee.displayName,
      }))),
      tasksNext7Days: (taskScopes.length ? tasks : []).flatMap((task) => task.assignments.map((assignment) => ({
        id: assignment.id, title: task.title, dueAt: task.dueAt?.toISOString() ?? null,
        planName: task.plan.name, status: assignment.status, assignee: assignment.assignee.displayName,
      }))),
      available: { customers: customerScopes.length > 0, contracts: contractScopes.length > 0, loanRequests: loanRequestScopes.length > 0, tasks: taskScopes.length > 0 },
    };
  }

  private async accessibleBranches(userId: string, key: string, scopes: AccessScope[]): Promise<string[] | null> {
    if (!scopes.length || scopes.includes(AccessScope.ALL)) return null;
    const grants = await this.prisma.userRoleGrant.findMany({
      where: { userId }, include: { role: { include: { permissions: { where: { permissionKey: key } } } } },
    });
    const anchors = grants.flatMap((grant) => grant.role.permissions.some((item) => scopes.includes(item.scope)) && grant.branchId ? [grant.branchId] : []);
    if (!anchors.length) return [];
    const branches = await this.prisma.branch.findMany({ select: { id: true, parentId: true } });
    return branches.filter((branch) => {
      let current: typeof branch | undefined = branch;
      const seen = new Set<string>();
      while (current && !seen.has(current.id)) {
        if (anchors.includes(current.id)) return true;
        seen.add(current.id);
        current = branches.find((item) => item.id === current?.parentId);
      }
      return false;
    }).map((branch) => branch.id);
  }
}
