import axios from 'axios';

const API_BASE = import.meta.env.VITE_API_URL || '/api/v1';

export const api = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

let getAccessToken = () => null;
let onTokensRefreshed = () => {};
let onSessionExpired = () => {};

export function bindAuthInterceptors({ tokenGetter, onRefresh, onExpire }) {
  getAccessToken = tokenGetter;
  onTokensRefreshed = onRefresh;
  onSessionExpired = onExpire;
}

api.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshPromise = null;

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    if (
      error.response?.status === 401 &&
      !original?._retry &&
      !original?.url?.includes('/auth/login') &&
      !original?.url?.includes('/auth/refresh')
    ) {
      original._retry = true;
      try {
        if (!refreshPromise) {
          refreshPromise = axios
            .post(`${API_BASE}/auth/refresh`, {}, { withCredentials: true })
            .finally(() => {
              refreshPromise = null;
            });
        }
        const res = await refreshPromise;
        const { accessToken, user } = res.data.data;
        onTokensRefreshed({ accessToken, user });
        original.headers.Authorization = `Bearer ${accessToken}`;
        return api(original);
      } catch (refreshErr) {
        onSessionExpired();
        return Promise.reject(refreshErr);
      }
    }
    return Promise.reject(error);
  }
);
