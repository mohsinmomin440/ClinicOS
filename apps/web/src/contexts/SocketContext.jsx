import { createContext, useContext, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '../store/useAuthStore.js';
import { useUiStore } from '../store/useUiStore.js';
import { api } from '../services/api.js';

const SocketContext = createContext({ socket: null, isConnected: false });

export function SocketProvider({ children }) {
  const { accessToken, isAuthenticated } = useAuthStore();
  const { addToast, setUnreadCount } = useUiStore();
  const queryClient = useQueryClient();
  const [socket, setSocket] = useState(null);
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    if (!isAuthenticated || !accessToken) {
      setSocket(null);
      setIsConnected(false);
      return undefined;
    }

    let client = null;
    let pollTimer = null;
    let cancelled = false;

    const syncNotifications = async () => {
      try {
        const res = await api.get('/notifications');
        setUnreadCount(res.data?.data?.unreadCount ?? 0);
      } catch {
        // ignore
      }
    };

    const refreshDomainQueries = () => {
      syncNotifications();
      for (const key of ['notifications', 'dashboard', 'queue', 'appointments', 'laboratory', 'pharmacy', 'ipd', 'billing']) {
        queryClient.invalidateQueries({ queryKey: [key] });
      }
    };

    async function initRealtime() {
      let mode = 'SOCKET_IO';
      try {
        const health = await api.get('/health');
        mode = health.data?.data?.integrations?.realtime?.mode || 'SOCKET_IO';
      } catch {
        // Fall back to Socket.IO if health check isn't explicit
      }

      if (cancelled) return;

      if (mode === 'SERVERLESS_POLLING') {
        syncNotifications();
        pollTimer = setInterval(() => {
          if (typeof document === 'undefined' || document.visibilityState === 'visible') {
            refreshDomainQueries();
          }
        }, 20000);
        return;
      }

      const socketUrl = import.meta.env.VITE_SOCKET_URL || window.location.origin;
      client = io(socketUrl, {
        auth: { token: accessToken },
        withCredentials: true,
        reconnection: true,
        reconnectionDelay: 1500,
      });

      client.on('connect', () => {
        setIsConnected(true);
        syncNotifications();
      });

      client.on('disconnect', () => {
        setIsConnected(false);
      });

      client.on('notification:new', (payload) => {
        if (payload?.title) {
          addToast({
            title: payload.title,
            message: payload.message || '',
            type: payload.type === 'ALERT' ? 'warning' : 'info',
          });
        }
        queryClient.invalidateQueries({ queryKey: ['notifications'] });
        queryClient.invalidateQueries({ queryKey: ['dashboard'] });
        syncNotifications();
      });

      const invalidateMap = [
        ['appointment:booked', ['appointments', 'dashboard']],
        ['appointment:status_changed', ['appointments', 'queue', 'dashboard']],
        ['queue:updated', ['queue', 'opd', 'appointments', 'dashboard']],
        ['consultation:updated', ['opd', 'appointments', 'billing', 'dashboard']],
        ['lab:order_created', ['laboratory', 'dashboard']],
        ['lab:sample_collected', ['laboratory']],
        ['lab:results_entered', ['laboratory', 'dashboard']],
        ['lab:report_verified', ['laboratory', 'portal', 'dashboard']],
        ['prescription:signed', ['prescriptions', 'pharmacy', 'portal']],
        ['pharmacy:dispensed', ['pharmacy', 'inventory', 'billing', 'dashboard']],
        ['bed:status_changed', ['ipd', 'dashboard']],
        ['payment:received', ['billing', 'portal', 'dashboard']],
      ];

      for (const [evtName, keys] of invalidateMap) {
        client.on(evtName, () => {
          for (const k of keys) {
            queryClient.invalidateQueries({ queryKey: [k] });
          }
        });
      }

      setSocket(client);
    }

    initRealtime();

    return () => {
      cancelled = true;
      if (pollTimer) clearInterval(pollTimer);
      if (client) client.disconnect();
      setSocket(null);
      setIsConnected(false);
    };
  }, [isAuthenticated, accessToken, addToast, queryClient, setUnreadCount]);

  return (
    <SocketContext.Provider value={{ socket, isConnected }}>{children}</SocketContext.Provider>
  );
}

export function useSocket() {
  return useContext(SocketContext);
}
