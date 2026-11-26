import { prisma } from '../config/prisma.js';

let ioInstance = null;

export function setSocketServer(io) {
  ioInstance = io;
}

export function getSocketServer() {
  return ioInstance;
}

/**
 * Persists a Notification & OutboxEvent inside an active Prisma transaction or standalone.
 * Call dispatchPostCommitEvents() AFTER the transaction commits.
 */
export async function queueNotificationAndEvent(
  tx,
  {
    tenantId,
    userIds = [],
    targetRoles = [],
    title,
    message,
    type = 'INFO',
    category = 'SYSTEM',
    entityType = null,
    entityId = null,
    eventName,
    payload = {},
  }
) {
  const notifications = [];

  for (const userId of userIds) {
    if (!userId) continue;
    notifications.push(
      await tx.notification.create({
        data: {
          tenantId,
          userId,
          title,
          message,
          type,
          category,
          entityType,
          entityId,
        },
      })
    );
  }

  for (const targetRole of targetRoles) {
    if (!targetRole) continue;
    notifications.push(
      await tx.notification.create({
        data: {
          tenantId,
          targetRole,
          title,
          message,
          type,
          category,
          entityType,
          entityId,
        },
      })
    );
  }

  const roomTargets = [
    ...userIds.filter(Boolean).map((id) => `user:${id}`),
    ...targetRoles.filter(Boolean).map((r) => `role:${tenantId}:${r}`),
    `tenant:${tenantId}`,
  ];

  const outbox = eventName
    ? await tx.outboxEvent.create({
        data: {
          tenantId,
          eventName,
          roomTargetsJson: [...new Set(roomTargets)],
          payloadJson: {
            ...payload,
            title,
            message,
            category,
            entityType,
            entityId,
            timestamp: new Date().toISOString(),
          },
          status: 'PENDING',
        },
      })
    : null;

  return { notifications, outbox };
}

/**
 * Emits Socket.IO events strictly AFTER database commit and updates OutboxEvent status.
 */
export async function dispatchOutboxEvents(outboxEvents = []) {
  const list = Array.isArray(outboxEvents) ? outboxEvents.filter(Boolean) : [outboxEvents].filter(Boolean);
  if (!list.length) return;

  for (const event of list) {
    try {
      if (ioInstance) {
        const rooms = Array.isArray(event.roomTargetsJson) ? event.roomTargetsJson : [];
        for (const room of rooms) {
          ioInstance.to(room).emit(event.eventName, event.payloadJson);
          ioInstance.to(room).emit('notification:new', event.payloadJson);
        }
      }
      await prisma.outboxEvent.update({
        where: { id: event.id },
        data: {
          status: ioInstance ? 'DISPATCHED' : 'PENDING',
          attempts: { increment: 1 },
          dispatchedAt: ioInstance ? new Date() : null,
        },
      });
    } catch (err) {
      await prisma.outboxEvent
        .update({
          where: { id: event.id },
          data: {
            status: 'FAILED',
            attempts: { increment: 1 },
            lastError: err.message,
          },
        })
        .catch(() => {});
    }
  }
}
