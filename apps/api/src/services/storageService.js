import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { put, get as getBlob, del as delBlob } from '@vercel/blob';
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { env, paths } from '../config/env.js';
import { ValidationError, NotFoundError } from '../utils/errors.js';

const VAULT_ROOT = path.join(paths.apiRoot, 'private_uploads');

export const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'text/plain',
]);

let s3Client = null;
function getS3Client() {
  if (!env.integrations.s3Configured) return null;
  if (!s3Client) {
    s3Client = new S3Client({
      endpoint: env.S3_ENDPOINT,
      region: env.S3_REGION || 'ap-south-1',
      forcePathStyle: true,
      credentials: {
        accessKeyId: env.S3_ACCESS_KEY,
        secretAccessKey: env.S3_SECRET_KEY,
      },
    });
  }
  return s3Client;
}

export function validateUploadedFile(file) {
  if (!file) {
    throw new ValidationError('No file provided', null, 'FILE_REQUIRED');
  }
  if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
    throw new ValidationError(
      `Unsupported file type (${file.mimetype}). Allowed: PDF, JPEG, PNG, WEBP, TXT.`,
      null,
      'INVALID_FILE_TYPE'
    );
  }
  const maxBytes = env.MAX_UPLOAD_SIZE_MB * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new ValidationError(
      `File exceeds maximum size of ${env.MAX_UPLOAD_SIZE_MB}MB`,
      null,
      'FILE_TOO_LARGE'
    );
  }
}

export async function storePrivateDocument({ tenantId, patientId, file }) {
  validateUploadedFile(file);

  const checksumSha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');
  const safeExt = path.extname(file.originalname || '').replace(/[^a-zA-Z0-9.]/g, '').slice(0, 10) || '.bin';
  const storageKey = `${tenantId}/${patientId}/${Date.now()}-${crypto.randomUUID()}${safeExt}`;

  const client = getS3Client();
  if (client) {
    await client.send(
      new PutObjectCommand({
        Bucket: env.S3_BUCKET,
        Key: storageKey,
        Body: file.buffer,
        ContentType: file.mimetype,
        ACL: 'private',
      })
    );
    return {
      storageProvider: 'S3',
      storageKey,
      checksumSha256,
    };
  }

  const blobAuth = env.BLOB_READ_WRITE_TOKEN ? { token: env.BLOB_READ_WRITE_TOKEN } : {};

  if (env.integrations.vercelBlobConfigured) {
    const blob = await put(storageKey, file.buffer, {
      access: 'private',
      contentType: file.mimetype,
      addRandomSuffix: false,
      ...blobAuth,
    });
    return {
      storageProvider: 'VERCEL_BLOB',
      storageKey: blob.pathname || storageKey,
      checksumSha256,
    };
  }

  if (process.env.VERCEL === '1') {
    throw new ValidationError(
      'Private cloud document storage (Vercel Blob or S3) is not configured.',
      null,
      'STORAGE_NOT_CONFIGURED'
    );
  }

  const destPath = path.join(VAULT_ROOT, storageKey);
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, file.buffer);

  return {
    storageProvider: 'LOCAL_VAULT',
    storageKey,
    checksumSha256,
  };
}

export async function readPrivateDocumentStream({ storageProvider, storageKey }) {
  if (storageProvider === 'S3') {
    const client = getS3Client();
    if (!client) {
      throw new NotFoundError('S3 storage is currently unconfigured', 'STORAGE_UNAVAILABLE');
    }
    const response = await client.send(
      new GetObjectCommand({
        Bucket: env.S3_BUCKET,
        Key: storageKey,
      })
    );
    return response.Body;
  }

  if (storageProvider === 'VERCEL_BLOB') {
    if (!env.integrations.vercelBlobConfigured) {
      throw new NotFoundError('Vercel Blob storage is currently unconfigured', 'STORAGE_UNAVAILABLE');
    }
    const blobAuth = env.BLOB_READ_WRITE_TOKEN ? { token: env.BLOB_READ_WRITE_TOKEN } : {};
    const result = await getBlob(storageKey, {
      access: 'private',
      ...blobAuth,
    });
    if (result?.statusCode !== 200 || !result.stream) {
      throw new NotFoundError('Document binary not found in Vercel Blob storage', 'FILE_NOT_FOUND');
    }
    return Readable.fromWeb(result.stream);
  }

  const normalizedKey = path.normalize(storageKey).replace(/^(\.\.(\/|\\|$))+/, '');
  const fullPath = path.resolve(VAULT_ROOT, normalizedKey);
  if (!fullPath.startsWith(path.resolve(VAULT_ROOT)) || !fs.existsSync(fullPath)) {
    throw new NotFoundError('Document binary not found in private vault', 'FILE_NOT_FOUND');
  }
  return fs.createReadStream(fullPath);
}

export async function deletePrivateDocument({ storageProvider, storageKey }) {
  if (storageProvider === 'S3') {
    const client = getS3Client();
    if (client) {
      await client.send(
        new DeleteObjectCommand({
          Bucket: env.S3_BUCKET,
          Key: storageKey,
        })
      );
    }
    return;
  }

  if (storageProvider === 'VERCEL_BLOB') {
    if (env.integrations.vercelBlobConfigured) {
      const blobAuth = env.BLOB_READ_WRITE_TOKEN ? { token: env.BLOB_READ_WRITE_TOKEN } : {};
      await delBlob(storageKey, blobAuth);
    }
    return;
  }

  const normalizedKey = path.normalize(storageKey).replace(/^(\.\.(\/|\\|$))+/, '');
  const fullPath = path.resolve(VAULT_ROOT, normalizedKey);
  if (fullPath.startsWith(path.resolve(VAULT_ROOT)) && fs.existsSync(fullPath)) {
    fs.unlinkSync(fullPath);
  }
}
