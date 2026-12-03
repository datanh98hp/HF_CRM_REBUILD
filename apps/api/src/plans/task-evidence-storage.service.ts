import {
  BadRequestException,
  InternalServerErrorException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { createReadStream } from 'node:fs';
import { mkdir, stat, unlink, writeFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { join, resolve } from 'node:path';
import {
  ClamAvProtocolError,
  ClamAvScannerService,
  ClamAvTransportError,
} from '../customer-imports/clamav-scanner.service.js';

const STORAGE_KEY_PATTERN = /^[\da-f-]{36}\.(jpeg|jpg|pdf|png)$/;
const DEFAULT_DOCUMENT_DIRECTORY = '/tmp/contracts';

function isMissingObject(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'name' in error &&
    (error.name === 'NoSuchKey' || error.name === 'NotFound');
}

@Injectable()
export class TaskEvidenceStorageService {
  private readonly client: S3Client | null;
  private readonly bucket: string | null;
  private readonly prefix: string;
  private readonly directory: string;

  constructor(private readonly scanner: ClamAvScannerService) {
    const endpoint = process.env.MINIO_ENDPOINT?.trim() ?? '';
    const accessKey = process.env.MINIO_ACCESS_KEY?.trim() ?? '';
    const secretKey = process.env.MINIO_SECRET_KEY ?? '';
    const bucket = process.env.MINIO_BUCKET?.trim() ?? '';
    const configured = [endpoint, accessKey, secretKey, bucket].filter(Boolean).length;

    if (configured !== 0 && configured !== 4) {
      throw new Error('MINIO_ENDPOINT, MINIO_ACCESS_KEY, MINIO_SECRET_KEY, and MINIO_BUCKET must be configured together');
    }

    if (configured === 4) {
      let endpointUrl: URL;
      try {
        endpointUrl = new URL(endpoint);
      } catch {
        throw new Error('MINIO_ENDPOINT must be a valid HTTP or HTTPS URL');
      }
      if (!['http:', 'https:'].includes(endpointUrl.protocol) || endpointUrl.username || endpointUrl.password) {
        throw new Error('MINIO_ENDPOINT must be a credential-free HTTP or HTTPS URL');
      }

      const basePrefix = (process.env.MINIO_PREFIX?.trim() || 'contracts').replace(/^\/+|\/+$/g, '');
      if (!/^[\w/-]+$/.test(basePrefix)) throw new Error('MINIO_PREFIX contains unsupported characters');
      this.client = new S3Client({
        endpoint: endpointUrl.toString(),
        region: process.env.MINIO_REGION?.trim() || 'us-east-1',
        forcePathStyle: true,
        credentials: { accessKeyId: accessKey, secretAccessKey: secretKey },
      });
      this.bucket = bucket;
      this.prefix = `${basePrefix}/task-evidence`;
    } else {
      this.client = null;
      this.bucket = null;
      this.prefix = '';
    }

    this.directory = resolve(
      process.env.TASK_EVIDENCE_DIRECTORY?.trim()
        || join(process.env.CONTRACT_DOCUMENT_DIRECTORY?.trim() || DEFAULT_DOCUMENT_DIRECTORY, 'task-evidence'),
    );
  }

  async put(storageKey: string, data: Buffer, mimeType: string): Promise<void> {
    this.assertStorageKey(storageKey);

    let scanResult: 'CLEAN' | 'INFECTED';
    try {
      scanResult = await this.scanner.scanBuffer(data);
    } catch (error) {
      if (error instanceof ClamAvTransportError || error instanceof ClamAvProtocolError) {
        throw new ServiceUnavailableException({ code: 'FILE_SCANNER_UNAVAILABLE' });
      }
      throw error;
    }
    if (scanResult !== 'CLEAN') {
      throw new BadRequestException({ code: 'FILE_MALWARE_DETECTED' });
    }

    if (this.client && this.bucket) {
      await this.client.send(new PutObjectCommand({
        Bucket: this.bucket,
        Key: this.objectKey(storageKey),
        Body: data,
        ContentLength: data.length,
        ContentType: mimeType,
      }));
      return;
    }

    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    await writeFile(join(this.directory, storageKey), data, { flag: 'wx', mode: 0o600 });
  }

  async remove(storageKey: string): Promise<void> {
    this.assertStorageKey(storageKey);
    if (this.client && this.bucket) {
      await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: this.objectKey(storageKey) }));
      return;
    }
    try {
      await unlink(join(this.directory, storageKey));
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT') return;
      throw error;
    }
  }

  async read(storageKey: string): Promise<Readable> {
    this.assertStorageKey(storageKey);
    if (this.client && this.bucket) {
      try {
        const result = await this.client.send(new GetObjectCommand({
          Bucket: this.bucket,
          Key: this.objectKey(storageKey),
        }));
        if (result.Body instanceof Readable) return result.Body;
        throw new InternalServerErrorException({ code: 'TASK_EVIDENCE_FILE_MISSING' });
      } catch (error) {
        if (isMissingObject(error)) {
          throw new InternalServerErrorException({ code: 'TASK_EVIDENCE_FILE_MISSING' });
        }
        throw error;
      }
    }

    const filePath = join(this.directory, storageKey);
    try {
      if (!(await stat(filePath)).isFile()) {
        throw new InternalServerErrorException({ code: 'TASK_EVIDENCE_FILE_MISSING' });
      }
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT') {
        throw new InternalServerErrorException({ code: 'TASK_EVIDENCE_FILE_MISSING' });
      }
      throw error;
    }
    return createReadStream(filePath);
  }

  private objectKey(storageKey: string): string {
    return `${this.prefix}/${storageKey}`;
  }

  private assertStorageKey(storageKey: string): void {
    if (!STORAGE_KEY_PATTERN.test(storageKey)) {
      throw new InternalServerErrorException({ code: 'TASK_EVIDENCE_STORAGE_KEY_INVALID' });
    }
  }
}
