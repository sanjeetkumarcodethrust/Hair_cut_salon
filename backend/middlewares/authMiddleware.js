import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import env from '../config/env.js';

const extractBearerToken = (authHeader) => {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const candidate = authHeader.slice(7).trim();
  if (!candidate || candidate === 'undefined' || candidate === 'null') return null;
  return candidate;
};

const getTokenCandidates = (req) => {
  const candidates = [];
  const bearerToken = extractBearerToken(req.headers.authorization);
  const cookieToken = req.cookies?.jwt && req.cookies.jwt !== 'undefined' && req.cookies.jwt !== 'null'
    ? req.cookies.jwt
    : null;

  // Prefer explicit Authorization header over cookies so stale cookies never override a fresh login
  if (bearerToken) candidates.push(bearerToken);
  if (cookieToken && cookieToken !== bearerToken) candidates.push(cookieToken);
  return candidates;
};

// @desc  Verify JWT from Authorization header or HttpOnly cookie and attach user to request
// @alias authenticateUser (exported below)
export const protect = async (req, res, next) => {
  const candidates = getTokenCandidates(req);

  if (candidates.length === 0) {
    return res.status(401).json({ success: false, message: 'Not authorized, no token. Please sign in.' });
  }

  let verifiedUser = null;
  let lastError = null;

  for (const token of candidates) {
    try {
      const decoded = jwt.verify(token, env.jwtSecret);
      const user = await User.findById(decoded.userId).select('-password');
      if (user) {
        verifiedUser = user;
        break;
      }
    } catch (error) {
      lastError = error;
    }
  }

  if (!verifiedUser) {
    const message = lastError
      ? 'Not authorized, token invalid or expired'
      : 'Not authorized, user not found';
    return res.status(401).json({ success: false, message });
  }

  if (verifiedUser.status === 'suspended') {
    return res.status(403).json({ success: false, message: 'Your account has been suspended' });
  }

  req.user = verifiedUser;
  next();
};

// @desc  Restrict access to specific roles — must run after protect
// @alias authorizeRoles (exported below)
export const authorize = (...roles) => {
  return (req, res, next) => {
    // Guard: protect must run first
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Not authorized, please log in' });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Role '${req.user.role}' is not authorized to access this route`,
      });
    }

    next();
  };
};

// Aliases matching the spec naming convention
export const authenticateUser = protect;
export const authorizeRoles = authorize;

export const optionalAuth = async (req, res, next) => {
  const candidates = getTokenCandidates(req);
  for (const token of candidates) {
    try {
      const decoded = jwt.verify(token, env.jwtSecret);
      const user = await User.findById(decoded.userId).select('-password');
      if (user && user.status !== 'suspended') {
        req.user = user;
        break;
      }
    } catch {
      // ignore invalid optional auth tokens
    }
  }
  next();
};
