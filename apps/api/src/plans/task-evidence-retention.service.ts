import { Injectable, Logger } from '@nestjs/common';
import { FileScanStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import { TaskEvidenceStorageService } from './task-evidence-storage.service.js';

@Injectable()
export class TaskEvidenceRetentionService {
  private readonly logger = new Logger(TaskEvidenceRetentionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: TaskEvidenceStorageService,
  ) {}

  async cleanupExpiredFiles(): Promise<number> {
    const now = new Date();
    const expiredFiles = await this.prisma.fileAsset.findMany({
      where: {
        deletedAt: null,
        OR: [
          { scanStatus: FileScanStatus.DELETION_PENDING },
          {
            expiresAt: { lte: now },
            legalHold: false,
            scanStatus: FileScanStatus.AVAILABLE,
          },
        ],
      },
      orderBy: [{ expiresAt: 'asc' }, { id: 'asc' }],
      take: 100,
      select: { id: true, objectKey: true, scanStatus: true },
    });

    let deletedCount = 0;
    for (const file of expiredFiles) {
      if (file.scanStatus === FileScanStatus.AVAILABLE) {
        const marked = await this.prisma.fileAsset.updateMany({
          where: {
            id: file.id,
            expiresAt: { lte: now },
            legalHold: false,
            deletedAt: null,
            scanStatus: FileScanStatus.AVAILABLE,
          },
          data: { scanStatus: FileScanStatus.DELETION_PENDING },
        });
        if (marked.count === 0) continue;
      }

      try {
        await this.storage.remove(file.objectKey);
        const finalized = await this.prisma.fileAsset.updateMany({
          where: { id: file.id, scanStatus: FileScanStatus.DELETION_PENDING, deletedAt: null },
          data: { scanStatus: FileScanStatus.DELETED, deletedAt: now },
        });
        if (finalized.count > 0) deletedCount += 1;
      } catch (error) {
        this.logger.error(
          `Failed to remove expired task evidence (fileId=${file.id})`,
          error instanceof Error ? error.name : 'UnknownError',
        );
      }
    }

    return deletedCount;
  }
}
