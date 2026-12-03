import { mkdtemp, rm, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { jest } from '@jest/globals';
import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { ClamAvScannerService, ClamAvTransportError } from '../customer-imports/clamav-scanner.service.js';
import { ContractDocumentStorageService } from './contract-document-storage.service.js';

describe('ContractDocumentStorageService', () => {
  const testDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
  const envNames = [
    'NODE_ENV',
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
    directory = await mkdtemp(join(testDirectory, '.contract-storage-test-'));
    process.env.NODE_ENV = 'test';
    process.env.CONTRACT_DOCUMENT_DIRECTORY = directory;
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

  it('uses the existing local storage when MinIO settings are absent', async () => {
    const storage = new ContractDocumentStorageService(scanner);
    const storageKey = '123e4567-e89b-12d3-a456-426614174000.pdf';
    const data = Buffer.from('local file');
    await storage.put(storageKey, data, 'application/pdf');
    expect(scanner.scanBuffer).toHaveBeenCalledWith(data);

    const stream = await storage.read(storageKey);
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    expect(Buffer.concat(chunks).toString()).toBe('local file');

    await storage.remove(storageKey);
    await expect(stat(join(directory, storageKey))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('rejects partial MinIO configuration instead of silently falling back to local disk', () => {
    process.env.MINIO_ENDPOINT = 'http://minio:9000';

    expect(() => new ContractDocumentStorageService(scanner)).toThrow(/must be configured together/);
  });

  it('allows production writes only after the scanner reports a clean file', async () => {
    process.env.NODE_ENV = 'production';
    const storage = new ContractDocumentStorageService(scanner);
    const storageKey = '123e4567-e89b-12d3-a456-426614174000.pdf';
    const data = Buffer.from('clean file');

    await storage.put(storageKey, data, 'application/pdf');

    expect(scanner.scanBuffer).toHaveBeenCalledWith(data);
    await expect(stat(join(directory, storageKey))).resolves.toMatchObject({ size: data.length });
  });

  it('does not persist infected content', async () => {
    jest.spyOn(scanner, 'scanBuffer').mockResolvedValue('INFECTED');
    const storage = new ContractDocumentStorageService(scanner);
    const storageKey = '123e4567-e89b-12d3-a456-426614174000.pdf';

    await expect(storage.put(storageKey, Buffer.from('infected file'), 'application/pdf'))
      .rejects.toBeInstanceOf(BadRequestException);
    await expect(stat(join(directory, storageKey))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('fails closed and does not persist content when the scanner is unavailable', async () => {
    jest.spyOn(scanner, 'scanBuffer').mockRejectedValue(new ClamAvTransportError('scanner unavailable'));
    const storage = new ContractDocumentStorageService(scanner);
    const storageKey = '123e4567-e89b-12d3-a456-426614174000.pdf';

    await expect(storage.put(storageKey, Buffer.from('unscanned file'), 'application/pdf'))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(stat(join(directory, storageKey))).rejects.toMatchObject({ code: 'ENOENT' });
  });
});
