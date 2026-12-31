import { Injectable } from '@nestjs/common';
import type { AuditInput } from '../audit/audit.service.js';
import type { ActorContext } from '../common/actor-context.js';
import { AccessScope, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';

export type NotificationEvent = {
  id: string;
  actorId: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  branchId: string | null;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
};

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async setting(userId: string) {
    const setting = await this.prisma.userNotificationSetting.findUnique({ where: { userId } });
    return { enabled: setting?.enabled ?? true };
  }

  async updateSetting(userId: string, enabled: boolean) {
    return this.prisma.userNotificationSetting.upsert({
      where: { userId },
      create: { userId, enabled },
      update: { enabled },
    }).then((setting) => ({ enabled: setting.enabled }));
  }

  async list(userId: string) {
    const items = await this.prisma.userNotification.findMany({
      where: { recipientId: userId, readAt: null },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });
    return Promise.all(items.map((item) => this.toEvent(item)));
  }

  async streamItems(userId: string, since: Date, take = 500) {
    const items = await this.prisma.userNotification.findMany({
      where: { recipientId: userId, createdAt: { gte: since } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take,
    });
    return Promise.all(items.map((item) => this.toEvent(item)));
  }

  private async toEvent(item: {
    id: string;
    actorId: string | null;
    action: string;
    targetType: string;
    targetId: string | null;
    branchId: string | null;
    title: string;
    body: string;
    readAt: Date | null;
    createdAt: Date;
  }): Promise<NotificationEvent> {
    const bodyParts = item.body.split(' · ');
    const actorName = bodyParts[0]?.split(' đã ')[0]?.trim() || 'Nhân viên';
    const target = await this.resolveStoredTarget(item.targetType, item.targetId);
    return {
      id: item.id,
      actorId: item.actorId,
      action: item.action,
      targetType: target.targetType,
      targetId: target.targetId,
      branchId: item.branchId,
      title: this.actionTitle(item.action, item.targetType),
      body: `${actorName} đã ${this.actionLabel(item.action, item.targetType)}${bodyParts.length > 1 ? ` · ${bodyParts.slice(1).join(' · ')}` : ''}`.slice(0, 500),
      readAt: item.readAt?.toISOString() ?? null,
      createdAt: item.createdAt.toISOString(),
    };
  }

  private async resolveStoredTarget(targetType: string, targetId: string | null) {
    if (!targetId) return { targetType, targetId };

    if (targetType === 'task-result') {
      const result = await this.prisma.taskResult.findUnique({
        where: { id: targetId },
        select: { taskId: true, assignmentId: true },
      });
      return result
        ? { targetType: 'task', targetId: result.assignmentId ?? result.taskId }
        : { targetType, targetId };
    }

    if (targetType === 'task-evidence-file') {
      const evidence = await this.prisma.taskResultEvidence.findFirst({
        where: { fileId: targetId },
        select: { result: { select: { taskId: true, assignmentId: true } } },
      });
      return evidence
        ? { targetType: 'task', targetId: evidence.result.assignmentId ?? evidence.result.taskId }
        : { targetType, targetId };
    }

    if (targetType === 'loan_request') {
      const loanRequest = await this.prisma.loanRequest.findUnique({
        where: { id: targetId },
        select: { customerId: true },
      });
      return loanRequest?.customerId
        ? { targetType: 'customer', targetId: loanRequest.customerId }
        : { targetType, targetId };
    }

    if (targetType === 'loan_contract_disbursement') {
      const disbursement = await this.prisma.loanContractDisbursement.findUnique({
        where: { id: targetId },
        select: { contractId: true },
      });
      return disbursement
        ? { targetType: 'loan_contract', targetId: disbursement.contractId }
        : { targetType, targetId };
    }

    if (targetType === 'duplicate_candidate') {
      const candidate = await this.prisma.duplicateCandidate.findUnique({
        where: { id: targetId },
        select: { customerId: true },
      });
      return candidate
        ? { targetType: 'customer', targetId: candidate.customerId }
        : { targetType, targetId };
    }

    if (targetType === 'user_role_grant') {
      const grant = await this.prisma.userRoleGrant.findUnique({
        where: { id: targetId },
        select: { userId: true },
      });
      return grant
        ? { targetType: 'user', targetId: grant.userId }
        : { targetType, targetId };
    }

    return { targetType, targetId };
  }

  async unreadCount(userId: string) {
    return this.prisma.userNotification.count({
      where: { recipientId: userId, readAt: null },
    });
  }

  async markRead(userId: string, notificationId: string) {
    const item = await this.prisma.userNotification.findFirst({
      where: { id: notificationId, recipientId: userId },
    });
    if (!item) return null;
    return this.prisma.userNotification.update({
      where: { id: item.id },
      data: { readAt: new Date() },
    }).then((updated) => ({ id: updated.id, readAt: updated.readAt?.toISOString() ?? null }));
  }

  async markAllRead(userId: string) {
    await this.prisma.userNotification.updateMany({
      where: { recipientId: userId, readAt: null },
      data: { readAt: new Date() },
    });
  }

  async publishFromAudit(tx: Prisma.TransactionClient, input: AuditInput) {
    if (!input.actor || input.actor.type !== 'STAFF') return;
    if (!this.shouldNotify(input.action)) return;

    const recipientIds = await this.resolveSupervisors(tx, input.actor, input.branchId ?? null);
    for (const recipientId of await this.resolveAssignedUsers(tx, input)) {
      if (recipientId !== input.actor.id) recipientIds.add(recipientId);
    }
    if (!recipientIds.size) return;

    const enabledRecipients = await tx.userNotificationSetting.findMany({
      where: { userId: { in: [...recipientIds] } },
      select: { userId: true, enabled: true },
    });
    const explicitSettings = new Map(enabledRecipients.map((item) => [item.userId, item.enabled]));

    const actor = await tx.user.findUnique({
      where: { id: input.actor.id },
      select: { displayName: true, username: true },
    });
    const actorName = actor?.displayName?.trim() || actor?.username || 'Nhân viên';
    const label = this.actionLabel(input.action, input.targetType);
    const body = `${actorName} đã ${label}${input.reason ? ` · ${input.reason}` : ''}`.slice(0, 500);
    for (const recipientId of recipientIds) {
      if (explicitSettings.get(recipientId) === false) continue;

      await tx.userNotification.create({
        data: {
          recipientId,
          actorId: input.actor.id,
          action: input.action,
          targetType: input.targetType,
          targetId: input.targetId ?? null,
          branchId: input.branchId ?? null,
          title: this.actionTitle(input.action, input.targetType),
          body,
        },
      });
    }
  }

  private async resolveAssignedUsers(
    tx: Prisma.TransactionClient,
    input: AuditInput,
  ): Promise<string[]> {
    const targetId = input.targetId;
    if (!targetId) return [];

    if (input.targetType === 'customer') {
      const assignments = await tx.customerAssignment.findMany({
        where: { customerId: targetId, endedAt: null },
        select: { adviserId: true },
      });
      return assignments.map(({ adviserId }) => adviserId);
    }

    if (input.targetType === 'loan_request') {
      const loanRequest = await tx.loanRequest.findUnique({
        where: { id: targetId },
        select: { customerId: true },
      });
      if (!loanRequest?.customerId) return [];
      const assignments = await tx.customerAssignment.findMany({
        where: { customerId: loanRequest.customerId, endedAt: null },
        select: { adviserId: true },
      });
      return assignments.map(({ adviserId }) => adviserId);
    }

    if (input.targetType === 'loan_contract') {
      const contract = await tx.loanContract.findUnique({
        where: { id: targetId },
        select: { customerId: true },
      });
      if (!contract) return [];
      const assignments = await tx.customerAssignment.findMany({
        where: { customerId: contract.customerId, endedAt: null },
        select: { adviserId: true },
      });
      return assignments.map(({ adviserId }) => adviserId);
    }

    if (input.targetType === 'loan_contract_disbursement') {
      const disbursement = await tx.loanContractDisbursement.findUnique({
        where: { id: targetId },
        select: { contract: { select: { customerId: true } } },
      });
      if (!disbursement) return [];
      const assignments = await tx.customerAssignment.findMany({
        where: { customerId: disbursement.contract.customerId, endedAt: null },
        select: { adviserId: true },
      });
      return assignments.map(({ adviserId }) => adviserId);
    }

    if (input.targetType === 'task') {
      const assignments = await tx.taskAssignment.findMany({
        where: { taskId: targetId, task: { deletedAt: null, plan: { deletedAt: null } } },
        select: { assigneeId: true },
      });
      return assignments.map(({ assigneeId }) => assigneeId);
    }

    if (input.targetType === 'task-result') {
      const result = await tx.taskResult.findUnique({
        where: { id: targetId },
        select: { assignment: { select: { assigneeId: true } } },
      });
      return result ? [result.assignment.assigneeId] : [];
    }

    if (input.targetType === 'task-evidence-file') {
      const evidence = await tx.taskResultEvidence.findFirst({
        where: { fileId: targetId },
        select: { result: { select: { assignment: { select: { assigneeId: true } } } } },
      });
      return evidence ? [evidence.result.assignment.assigneeId] : [];
    }

    if (input.targetType === 'duplicate_candidate') {
      const candidate = await tx.duplicateCandidate.findUnique({
        where: { id: targetId },
        select: { customerId: true },
      });
      if (!candidate) return [];
      const assignments = await tx.customerAssignment.findMany({
        where: { customerId: candidate.customerId, endedAt: null },
        select: { adviserId: true },
      });
      return assignments.map(({ adviserId }) => adviserId);
    }

    return [];
  }

  private shouldNotify(action: string) {
    if (action.startsWith('auth.') || action.includes('.read')) return false;
    return true;
  }

  private async resolveSupervisors(tx: Prisma.TransactionClient, actor: ActorContext, branchId: string | null) {
    const recipients = new Set<string>();
    const branchIds = new Set<string>();
    if (branchId) {
      branchIds.add(branchId);
    } else {
      const grants = await tx.userRoleGrant.findMany({
        where: { userId: actor.id },
        select: { branchId: true },
      });
      for (const grant of grants) if (grant.branchId) branchIds.add(grant.branchId);
    }

    for (const startBranchId of branchIds) {
      let current = await tx.branch.findUnique({
        where: { id: startBranchId },
        select: { id: true, parentId: true, managerUserId: true },
      });
      const visited = new Set<string>();
      while (current && !visited.has(current.id)) {
        visited.add(current.id);
        const branchManagers = await tx.userRoleGrant.findMany({
          where: {
            branchId: current.id,
            user: { status: 'ACTIVE' },
            role: {
              permissions: {
                some: { permissionKey: 'roles.manage', scope: AccessScope.BRANCH },
              },
            },
          },
          select: { userId: true },
        });
        if (branchManagers.length) {
          for (const manager of branchManagers) {
            if (manager.userId !== actor.id) recipients.add(manager.userId);
          }
        } else if (current.managerUserId && current.managerUserId !== actor.id) {
          recipients.add(current.managerUserId);
        }
        if (!current.parentId) break;
        current = await tx.branch.findUnique({
          where: { id: current.parentId },
          select: { id: true, parentId: true, managerUserId: true },
        });
      }
    }
    return recipients;
  }

  private actionTitle(action: string, targetType: string) {
    if (targetType === 'customer_status' || targetType === 'customer_status_workflow') {
      return 'Cập nhật danh mục trạng thái';
    }
    if (targetType === 'plan-metric-catalog') return 'Cập nhật danh mục KPI';
    if (action.includes('import') || targetType === 'customer-import-batch') {
      return 'Cập nhật nhập khách hàng';
    }
    if (action.includes('customer') || targetType === 'customer') return 'Cập nhật khách hàng';
    if (action.includes('contract') || targetType === 'loan_contract') return 'Cập nhật hợp đồng';
    if (action.includes('plan') || targetType === 'plan') return 'Cập nhật kế hoạch';
    if (action.includes('task') || targetType === 'task') return 'Cập nhật công việc';
    if (action.includes('branch') || targetType === 'branch') return 'Cập nhật chi nhánh';
    if (action.includes('user') || targetType === 'user') return 'Cập nhật nhân viên';
    if (action.includes('role')) return 'Cập nhật phân quyền';
    if (action.includes('loan_request')) return 'Cập nhật đề nghị vay';
    if (action.includes('loan_product')) return 'Cập nhật sản phẩm vay';
    return 'Cập nhật dữ liệu';
  }

  private actionLabel(action: string, targetType: string) {
    const entityLabels: Record<string, string> = {
      customer: 'khách hàng',
      customer_status: 'danh mục trạng thái',
      customer_status_workflow: 'quy trình trạng thái',
      loan_contract: 'hợp đồng',
      loan_contract_disbursement: 'giải ngân',
      loan_request: 'đề nghị vay',
      loan_product: 'sản phẩm vay',
      plan: 'kế hoạch',
      'plan-metric-catalog': 'danh mục KPI',
      task: 'công việc',
      'task-result': 'kết quả công việc',
      'task-evidence-file': 'tệp minh chứng',
      'customer-import-batch': 'lô nhập khách hàng',
      branch: 'chi nhánh',
      user: 'nhân viên',
      role: 'vai trò',
      user_role_grant: 'phân quyền',
      duplicate_candidate: 'hồ sơ trùng lặp',
    };
    const entity = entityLabels[targetType] ?? 'dữ liệu';
    const knownLabels: Record<string, string> = {
      'plan.submitted_for_approval': 'gửi kế hoạch chờ phê duyệt',
      'task.result.submitted': 'nộp kết quả công việc',
      'task.result.reviewed': 'xác minh kết quả công việc',
      'task.result.evidence.deleted': 'xóa tệp minh chứng',
      'loan_contract.external_ingested': 'đồng bộ hợp đồng',
      'loan_contract.disbursement.recorded': 'ghi nhận giải ngân',
      'loan_contract.document.uploaded': 'tải tài liệu hợp đồng',
      'loan_contract.document.replaced': 'thay tài liệu hợp đồng',
      'loan_contract.document.soft_deleted': 'xóa tài liệu hợp đồng',
      'customer.duplicate.resolved': 'xử lý hồ sơ trùng lặp',
      'customer.import.completed': 'hoàn tất nhập khách hàng',
      'customer.import.failed': 'nhập khách hàng không thành công',
      'organization.branch.manager.assigned': 'phân công quản lý chi nhánh',
      'organization.branch.manager.unassigned': 'gỡ phân công quản lý chi nhánh',
      'access.role.permissions_changed': 'cập nhật quyền của vai trò',
      'identity.user.soft_deleted': 'vô hiệu hóa nhân viên',
    };
    const knownLabel = knownLabels[action];
    if (knownLabel) return knownLabel;
    if (action.includes('.status.')) return `cập nhật trạng thái ${entity}`;
    if (action.endsWith('.created')) return `tạo ${entity}`;
    if (action.endsWith('.updated')) return `cập nhật ${entity}`;
    if (action.endsWith('.deleted') || action.endsWith('.disabled')) return `vô hiệu hóa ${entity}`;
    if (action.endsWith('.approved')) return `phê duyệt ${entity}`;
    if (action.endsWith('.rejected')) return `từ chối ${entity}`;
    if (action.endsWith('.submitted')) return `nộp ${entity}`;
    if (action.endsWith('.verified')) return `xác minh ${entity}`;
    if (action.endsWith('.assigned') || action.endsWith('.assignments')) return `phân công ${entity}`;
    if (action.endsWith('.completed')) return `hoàn tất ${entity}`;
    return `cập nhật ${entity}`;
  }
}
