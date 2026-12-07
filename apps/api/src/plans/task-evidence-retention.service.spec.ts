import { jest } from '@jest/globals';
import { FileScanStatus } from '../generated/prisma/client.js';
import { TaskEvidenceRetentionService } from './task-evidence-retention.service.js';

describe('TaskEvidenceRetentionService', () => {
  it('marks expired files deleted only when they are not on legal hold', async () => {
    const prisma = {
      fileAsset: {
        findMany: jest.fn(async () => [{
          id: 'expired-id',
          objectKey: 'expired.pdf',
          scanStatus: FileScanStatus.AVAILABLE,
        }]),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
    };
    const storage = { remove: jest.fn(async () => undefined) };
    const service = new TaskEvidenceRetentionService(prisma as never, storage as never);

    await expect(service.cleanupExpiredFiles()).resolves.toBe(1);
    expect(prisma.fileAsset.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        deletedAt: null,
        OR: [
          { scanStatus: FileScanStatus.DELETION_PENDING },
          {
            expiresAt: { lte: expect.any(Date) },
            legalHold: false,
            scanStatus: FileScanStatus.AVAILABLE,
          },
        ],
      }),
    }));
    expect(storage.remove).toHaveBeenCalledWith('expired.pdf');
    expect(prisma.fileAsset.updateMany).toHaveBeenNthCalledWith(1, expect.objectContaining({
      data: { scanStatus: FileScanStatus.DELETION_PENDING },
    }));
    expect(prisma.fileAsset.updateMany).toHaveBeenNthCalledWith(2, expect.objectContaining({
      data: { scanStatus: FileScanStatus.DELETED, deletedAt: expect.any(Date) },
    }));
  });

  it('leaves failed deletions eligible for the next cleanup run', async () => {
    const prisma = {
      fileAsset: {
        findMany: jest.fn<() => Promise<Array<{
          id: string;
          objectKey: string;
          scanStatus: FileScanStatus;
        }>>>()
          .mockResolvedValueOnce([{
            id: 'expired-id',
            objectKey: 'expired.pdf',
            scanStatus: FileScanStatus.AVAILABLE,
          }])
          .mockResolvedValueOnce([{
            id: 'expired-id',
            objectKey: 'expired.pdf',
            scanStatus: FileScanStatus.DELETION_PENDING,
          }]),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
    };
    const storage = {
      remove: jest.fn(async () => {
        if (storage.remove.mock.calls.length === 1) throw new Error('storage unavailable');
      }),
    };
    const service = new TaskEvidenceRetentionService(prisma as never, storage as never);

    await expect(service.cleanupExpiredFiles()).resolves.toBe(0);
    await expect(service.cleanupExpiredFiles()).resolves.toBe(1);
    expect(prisma.fileAsset.updateMany).toHaveBeenCalledTimes(2);
    expect(storage.remove).toHaveBeenCalledWith('expired.pdf');
    expect(storage.remove).toHaveBeenCalledTimes(2);
  });
});
