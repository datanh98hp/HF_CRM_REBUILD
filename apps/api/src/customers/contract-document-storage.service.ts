import { BadRequestException, InternalServerErrorException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { createReadStream } from 'node:fs';
import { mkdir, stat, unlink, writeFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { extname, join, resolve } from 'node:path';
import { ClamAvProtocolError, ClamAvScannerService, ClamAvTransportError } from '../customer-imports/clamav-scanner.service.js';

const UUID_PATTERN = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const LEGACY_STORAGE_KEY_PATTERN = /^[\da-f-]{36}\.(docx|jpeg|jpg|pdf|png)$/i;
const STORAGE_KEY_PREFIX_PATTERN = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}-(.+)$/i;
const DOCUMENT_EXTENSION_PATTERN = /\.(docx|jpeg|jpg|pdf|png)$/i;
const INVALID_FILE_NAME_PATTERN = /[<>:"/\\|?*\u0000-\u001f\u007f]/u;
const MAX_STORAGE_FILE_NAME_BYTES = 200;
const MAX_STORAGE_KEY_BYTES = 255;

function isMissingObject(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'name' in error &&
    (error.name === 'NoSuchKey' || error.name === 'NotFound');
}

function isStorageKeyCollision(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  if ('code' in error && error.code === 'EEXIST') return true;
  if ('name' in error && (error.name === 'PreconditionFailed' || error.name === 'ConditionalRequestConflict')) return true;
  if ('$metadata' in error && typeof error.$metadata === 'object' && error.$metadata !== null &&
    'httpStatusCode' in error.$metadata && error.$metadata.httpStatusCode === 412) return true;
  return false;
}

@Injectable()
export class ContractDocumentStorageService {
  private readonly client: S3Client | null;
  private readonly bucket: string | null;
  private readonly prefix: string;
  private readonly directory: string;
  private readonly legacyDirectories: string[];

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

      this.client = new S3Client({
        endpoint: endpointUrl.toString(),
        region: process.env.MINIO_REGION?.trim() || 'us-east-1',
        forcePathStyle: true,
        credentials: { accessKeyId: accessKey, secretAccessKey: secretKey },
      });
      this.bucket = bucket;
      this.prefix = (process.env.MINIO_PREFIX?.trim() || 'contracts').replace(/^\/+|\/+$/g, '');
      if (!/^[\w/-]+$/.test(this.prefix)) throw new Error('MINIO_PREFIX contains unsupported characters');
    } else {
      this.client = null;
      this.bucket = null;
      this.prefix = '';
    }

    this.directory = process.env.CONTRACT_DOCUMENT_DIRECTORY?.trim()
      ? resolve(process.env.CONTRACT_DOCUMENT_DIRECTORY.trim())
      : resolve(process.cwd(), 'data', 'storage', 'contracts-docs');
    this.legacyDirectories = [
      process.env.CONTRACT_DOCUMENT_LEGACY_DIRECTORY?.trim(),
      resolve(process.cwd(), 'src', 'Assets', 'contacts'),
      resolve(process.cwd(), 'src', 'Assets', 'contracts'),
      resolve('/tmp/contracts'),
    ]
      .filter((directory): directory is string => Boolean(directory))
      .map((directory) => resolve(directory))
      .filter((directory, index, directories) => directory !== this.directory && directories.indexOf(directory) === index);
  }

  async put(contractId: string, fileName: string, data: Buffer, mimeType: string): Promise<string> {
    if (!UUID_PATTERN.test(contractId) || !this.isSafeFileName(fileName)) {
      throw new BadRequestException({ code: 'LOAN_CONTRACT_DOCUMENT_STORAGE_NAME_INVALID' });
    }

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

    if (!this.client || !this.bucket) await mkdir(this.directory, { recursive: true, mode: 0o700 });
    for (let duplicateIndex = 1; ; duplicateIndex += 1) {
      const storageKey = this.createStorageKey(contractId, fileName, duplicateIndex);
      try {
        if (this.client && this.bucket) {
          await this.client.send(new PutObjectCommand({
            Bucket: this.bucket,
            Key: this.objectKey(storageKey),
            Body: data,
            ContentLength: data.length,
            ContentType: mimeType,
            IfNoneMatch: '*',
          }));
        } else {
          await writeFile(join(this.directory, storageKey), data, { flag: 'wx', mode: 0o600 });
        }
        return storageKey;
      } catch (error) {
        if (!isStorageKeyCollision(error)) throw error;
      }
    }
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
      if (!this.isMissingFile(error) || !LEGACY_STORAGE_KEY_PATTERN.test(storageKey)) throw error;
      for (const directory of this.legacyDirectories) {
        try {
          await unlink(join(directory, storageKey));
          return;
        } catch (legacyError) {
          if (!this.isMissingFile(legacyError)) throw legacyError;
        }
      }
      throw error;
    }
  }

  async read(storageKey: string): Promise<Readable> {
    this.assertStorageKey(storageKey);
    if (this.client && this.bucket) {
      try {
        const result = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: this.objectKey(storageKey) }));
        if (result.Body instanceof Readable) return result.Body;
        throw new InternalServerErrorException({ code: 'LOAN_CONTRACT_DOCUMENT_FILE_MISSING' });
      } catch (error) {
        if (isMissingObject(error)) {
          throw new InternalServerErrorException({ code: 'LOAN_CONTRACT_DOCUMENT_FILE_MISSING' });
        }
        throw error;
      }
    }

    const directories = LEGACY_STORAGE_KEY_PATTERN.test(storageKey)
      ? [this.directory, ...this.legacyDirectories]
      : [this.directory];
    for (const directory of directories) {
      const filePath = join(directory, storageKey);
      try {
        if (!(await stat(filePath)).isFile()) {
          throw new InternalServerErrorException({ code: 'LOAN_CONTRACT_DOCUMENT_FILE_MISSING' });
        }
        return createReadStream(filePath);
      } catch (error) {
        if (!this.isMissingFile(error)) throw error;
      }
    }
    throw new InternalServerErrorException({ code: 'LOAN_CONTRACT_DOCUMENT_FILE_MISSING' });
  }

  private objectKey(storageKey: string): string {
    return `${this.prefix}/${storageKey}`;
  }

  private assertStorageKey(storageKey: string): void {
    if (LEGACY_STORAGE_KEY_PATTERN.test(storageKey)) return;
    const match = STORAGE_KEY_PREFIX_PATTERN.exec(storageKey);
    if (!match || !this.isSafeFileName(match[1])) {
      throw new InternalServerErrorException({ code: 'LOAN_CONTRACT_DOCUMENT_STORAGE_KEY_INVALID' });
    }
  }

  private createStorageKey(contractId: string, fileName: string, duplicateIndex: number): string {
    const extension = extname(fileName);
    const name = extension ? fileName.slice(0, -extension.length) : fileName;
    const suffix = duplicateIndex === 1 ? '' : ` (${duplicateIndex})`;
    const storageKey = `${contractId}-${name}${suffix}${extension}`;
    if (Buffer.byteLength(storageKey, 'utf8') > MAX_STORAGE_KEY_BYTES) {
      throw new BadRequestException({ code: 'LOAN_CONTRACT_DOCUMENT_STORAGE_NAME_TOO_LONG' });
    }
    this.assertStorageKey(storageKey);
    return storageKey;
  }

  private isSafeFileName(fileName: string): boolean {
    return Boolean(fileName)
      && !INVALID_FILE_NAME_PATTERN.test(fileName)
      && !/[. ]$/.test(fileName)
      && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(fileName)
      && DOCUMENT_EXTENSION_PATTERN.test(fileName)
      && Buffer.byteLength(fileName, 'utf8') <= MAX_STORAGE_FILE_NAME_BYTES;
  }

  private isMissingFile(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
  }
}
