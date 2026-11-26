import { Router } from 'express';
import { prisma } from '../../config/prisma.js';
import { authenticate } from '../../middleware/auth.js';
import { asyncHandler, sendSuccess, NotFoundError } from '../../utils/errors.js';

const router = Router();
router.use(authenticate);

function notificationWhere(req) {
  const orConds = [{ userId: req.user.id }];
  if (req.user.roles?.length) {
    orConds.push({
      AND: [{ userId: null }, { targetRole: { in: req.user.roles } }],
    });
  }
  return {
    tenantId: req.tenantId,
    OR: orConds,
  };
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const baseWhere = notificationWhere(req);
    const since = req.query.since ? new Date(req.query.since) : null;
    const where = since && !Number.isNaN(since.getTime())
      ? { ...baseWhere, createdAt: { gt: since } }
      : baseWhere;

    const [items, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      prisma.notification.count({
        where: { ...baseWhere, isRead: false },
      }),
    ]);

    return sendSuccess(res, {
      message: 'Notifications loaded',
      data: { items, unreadCount },
    });
  })
);

router.patch(
  '/:id/read',
  asyncHandler(async (req, res) => {
    const existing = await prisma.notification.findFirst({
      where: { id: req.params.id, ...notificationWhere(req) },
    });
    if (!existing) throw new NotFoundError('Notification not found');

    const updated = await prisma.notification.update({
      where: { id: existing.id },
      data: { isRead: true, readAt: new Date() },
    });
    return sendSuccess(res, { message: 'Notification marked as read', data: updated });
  })
);

router.post(
  '/mark-all-read',
  asyncHandler(async (req, res) => {
    const result = await prisma.notification.updateMany({
      where: { ...notificationWhere(req), isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    return sendSuccess(res, {
      message: 'All notifications marked as read',
      data: { updatedCount: result.count },
    });
  })
);

export default router;
