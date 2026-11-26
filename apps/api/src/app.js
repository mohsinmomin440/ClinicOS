import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { env, paths } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { getSystemIntegrationStatuses } from './services/integrationsService.js';
import { getQueueStats } from './jobs/queueManager.js';
import { sendSuccess } from './utils/errors.js';

import authRoutes from './modules/auth/auth.routes.js';
import adminRoutes from './modules/admin/admin.routes.js';
import doctorsRoutes from './modules/doctors/doctors.routes.js';
import staffRoutes from './modules/staff/staff.routes.js';
import patientsRoutes from './modules/patients/patients.routes.js';
import appointmentsRoutes from './modules/appointments/appointments.routes.js';
import opdRoutes from './modules/opd/opd.routes.js';
import prescriptionsRoutes from './modules/prescriptions/prescriptions.routes.js';
import laboratoryRoutes from './modules/laboratory/laboratory.routes.js';
import pharmacyRoutes from './modules/pharmacy/pharmacy.routes.js';
import inventoryRoutes from './modules/inventory/inventory.routes.js';
import ipdRoutes from './modules/ipd/ipd.routes.js';
import nursingRoutes from './modules/nursing/nursing.routes.js';
import billingRoutes from './modules/billing/billing.routes.js';
import insuranceRoutes from './modules/insurance/insurance.routes.js';
import notificationsRoutes from './modules/notifications/notifications.routes.js';
import dashboardRoutes from './modules/dashboard/dashboard.routes.js';
import reportsRoutes from './modules/reports/reports.routes.js';
import portalRoutes from './modules/portal/portal.routes.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  const allowedOrigins = new Set(env.CLIENT_URL.split(',').map((o) => o.trim()).filter(Boolean));
  for (const host of [
    process.env.VERCEL_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
  ]) {
    if (host) allowedOrigins.add(`https://${host}`);
  }
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.has(origin)) {
          return callback(null, true);
        }
        return callback(new Error(`Origin ${origin} not allowed by CORS`));
      },
      credentials: true,
    })
  );

  app.use(
    rateLimit({
      windowMs: 15 * 60 * 1000,
      max: env.NODE_ENV === 'test' ? 5000 : 1200,
      standardHeaders: true,
      legacyHeaders: false,
    })
  );

  app.use(
    express.json({
      limit: '5mb',
      verify: (req, _res, buf) => {
        if (req.originalUrl.includes('/webhooks/razorpay')) {
          req.rawBody = buf.toString('utf8');
        }
      },
    })
  );
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());

  // Health & Integration Diagnostics
  app.get('/api/v1/health', async (_req, res) => {
    const integrations = await getSystemIntegrationStatuses();
    const ok = integrations.database.status === 'CONNECTED';
    return res.status(ok ? 200 : 503).json({
      success: ok,
      message: ok ? 'ClinicOS API healthy' : 'Database unavailable',
      data: {
        service: 'clinicos-api',
        uptimeSeconds: Math.round(process.uptime()),
        integrations,
      },
    });
  });

  app.get('/api/v1/system/integrations', async (_req, res) => {
    const [integrations, queues] = await Promise.all([
      getSystemIntegrationStatuses(),
      getQueueStats(),
    ]);
    return sendSuccess(res, {
      message: 'Integration and queue diagnostics',
      data: { integrations, queues },
    });
  });

  // Core API v1 Modules
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/admin', adminRoutes);
  app.use('/api/v1/doctors', doctorsRoutes);
  app.use('/api/v1/staff', staffRoutes);
  app.use('/api/v1/patients', patientsRoutes);
  app.use('/api/v1/appointments', appointmentsRoutes);
  app.use('/api/v1/opd', opdRoutes);
  app.use('/api/v1/prescriptions', prescriptionsRoutes);
  app.use('/api/v1/laboratory', laboratoryRoutes);
  app.use('/api/v1/pharmacy', pharmacyRoutes);
  app.use('/api/v1/inventory', inventoryRoutes);
  app.use('/api/v1/ipd', ipdRoutes);
  app.use('/api/v1/nursing', nursingRoutes);
  app.use('/api/v1/billing', billingRoutes);
  app.use('/api/v1/insurance', insuranceRoutes);
  app.use('/api/v1/notifications', notificationsRoutes);
  app.use('/api/v1/dashboard', dashboardRoutes);
  app.use('/api/v1/reports', reportsRoutes);
  app.use('/api/v1/portal', portalRoutes);

  // Serve built production React SPA when present in production or SERVE_WEB=true (non-Vercel standalone runtime)
  const webDistDir = path.resolve(paths.repoRoot, 'apps', 'web', 'dist');
  const shouldServeSpa =
    process.env.VERCEL !== '1' &&
    (env.NODE_ENV === 'production' || process.env.SERVE_WEB === 'true') &&
    fs.existsSync(path.join(webDistDir, 'index.html'));

  if (shouldServeSpa) {
    app.use(express.static(webDistDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      return res.sendFile(path.join(webDistDir, 'index.html'));
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
