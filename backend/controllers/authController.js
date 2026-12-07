import User from '../models/User.js';
import generateToken, { getCookieOptions } from '../utils/generateToken.js';
import { validatePassword } from '../utils/passwordValidator.js';
import jwt from 'jsonwebtoken';
import env from '../config/env.js';
import { isDatabaseConnected } from '../config/db.js';

// @desc    Register a new user
// @route   POST /api/auth/register
// @access  Public
export const registerUser = async (req, res) => {
  const { name, email, password, role, phone, referralCode } = req.body;

  const passwordValidation = validatePassword(password);
  if (!passwordValidation.isValid) {
    return res.status(400).json({ success: false, message: passwordValidation.message });
  }

  // Prevent clients from self-assigning the admin role
  const safeRole = ['customer', 'barber', 'owner'].includes(role) ? role : 'customer';

  try {
    const userExists = await User.findOne({ email });

    if (userExists) {
      return res.status(409).json({ success: false, message: 'User already exists' });
    }

    
    let referredBy = null;
    if (referralCode) {
       const referrer = await User.findOne({ referralCode: referralCode.toUpperCase().trim() });
       if (referrer) referredBy = referrer._id;
    }

    // Generate unique referral code for this user
    const newReferralCode = (name.substring(0, 4) + Math.floor(1000 + Math.random() * 9000)).toUpperCase().replace(/\s/g, '');
    
      const user = await User.create({
        referralCode: newReferralCode,
        referredBy,
      name,
      email,
      password,
      role: safeRole,
      phone,
    });

    if (user) {
      const { accessToken: token, refreshToken } = generateToken(res, user._id);
      res.status(201).json({
        success: true,
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        profileImage: user.profileImage,
        token,
        refreshToken,
      });
    } else {
      res.status(400).json({ success: false, message: 'Invalid user data' });
    }
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Auth user & get token
// @route   POST /api/auth/login
// @access  Public
export const loginUser = async (req, res) => {
  const { email, password } = req.body;

  if (!isDatabaseConnected()) {
    return res.status(503).json({
      success: false,
      message: 'Authentication service is unavailable. Check the backend database connection.',
    });
  }

  try {
    const user = await User.findOne({ email }).select('+password');

    if (user && (await user.matchPassword(password))) {
      const { accessToken: token, refreshToken } = generateToken(res, user._id);
      res.json({
        success: true,
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        profileImage: user.profileImage,
        token,
        refreshToken,
      });
    } else {
      res.status(401).json({ success: false, message: 'Invalid email or password' });
    }
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Logout user / clear cookie
// @route   POST /api/auth/logout
// @access  Public
export const logoutUser = (req, res) => {
  const clearOptions = {
    ...getCookieOptions(undefined),
    expires: new Date(0),
  };
  res.cookie('jwt', '', clearOptions);
  res.cookie('jwtRefresh', '', clearOptions);
  res.status(200).json({ success: true, message: 'Logged out successfully' });
};

// @desc    Get user profile
// @route   GET /api/auth/profile
// @access  Private
export const getUserProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);

    if (user) {
      res.json({
        success: true,
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        profileImage: user.profileImage,
        phone: user.phone,
      });
    } else {
      res.status(404).json({ success: false, message: 'User not found' });
    }
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Update user profile
// @route   PUT /api/auth/profile
// @access  Private
export const updateUserProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);

    if (user) {
      user.name = req.body.name || user.name;
      user.email = req.body.email || user.email;
      user.phone = req.body.phone || user.phone;
      user.address = req.body.address || user.address;
      user.gender = req.body.gender || user.gender;

      if (req.body.password) {
        const passwordValidation = validatePassword(req.body.password);
        if (!passwordValidation.isValid) {
          return res.status(400).json({ success: false, message: passwordValidation.message });
        }
        user.password = req.body.password;
      }

      const updatedUser = await user.save();

      res.json({
        success: true,
        _id: updatedUser._id,
        name: updatedUser.name,
        email: updatedUser.email,
        role: updatedUser.role,
        profileImage: updatedUser.profileImage,
        phone: updatedUser.phone,
      });
    } else {
      res.status(404).json({ success: false, message: 'User not found' });
    }
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Refresh access token
// @route   POST /api/auth/refresh
// @access  Public
export const refreshAccessToken = async (req, res) => {
  const refreshToken = req.cookies?.jwtRefresh || req.body?.refreshToken;

  if (!refreshToken) {
    return res.status(401).json({ success: false, message: 'Not authorized, no refresh token' });
  }

  try {
    const decoded = jwt.verify(refreshToken, env.jwtRefreshSecret || env.jwtSecret);
    const user = await User.findById(decoded.userId).select('-password');

    if (!user) {
      return res.status(401).json({ success: false, message: 'Not authorized, user not found' });
    }

    if (user.status === 'suspended') {
      return res.status(403).json({ success: false, message: 'Your account has been suspended' });
    }

    const { accessToken, refreshToken: newRefreshToken } = generateToken(res, user._id);

    res.status(200).json({
      success: true,
      token: accessToken,
      refreshToken: newRefreshToken,
      message: 'Access token refreshed successfully',
    });
  } catch (error) {
    res.status(401).json({ success: false, message: 'Not authorized, token invalid or expired' });
  }
};
