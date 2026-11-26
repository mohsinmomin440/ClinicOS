import { ZodError } from 'zod';
import { AppError } from '../utils/errors.js';

export function notFoundHandler(req, res) {
  return res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
    code: 'ROUTE_NOT_FOUND',
  });
}

export function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      message: err.message,
      code: err.code,
      ...(err.details ? { details: err.details } : {}),
    });
  }

  if (err instanceof ZodError) {
    return res.status(400).json({
      success: false,
      message: 'Input validation failed',
      code: 'VALIDATION_ERROR',
      details: err.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    });
  }

  // Prisma known request errors
  if (err?.code === 'P2002') {
    const target = Array.isArray(err.meta?.target) ? err.meta.target.join(', ') : err.meta?.target;
    return res.status(409).json({
      success: false,
      message: `Duplicate record conflict${target ? ` on ${target}` : ''}`,
      code: 'UNIQUE_CONSTRAINT_VIOLATION',
    });
  }

  if (err?.code === 'P2025') {
    return res.status(404).json({
      success: false,
      message: 'Requested record does not exist',
      code: 'RECORD_NOT_FOUND',
    });
  }

  if (err?.code === 'P2034') {
    return res.status(409).json({
      success: false,
      message: 'Concurrent modification conflict; please retry the operation',
      code: 'TRANSACTION_CONFLICT',
    });
  }

  if (err?.name === 'MulterError') {
    return res.status(400).json({
      success: false,
      message: err.message || 'File upload failed',
      code: `UPLOAD_${err.code || 'ERROR'}`,
    });
  }

  if (err?.name === 'JsonWebTokenError' || err?.name === 'TokenExpiredError') {
    return res.status(401).json({
      success: false,
      message: 'Invalid or expired authentication token',
      code: 'INVALID_TOKEN',
    });
  }

  console.error('[ClinicOS API Unhandled Error]', {
    path: req?.originalUrl,
    method: req?.method,
    message: err?.message,
    stack: process.env.NODE_ENV === 'development' ? err?.stack : undefined,
  });

  return res.status(500).json({
    success: false,
    message: 'An unexpected internal server error occurred',
    code: 'INTERNAL_SERVER_ERROR',
  });
}
