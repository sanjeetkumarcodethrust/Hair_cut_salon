import { createSlice } from '@reduxjs/toolkit';

const loadUserInfoFromStorage = () => {
  try {
    const raw = localStorage.getItem('userInfo');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    localStorage.removeItem('userInfo');
    return null;
  }
};

const initialState = {
  userInfo: loadUserInfoFromStorage(),
};

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setCredentials: (state, action) => {
      state.userInfo = action.payload;
      localStorage.setItem('userInfo', JSON.stringify(action.payload));
    },
    updateToken: (state, action) => {
      const { token, refreshToken } = action.payload || {};
      if (state.userInfo && token) {
        state.userInfo = {
          ...state.userInfo,
          token,
          ...(refreshToken ? { refreshToken } : {}),
        };
        localStorage.setItem('userInfo', JSON.stringify(state.userInfo));
      }
    },
    logout: (state) => {
      state.userInfo = null;
      localStorage.removeItem('userInfo');
    },
  },
});

export const { setCredentials, updateToken, logout } = authSlice.actions;
export default authSlice.reducer;
