import { create } from 'zustand';

function applyThemeClass(theme) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  try {
    localStorage.setItem('clinicos-theme-ui', theme);
  } catch {
    // ignore storage quota errors
  }
}

function getInitialTheme() {
  try {
    const saved = localStorage.getItem('clinicos-theme-ui');
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore
  }
  return 'light';
}

const initialTheme = getInitialTheme();
applyThemeClass(initialTheme);

export const useUiStore = create((set, get) => ({
  theme: initialTheme,
  sidebarCollapsed: false,
  mobileDrawerOpen: false,
  searchModalOpen: false,
  unreadCount: 0,
  toasts: [],

  setTheme: (theme) => {
    applyThemeClass(theme);
    set({ theme });
  },

  toggleTheme: () => {
    const next = get().theme === 'dark' ? 'light' : 'dark';
    applyThemeClass(next);
    set({ theme: next });
    return next;
  },

  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setMobileDrawerOpen: (open) => set({ mobileDrawerOpen: open }),
  setSearchModalOpen: (open) => set({ searchModalOpen: open }),
  setUnreadCount: (unreadCount) => set({ unreadCount }),

  addToast: ({ title, message, type = 'info' }) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((s) => ({
      toasts: [...s.toasts.slice(-3), { id, title, message, type }],
    }));
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 4500);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
