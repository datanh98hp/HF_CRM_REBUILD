import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { jest } from '@jest/globals';
import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { ClamAvScannerService, ClamAvTransportError } from '../customer-imports/clamav-scanner.service.js';
import { TaskEvidenceStorageService } from './task-evidence-storage.service.js';

describe('TaskEvidenceStorageService', () => {
  const envNames = [
    'TASK_EVIDENCE_DIRECTORY',
    'CONTRACT_DOCUMENT_DIRECTORY',
    'MINIO_ENDPOINT',
    'MINIO_ACCESS_KEY',
    'MINIO_SECRET_KEY',
    'MINIO_BUCKET',
    'MINIO_REGION',
    'MINIO_PREFIX',
  ];
  const originalEnv = new Map(envNames.map((name) => [name, process.env[name]]));
  let directory: string;
  let scanner: ClamAvScannerService;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'task-evidence-test-'));
    process.env.TASK_EVIDENCE_DIRECTORY = directory;
    for (const name of envNames.filter((key) => key.startsWith('MINIO_'))) delete process.env[name];
    scanner = new ClamAvScannerService({ host: '127.0.0.1', port: 3310, timeoutMs: 1_000 });
    jest.spyOn(scanner, 'scanBuffer').mockResolvedValue('CLEAN');
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
    for (const name of envNames) {
      const value = originalEnv.get(name);
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  it('stores, reads and removes locally stored evidence after a clean scan', async () => {
    const storage = new TaskEvidenceStorageService(scanner);
    const storageKey = '123e4567-e89b-12d3-a456-426614174000.pdf';
    const data = Buffer.from('%PDF-1.4\n');

    await storage.put(storageKey, data, 'application/pdf');
    expect(scanner.scanBuffer).toHaveBeenCalledWith(data);

    const stream = await storage.read(storageKey);
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    expect(Buffer.concat(chunks).equals(data)).toBe(true);

    await storage.remove(storageKey);
    await expect(stat(join(directory, storageKey))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('does not persist infected content', async () => {
    jest.spyOn(scanner, 'scanBuffer').mockResolvedValue('INFECTED');
    const storage = new TaskEvidenceStorageService(scanner);
    const storageKey = '123e4567-e89b-12d3-a456-426614174000.pdf';

    await expect(storage.put(storageKey, Buffer.from('%PDF-1.4\n'), 'application/pdf'))
      .rejects.toBeInstanceOf(BadRequestException);
    await expect(stat(join(directory, storageKey))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('fails closed when the scanner is unavailable', async () => {
    jest.spyOn(scanner, 'scanBuffer').mockRejectedValue(new ClamAvTransportError('scanner unavailable'));
    const storage = new TaskEvidenceStorageService(scanner);
    const storageKey = '123e4567-e89b-12d3-a456-426614174000.pdf';

    await expect(storage.put(storageKey, Buffer.from('%PDF-1.4\n'), 'application/pdf'))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(stat(join(directory, storageKey))).rejects.toMatchObject({ code: 'ENOENT' });
  });
});
