import jwt from 'jsonwebtoken';
import env from '../config/env.js';

export const getCookieOptions = (maxAge = 30 * 24 * 60 * 60 * 1000) => {
  const isProd = env.nodeEnv !== 'development';
  const sameSite = env.cookieSameSite || (isProd ? 'none' : 'lax');
  return {
    httpOnly: true,
    secure: isProd || sameSite === 'none',
    sameSite,
    path: '/',
    ...(maxAge !== undefined ? { maxAge } : {}),
  };
};

export const signAuthTokens = (userId) => {
  const accessToken = jwt.sign({ userId }, env.jwtSecret, {
    expiresIn: env.accessTokenExpiresIn,
  });

  const refreshToken = jwt.sign({ userId }, env.jwtRefreshSecret || env.jwtSecret, {
    expiresIn: env.refreshTokenExpiresIn,
  });

  return { accessToken, refreshToken };
};

const generateToken = (res, userId) => {
  const { accessToken, refreshToken } = signAuthTokens(userId);

  // Set Access Token Cookie
  res.cookie('jwt', accessToken, getCookieOptions(30 * 24 * 60 * 60 * 1000));

  // Set Refresh Token Cookie
  res.cookie('jwtRefresh', refreshToken, getCookieOptions(30 * 24 * 60 * 60 * 1000));

  return { accessToken, refreshToken };
};

export default generateToken;
