import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const apiRoot = path.resolve(__dirname, '..', '..');
const repoRoot = path.resolve(apiRoot, '..', '..');

// Load root .env first, then apps/api/.env override if present
dotenv.config({ path: path.join(repoRoot, '.env') });
dotenv.config({ path: path.join(apiRoot, '.env'), override: true });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  DIRECT_URL: z.string().optional(),
  REDIS_URL: z.string().optional().default(''),
  JWT_ACCESS_SECRET: z
    .string()
    .min(16, 'JWT_ACCESS_SECRET must be at least 16 characters')
    .default('clinicos-dev-access-secret-key-change-me'),
  JWT_REFRESH_SECRET: z
    .string()
    .min(16, 'JWT_REFRESH_SECRET must be at least 16 characters')
    .default('clinicos-dev-refresh-secret-key-change-me'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_DAYS: z.coerce.number().int().positive().default(7),
  CLIENT_URL: z.string().default('http://localhost:5173'),
  API_URL: z.string().default('http://localhost:5000'),
  RAZORPAY_KEY_ID: z.string().optional().default(''),
  RAZORPAY_KEY_SECRET: z.string().optional().default(''),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional().default(''),
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().optional().default(587),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASSWORD: z.string().optional().default(''),
  SMTP_FROM: z.string().optional().default('ClinicOS <noreply@clinicos.local>'),
  SMS_PROVIDER: z.string().optional().default(''),
  SMS_API_KEY: z.string().optional().default(''),
  WHATSAPP_API_URL: z.string().optional().default(''),
  WHATSAPP_API_TOKEN: z.string().optional().default(''),
  S3_ENDPOINT: z.string().optional().default(''),
  S3_REGION: z.string().optional().default('ap-south-1'),
  S3_BUCKET: z.string().optional().default(''),
  S3_ACCESS_KEY: z.string().optional().default(''),
  S3_SECRET_KEY: z.string().optional().default(''),
  BLOB_READ_WRITE_TOKEN: z.string().optional().default(''),
  BLOB_STORE_ID: z.string().optional().default(''),
  MAX_UPLOAD_SIZE_MB: z.coerce.number().positive().default(10),
  BCRYPT_ROUNDS: z.coerce.number().int().min(8).max(14).default(10),
  COOKIE_SECURE: z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((v) => v === true || v === 'true'),
});

export function loadEnv(overrides = {}) {
  const merged = { ...process.env, ...overrides };
  if (!merged.DATABASE_URL && merged.NODE_ENV !== 'production') {
    merged.DATABASE_URL = 'postgresql://clinicos:clinicos_dev_pass@localhost:5432/clinicos?schema=public';
  }
  if (merged.VERCEL === '1') {
    const host = merged.VERCEL_PROJECT_PRODUCTION_URL || merged.VERCEL_URL;
    if (host && (!merged.CLIENT_URL || merged.CLIENT_URL === 'http://localhost:5173')) {
      merged.CLIENT_URL = `https://${host}`;
    }
    if (host && (!merged.API_URL || merged.API_URL === 'http://localhost:5000')) {
      merged.API_URL = `https://${host}`;
    }
    if (merged.COOKIE_SECURE === undefined) {
      merged.COOKIE_SECURE = 'true';
    }
  }
  const parsed = envSchema.safeParse(merged);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`[ClinicOS Startup Error] Invalid environment configuration:\n${formatted}`);
  }

  const data = parsed.data;
  if (data.NODE_ENV === 'production') {
    if (
      data.JWT_ACCESS_SECRET.includes('change-me') ||
      data.JWT_ACCESS_SECRET.length < 32 ||
      data.JWT_REFRESH_SECRET.includes('change-me') ||
      data.JWT_REFRESH_SECRET.length < 32
    ) {
      throw new Error(
        '[ClinicOS Startup Error] Weak JWT secrets are forbidden in production. Provide 32+ char JWT_ACCESS_SECRET and JWT_REFRESH_SECRET.'
      );
    }
  }

  return {
    ...data,
    integrations: {
      razorpayConfigured: Boolean(data.RAZORPAY_KEY_ID && data.RAZORPAY_KEY_SECRET),
      razorpayWebhookConfigured: Boolean(data.RAZORPAY_WEBHOOK_SECRET),
      smtpConfigured: Boolean(data.SMTP_HOST && data.SMTP_USER && data.SMTP_PASSWORD),
      smsConfigured: Boolean(data.SMS_PROVIDER && data.SMS_API_KEY),
      whatsappConfigured: Boolean(data.WHATSAPP_API_URL && data.WHATSAPP_API_TOKEN),
      s3Configured: Boolean(data.S3_ENDPOINT && data.S3_BUCKET && data.S3_ACCESS_KEY && data.S3_SECRET_KEY),
      vercelBlobConfigured: Boolean(data.BLOB_READ_WRITE_TOKEN || data.BLOB_STORE_ID),
    },
  };
}

export const env = loadEnv();
export const paths = { apiRoot, repoRoot };
