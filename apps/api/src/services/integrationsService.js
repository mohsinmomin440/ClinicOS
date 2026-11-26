import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { checkDatabaseHealth } from '../config/prisma.js';
import { getRedisHealth } from '../config/redis.js';

let mailTransporter = null;

function getMailTransporter() {
  if (!env.integrations.smtpConfigured) return null;
  if (!mailTransporter) {
    mailTransporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASSWORD,
      },
    });
  }
  return mailTransporter;
}

export async function sendTransactionalEmail({ to, subject, html, text }) {
  const transporter = getMailTransporter();
  if (!transporter) {
    return {
      sent: false,
      status: 'NOT_CONFIGURED',
      message: 'SMTP credentials are not configured. Email was not sent.',
    };
  }
  const info = await transporter.sendMail({
    from: env.SMTP_FROM,
    to,
    subject,
    html,
    text,
  });
  return {
    sent: true,
    status: 'SENT',
    messageId: info.messageId,
  };
}

export async function sendSmsOrWhatsapp({ channel = 'SMS', to, message }) {
  if (channel === 'WHATSAPP') {
    if (!env.integrations.whatsappConfigured) {
      return {
        sent: false,
        status: 'NOT_CONFIGURED',
        message: 'WhatsApp provider credentials are not configured.',
      };
    }
    const resp = await fetch(env.WHATSAPP_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.WHATSAPP_API_TOKEN}`,
      },
      body: JSON.stringify({ to, message }),
    });
    if (!resp.ok) {
      return { sent: false, status: 'FAILED', message: `Provider HTTP ${resp.status}` };
    }
    return { sent: true, status: 'SENT' };
  }

  if (!env.integrations.smsConfigured) {
    return {
      sent: false,
      status: 'NOT_CONFIGURED',
      message: 'SMS provider credentials are not configured.',
    };
  }
  return {
    sent: false,
    status: 'NOT_CONFIGURED',
    message: `SMS provider '${env.SMS_PROVIDER}' requires endpoint adapter configuration.`,
  };
}

export async function createRazorpayOrder({ amountPaise, receipt, notes = {} }) {
  if (!env.integrations.razorpayConfigured) {
    return {
      configured: false,
      status: 'NOT_CONFIGURED',
      message: 'Razorpay credentials (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are not configured.',
    };
  }

  const authHeader = Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString('base64');
  const response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Basic ${authHeader}`,
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: 'INR',
      receipt,
      notes,
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Razorpay order creation failed: ${response.status} ${body}`);
  }
  const order = await response.json();
  return {
    configured: true,
    status: 'CREATED',
    order,
    keyId: env.RAZORPAY_KEY_ID,
  };
}

export function verifyRazorpayPaymentSignature({ orderId, paymentId, signature, secret = env.RAZORPAY_KEY_SECRET }) {
  if (!secret || !orderId || !paymentId || !signature) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
  } catch {
    return false;
  }
}

export function verifyRazorpayWebhookSignature({ rawBody, signature, secret = env.RAZORPAY_WEBHOOK_SECRET }) {
  if (!secret || !rawBody || !signature) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
  } catch {
    return false;
  }
}

export async function getSystemIntegrationStatuses() {
  const [database, redis] = await Promise.all([checkDatabaseHealth(), getRedisHealth()]);
  const isServerless = process.env.VERCEL === '1';
  let storageProvider = 'LOCAL_PRIVATE_VAULT';
  let storageStatus = isServerless ? 'NOT_CONFIGURED' : 'LOCAL_FALLBACK';
  if (env.integrations.s3Configured) {
    storageProvider = 'S3';
    storageStatus = 'CONFIGURED';
  } else if (env.integrations.vercelBlobConfigured) {
    storageProvider = 'VERCEL_BLOB';
    storageStatus = 'CONFIGURED';
  }

  return {
    database,
    redis,
    realtime: {
      mode: isServerless ? 'SERVERLESS_POLLING' : 'SOCKET_IO',
    },
    bullmq: {
      status: isServerless
        ? 'SERVERLESS_ON_DEMAND'
        : redis.status === 'CONNECTED'
          ? 'ACTIVE'
          : 'DEGRADED_NO_REDIS',
    },
    storage: {
      provider: storageProvider,
      status: storageStatus,
    },
    razorpay: {
      status: env.integrations.razorpayConfigured ? 'CONFIGURED' : 'NOT_CONFIGURED',
      webhookSecretConfigured: env.integrations.razorpayWebhookConfigured,
      mode: env.RAZORPAY_KEY_ID?.startsWith('rzp_live_') ? 'LIVE' : 'TEST',
    },
    smtp: {
      status: env.integrations.smtpConfigured ? 'CONFIGURED' : 'NOT_CONFIGURED',
    },
    sms: {
      status: env.integrations.smsConfigured ? 'CONFIGURED' : 'NOT_CONFIGURED',
    },
    whatsapp: {
      status: env.integrations.whatsappConfigured ? 'CONFIGURED' : 'NOT_CONFIGURED',
    },
  };
}
