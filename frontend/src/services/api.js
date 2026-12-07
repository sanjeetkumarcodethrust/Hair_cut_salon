import axios from 'axios';
import toast from 'react-hot-toast';
import store from '../redux/store';
import { logout, updateToken } from '../features/auth/authSlice';

const runtimeApiUrl =
  typeof window !== 'undefined' && window.__API_URL__
    ? window.__API_URL__
    : '';

const apiBaseURL =
  runtimeApiUrl ||
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV ? '/api' : 'https://hair-cut-salon-1.onrender.com/api');

const api = axios.create({
  baseURL: apiBaseURL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 45000,
});

const getStoredUserInfo = () => {
  try {
    const raw = localStorage.getItem('userInfo');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const isValidTokenString = (token) =>
  typeof token === 'string' &&
  token.trim().length > 0 &&
  token !== 'undefined' &&
  token !== 'null';

api.interceptors.request.use(
  (config) => {
    const userInfo = getStoredUserInfo();
    if (userInfo && isValidTokenString(userInfo.token)) {
      config.headers.Authorization = `Bearer ${userInfo.token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

let refreshPromise = null;

const attemptTokenRefresh = async () => {
  const userInfo = getStoredUserInfo();
  const res = await axios.post(
    `${apiBaseURL}/auth/refresh`,
    userInfo?.refreshToken ? { refreshToken: userInfo.refreshToken } : {},
    { withCredentials: true, timeout: 15000 }
  );
  const newToken = res.data?.token;
  if (!isValidTokenString(newToken)) {
    throw new Error('Refresh did not return a valid token');
  }
  store.dispatch(
    updateToken({
      token: newToken,
      refreshToken: res.data?.refreshToken,
    })
  );
  return newToken;
};

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const requestUrl = originalRequest?.url || '';
    const isAuthEndpoint = /\/auth\/(login|register|refresh|logout)/.test(requestUrl);

    if (
      error.response?.status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !isAuthEndpoint
    ) {
      originalRequest._retry = true;
      const userInfo = getStoredUserInfo();

      // Only attempt refresh if the client actually had a session/token
      if (userInfo) {
        try {
          if (!refreshPromise) {
            refreshPromise = attemptTokenRefresh().finally(() => {
              refreshPromise = null;
            });
          }
          const newToken = await refreshPromise;
          originalRequest.headers = originalRequest.headers || {};
          originalRequest.headers.Authorization = `Bearer ${newToken}`;
          return api(originalRequest);
        } catch {
          store.dispatch(logout());
        }
      } else {
        store.dispatch(logout());
      }
    }

    let customMessage = 'An unexpected error occurred.';

    if (error.code === 'ERR_NETWORK' || error.message === 'Network Error') {
      customMessage = 'Unable to connect to backend server. Please verify the server is running.';
      toast.error(customMessage, { id: 'network-error' });
    } else if (error.code === 'ECONNABORTED') {
      customMessage = 'Request timed out. Please try again.';
      toast.error(customMessage, { id: 'timeout-error' });
    } else if (error.response) {
      const { status, data } = error.response;
      if (status === 503) {
        customMessage = 'Backend service is currently unavailable or suspended.';
        toast.error(customMessage, { id: 'service-unavailable' });
      } else if (status === 401) {
        customMessage = 'Your session has expired. Please log in again.';
      } else if (status === 403) {
        customMessage = data?.message || 'You do not have permission to perform this action.';
      } else if (status === 404) {
        customMessage = 'The requested resource was not found.';
      } else if (status >= 500) {
        customMessage = 'Server error. Please try again later.';
        toast.error(customMessage, { id: 'server-error' });
      } else {
        customMessage = data?.message || customMessage;
      }
    }

    error.customMessage = customMessage;
    return Promise.reject(error);
  }
);

export default api;
