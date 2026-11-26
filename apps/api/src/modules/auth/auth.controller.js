import { env } from '../../config/env.js';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import {
  loginUser,
  rotateRefreshToken,
  logoutSession,
  getCurrentUserProfile,
  updateMyPreferences,
  changeMyPassword,
  requestPasswordReset,
  resetPasswordWithToken,
  listUserSessions,
  revokeUserSession,
  getSetupStatus,
  initializeHospitalSetup,
} from './auth.service.js';

export const setupStatus = asyncHandler(async (_req, res) => {
  const data = await getSetupStatus();
  return sendSuccess(res, { message: 'Setup status checked', data });
});

export const setupHospital = asyncHandler(async (req, res) => {
  const result = await initializeHospitalSetup({
    ...req.body,
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
  });
  setRefreshCookie(res, result.refreshToken, result.expiresAt);
  return sendSuccess(res, {
    statusCode: 201,
    message: 'Hospital workspace initialized successfully',
    data: {
      accessToken: result.accessToken,
      user: result.user,
    },
  });
});

const REFRESH_COOKIE_NAME = 'clinicos_refresh';

function setRefreshCookie(res, refreshToken, expiresAt) {
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.COOKIE_SECURE,
    expires: expiresAt,
    path: '/api/v1/auth',
  });
}

export const login = asyncHandler(async (req, res) => {
  const result = await loginUser({
    ...req.body,
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
  });
  setRefreshCookie(res, result.refreshToken, result.expiresAt);
  return sendSuccess(res, {
    message: 'Signed in successfully',
    data: {
      accessToken: result.accessToken,
      user: result.user,
    },
  });
});

export const refresh = asyncHandler(async (req, res) => {
  const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME] || req.body?.refreshToken;
  const result = await rotateRefreshToken({
    rawRefreshToken,
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
  });
  setRefreshCookie(res, result.refreshToken, result.expiresAt);
  return sendSuccess(res, {
    message: 'Token refreshed',
    data: {
      accessToken: result.accessToken,
      user: result.user,
    },
  });
});

export const logout = asyncHandler(async (req, res) => {
  const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME] || req.body?.refreshToken;
  await logoutSession({
    rawRefreshToken,
    userId: req.user?.id,
    tenantId: req.user?.tenantId,
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
  });
  res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/v1/auth' });
  return sendSuccess(res, { message: 'Signed out successfully' });
});

export const me = asyncHandler(async (req, res) => {
  const user = await getCurrentUserProfile(req.user.id);
  return sendSuccess(res, { message: 'Profile loaded', data: user });
});

export const updatePreferences = asyncHandler(async (req, res) => {
  const updated = await updateMyPreferences(req.user.id, req.body);
  return sendSuccess(res, { message: 'Preferences updated', data: updated });
});

export const changePassword = asyncHandler(async (req, res) => {
  await changeMyPassword({
    userId: req.user.id,
    tenantId: req.user.tenantId,
    ...req.body,
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
  });
  res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/v1/auth' });
  return sendSuccess(res, { message: 'Password updated. All active sessions have been revoked.' });
});

export const forgotPassword = asyncHandler(async (req, res) => {
  const result = await requestPasswordReset(req.body);
  return sendSuccess(res, {
    message: 'If the email is registered, password reset instructions have been processed.',
    data: result,
  });
});

export const resetPassword = asyncHandler(async (req, res) => {
  await resetPasswordWithToken(req.body);
  return sendSuccess(res, { message: 'Password has been reset successfully.' });
});

export const sessions = asyncHandler(async (req, res) => {
  const data = await listUserSessions(req.user.id);
  return sendSuccess(res, { message: 'Active sessions retrieved', data });
});

export const revokeSession = asyncHandler(async (req, res) => {
  await revokeUserSession(req.user.id, req.params.id, req.user.tenantId);
  return sendSuccess(res, { message: 'Session revoked' });
});
