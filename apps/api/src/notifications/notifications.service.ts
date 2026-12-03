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
    return items.map((item) => this.toEvent(item));
  }

  async streamItems(userId: string, since: Date, take = 500) {
    const items = await this.prisma.userNotification.findMany({
      where: { recipientId: userId, createdAt: { gte: since } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take,
    });
    return items.map((item) => this.toEvent(item));
  }

  private toEvent(item: {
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
  }): NotificationEvent {
    return {
      id: item.id,
      actorId: item.actorId,
      action: item.action,
      targetType: item.targetType,
      targetId: item.targetId,
      branchId: item.branchId,
      title: item.title,
      body: item.body,
      readAt: item.readAt?.toISOString() ?? null,
      createdAt: item.createdAt.toISOString(),
    };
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
    if (action.includes('customer')) return 'Cập nhật khách hàng';
    if (action.includes('contract')) return 'Cập nhật hợp đồng';
    if (action.includes('plan')) return 'Cập nhật kế hoạch';
    if (action.includes('task')) return 'Cập nhật công việc';
    if (action.includes('import')) return 'Cập nhật nhập khách hàng';
    if (action.includes('branch')) return 'Cập nhật chi nhánh';
    if (action.includes('user')) return 'Cập nhật nhân viên';
    if (action.includes('role')) return 'Cập nhật phân quyền';
    return `Cập nhật ${targetType}`;
  }

  private actionLabel(action: string, targetType: string) {
    if (action.endsWith('.created')) return `tạo ${targetType}`;
    if (action.endsWith('.updated')) return `cập nhật ${targetType}`;
    if (action.endsWith('.deleted') || action.endsWith('.disabled')) return `vô hiệu hóa ${targetType}`;
    if (action.endsWith('.approved')) return `phê duyệt ${targetType}`;
    if (action.endsWith('.rejected')) return `từ chối ${targetType}`;
    if (action.endsWith('.submitted')) return `nộp ${targetType}`;
    if (action.endsWith('.verified')) return `xác minh ${targetType}`;
    if (action.endsWith('.assigned') || action.endsWith('.assignments')) return `phân công ${targetType}`;
    if (action.includes('.status')) return `đổi trạng thái ${targetType}`;
    if (action.includes('.completed')) return `hoàn tất ${targetType}`;
    return `thực hiện thao tác ${action}`;
  }
}
