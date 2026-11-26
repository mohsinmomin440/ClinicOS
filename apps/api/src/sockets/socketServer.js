import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { setSocketServer } from '../services/realtimeService.js';

export function initSocketServer(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: env.CLIENT_URL.split(',').map((s) => s.trim()),
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, '');
      if (!token) {
        return next(new Error('Socket authentication token missing'));
      }
      const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET);
      const user = await prisma.user.findUnique({
        where: { id: decoded.sub },
        include: { roles: { include: { role: true } } },
      });
      if (!user || !user.isActive || user.tenantId !== decoded.tenantId) {
        return next(new Error('Invalid socket user'));
      }
      socket.user = {
        id: user.id,
        tenantId: user.tenantId,
        roles: user.roles.map((r) => r.role.name),
      };
      return next();
    } catch (err) {
      return next(new Error(`Socket authentication failed: ${err.message}`));
    }
  });

  io.on('connection', (socket) => {
    const { id: userId, tenantId, roles } = socket.user;
    socket.join(`tenant:${tenantId}`);
    socket.join(`user:${userId}`);
    for (const role of roles) {
      socket.join(`role:${tenantId}:${role}`);
    }

    socket.emit('connected', {
      userId,
      tenantId,
      roles,
      connectedAt: new Date().toISOString(),
    });
  });

  setSocketServer(io);
  return io;
}
