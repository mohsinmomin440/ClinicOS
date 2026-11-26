import { create } from 'zustand';
import { api, bindAuthInterceptors } from '../services/api.js';
import { useUiStore } from './useUiStore.js';

export const useAuthStore = create((set, get) => ({
  user: null,
  accessToken: null,
  isAuthenticated: false,
  isBootstrapping: true,

  setAuth: ({ accessToken, user }) => {
    if (user?.themePreference) {
      useUiStore.getState().setTheme(user.themePreference);
    }
    set({
      accessToken,
      user,
      isAuthenticated: Boolean(accessToken && user),
      isBootstrapping: false,
    });
  },

  clearAuth: () =>
    set({
      user: null,
      accessToken: null,
      isAuthenticated: false,
      isBootstrapping: false,
    }),

  bootstrap: async () => {
    try {
      const res = await api.post('/auth/refresh', {});
      const { accessToken, user } = res.data.data;
      get().setAuth({ accessToken, user });
    } catch {
      get().clearAuth();
    }
  },

  login: async (credentials) => {
    const res = await api.post('/auth/login', credentials);
    const { accessToken, user } = res.data.data;
    get().setAuth({ accessToken, user });
    return user;
  },

  logout: async () => {
    try {
      await api.post('/auth/logout', {});
    } catch {
      // ignore network failure on logout
    } finally {
      get().clearAuth();
    }
  },

  saveThemePreference: async (themePreference) => {
    useUiStore.getState().setTheme(themePreference);
    if (get().isAuthenticated) {
      try {
        await api.patch('/auth/preferences', { themePreference });
        set((s) => ({
          user: s.user ? { ...s.user, themePreference } : null,
        }));
      } catch {
        // non-blocking
      }
    }
  },

  hasPermission: (perm) => {
    const perms = get().user?.permissions || [];
    if (!perm) return true;
    if (Array.isArray(perm)) return perm.every((p) => perms.includes(p));
    return perms.includes(perm);
  },

  hasRole: (roleName) => {
    const roles = get().user?.roles || [];
    if (Array.isArray(roleName)) return roleName.some((r) => roles.includes(r));
    return roles.includes(roleName);
  },
}));

bindAuthInterceptors({
  tokenGetter: () => useAuthStore.getState().accessToken,
  onRefresh: ({ accessToken, user }) => useAuthStore.getState().setAuth({ accessToken, user }),
  onExpire: () => useAuthStore.getState().clearAuth(),
});
