import { jest } from '@jest/globals';
import { FileScanStatus } from '../generated/prisma/client.js';
import { TaskEvidenceRetentionService } from './task-evidence-retention.service.js';

describe('TaskEvidenceRetentionService', () => {
  it('marks expired files deleted only when they are not on legal hold', async () => {
    const prisma = {
      fileAsset: {
        findMany: jest.fn(async () => [{ id: 'expired-id', objectKey: 'expired.pdf' }]),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
    };
    const storage = { remove: jest.fn(async () => undefined) };
    const service = new TaskEvidenceRetentionService(prisma as never, storage as never);

    await expect(service.cleanupExpiredFiles()).resolves.toBe(1);
    expect(prisma.fileAsset.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        expiresAt: { lte: expect.any(Date) },
        legalHold: false,
        deletedAt: null,
        scanStatus: { in: [FileScanStatus.AVAILABLE, FileScanStatus.DELETED] },
      }),
    }));
    expect(storage.remove).toHaveBeenCalledWith('expired.pdf');
    expect(prisma.fileAsset.updateMany).toHaveBeenNthCalledWith(2, expect.objectContaining({
      data: { deletedAt: expect.any(Date) },
    }));
  });

  it('leaves failed deletions eligible for the next cleanup run', async () => {
    const prisma = {
      fileAsset: {
        findMany: jest.fn(async () => [{ id: 'expired-id', objectKey: 'expired.pdf' }]),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
    };
    const storage = {
      remove: jest.fn(async () => {
        throw new Error('storage unavailable');
      }),
    };
    const service = new TaskEvidenceRetentionService(prisma as never, storage as never);

    await expect(service.cleanupExpiredFiles()).resolves.toBe(0);
    expect(prisma.fileAsset.updateMany).toHaveBeenCalledTimes(1);
    expect(storage.remove).toHaveBeenCalledWith('expired.pdf');
  });
});
