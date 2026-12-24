import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { AccessScope } from '../generated/prisma/client.js';
import { AccessAdminService } from './access-admin.service.js';

describe('AccessAdminService user administration', () => {
  const admin = { id: 'admin-user', type: 'STAFF' as const };
  const userId = 'target-user';
  let target: any;
  let prisma: any;
  let access: any;
  let audit: any;
  let tx: any;
  let passwords: any;
  let service: AccessAdminService;

  beforeEach(() => {
    target = {
      id: userId,
      username: 'staff.user',
      status: 'ACTIVE',
      deletedAt: null,
      mustChangePassword: false,
      roleGrants: [],
    };
    tx = {
      user: {
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
      authSession: {
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
      branch: {
        findMany: jest.fn(async () => []),
      },
    };
    prisma = {
      user: { findUnique: jest.fn(async () => target) },
      $transaction: jest.fn(async (callback: (transaction: any) => Promise<unknown>) => callback(tx)),
    };
    access = { assertPermission: jest.fn(async () => undefined) };
    audit = { write: jest.fn(async () => undefined) };
    passwords = {
      hash: jest.fn(async () => 'encoded-password'),
      verify: async () => true,
    };
    service = new AccessAdminService(prisma, access, audit, passwords);
  });

  it('soft-deletes the account, revokes sessions, and audits the reason', async () => {
    const result = await service.softDeleteUser(admin, userId, 'Staff account no longer needed');

    expect(result.id).toBe(userId);
    expect(result.deletedAt).toBeInstanceOf(Date);
    expect(access.assertPermission).toHaveBeenCalledWith(admin.id, 'users.manage', AccessScope.ALL);
    expect(tx.user.updateMany).toHaveBeenCalledWith({
      where: { id: userId, deletedAt: null },
      data: { status: 'DISABLED', deletedAt: expect.any(Date) },
    });
    expect(tx.authSession.updateMany).toHaveBeenCalledWith({
      where: { userId, revokedAt: null },
      data: { revokedAt: result.deletedAt },
    });
    expect(audit.write).toHaveBeenCalledWith(tx, expect.objectContaining({
      action: 'identity.user.soft_deleted',
      targetType: 'user',
      targetId: userId,
      reason: 'Staff account no longer needed',
      beforeState: { status: 'ACTIVE' },
      afterState: { status: 'DISABLED', deletedAt: result.deletedAt.toISOString() },
    }));
  });

  it('resets a password, revokes active sessions, and audits without exposing the password', async () => {
    const result = await service.resetUserPassword(admin, userId);

    expect(result).toEqual({ id: userId, passwordChangeRequired: true });
    expect(access.assertPermission).toHaveBeenCalledWith(admin.id, 'users.manage', AccessScope.ALL);
    expect(passwords.hash).toHaveBeenCalledWith('Vietp2p@123');
    expect(tx.user.updateMany).toHaveBeenCalledWith({
      where: { id: userId, deletedAt: null },
      data: {
        passwordHash: 'encoded-password',
        mustChangePassword: true,
        passwordChangedAt: expect.any(Date),
        failedLoginCount: 0,
        lockedUntil: null,
      },
    });
    expect(tx.authSession.updateMany).toHaveBeenCalledWith({
      where: { userId, revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(audit.write).toHaveBeenCalledWith(tx, expect.objectContaining({
      action: 'identity.user.password_reset',
      targetType: 'user',
      targetId: userId,
      afterState: { mustChangePassword: true, sessionsRevoked: true },
    }));
    expect(JSON.stringify(result)).not.toContain('Vietp2p@123');
  });

  it('requires global user-management permission before resetting a password', async () => {
    access.assertPermission.mockRejectedValue(new ForbiddenException());

    await expect(service.resetUserPassword(admin, userId)).rejects.toBeInstanceOf(ForbiddenException);

    expect(prisma.user.findUnique).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('does not allow resetting the current account password', async () => {
    await expect(service.resetUserPassword({ ...admin, id: userId }, userId))
      .rejects.toMatchObject({ response: { code: 'SELF_ACCOUNT_CHANGE_DENIED' } });

    expect(access.assertPermission).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('does not reset a soft-deleted account', async () => {
    target.deletedAt = new Date();

    await expect(service.resetUserPassword(admin, userId))
      .rejects.toBeInstanceOf(NotFoundException);

    expect(passwords.hash).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('requires global user-management permission before looking up the target', async () => {
    access.assertPermission.mockRejectedValue(new ForbiddenException());

    await expect(service.softDeleteUser(admin, userId, 'Staff account no longer needed'))
      .rejects.toBeInstanceOf(ForbiddenException);

    expect(prisma.user.findUnique).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('does not allow deleting the current account', async () => {
    await expect(service.softDeleteUser({ ...admin, id: userId }, userId, 'Delete my account'))
      .rejects.toMatchObject({ response: { code: 'SELF_ACCOUNT_CHANGE_DENIED' } });

    expect(access.assertPermission).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('does not allow re-enabling a soft-deleted account', async () => {
    target.deletedAt = new Date();

    await expect(service.setUserStatus(admin, userId, true, 'Attempt to enable deleted account'))
      .rejects.toBeInstanceOf(NotFoundException);

    expect(tx.user.updateMany).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
