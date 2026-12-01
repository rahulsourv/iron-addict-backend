import User from '../models/User.js';
import ApiError from '../utils/ApiError.js';
import ApiResponse from '../utils/ApiResponse.js';
import { invalidSession } from '../middlewares/authMiddleware.js';
import { generateJWT } from '../utils/generateJWT.js';
import { comparePassword, hashPassword } from '../utils/passwordUtils.js';

const dummyHashes = new Map();
const account = ({ _id, name, email, role, status, lastLoginAt }) => ({
  id: _id,
  name,
  email,
  role,
  status,
  lastLoginAt,
});

function requireAuthConfig(config) {
  if (!config.JWT_SECRET)
    throw new ApiError(
      503,
      'AUTH_UNAVAILABLE',
      'Admin login is not configured',
    );
}

// Compares against a throwaway hash when the email is unknown, so response
// time does not reveal which emails have accounts.
function dummyHash(rounds) {
  if (!dummyHashes.has(rounds)) {
    dummyHashes.set(rounds, hashPassword('Unusable timing input', rounds));
  }
  return dummyHashes.get(rounds);
}

export async function login(req, res, config) {
  res.set('Cache-Control', 'private, no-store');
  requireAuthConfig(config);
  const { email, password } = req.validated.body;
  const user = await User.findOne({ email }).select('+password');
  const valid = await comparePassword(
    password,
    user?.password ?? (await dummyHash(config.BCRYPT_SALT_ROUNDS)),
  );
  if (!valid || user?.status !== 'ACTIVE')
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  const updated = await User.findOneAndUpdate(
    { _id: user._id, status: 'ACTIVE', tokenVersion: user.tokenVersion },
    { $set: { lastLoginAt: new Date() } },
    { returnDocument: 'after' },
  );
  if (!updated) throw invalidSession();
  res.json(
    new ApiResponse('Logged in', {
      accessToken: generateJWT(updated, config),
      expiresIn: config.JWT_EXPIRES_IN,
      user: account(updated),
    }),
  );
}

export function me(req, res) {
  res.json(new ApiResponse('Account retrieved', account(req.user)));
}

export async function changePassword(req, res, config) {
  const { currentPassword, newPassword } = req.validated.body;
  const filter = {
    _id: req.user._id,
    status: 'ACTIVE',
    tokenVersion: req.user.tokenVersion,
  };
  const user = await User.findOne(filter).select('+password');
  if (!user || !(await comparePassword(currentPassword, user.password))) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid current password');
  }
  const password = await hashPassword(newPassword, config.BCRYPT_SALT_ROUNDS);
  const result = await User.updateOne(filter, {
    $set: { password, passwordChangedAt: new Date() },
    $inc: { tokenVersion: 1 },
  });
  if (!result.matchedCount) throw invalidSession();
  res.json(new ApiResponse('Password changed. Log in again.'));
}

export async function logoutAll(req, res) {
  const result = await User.updateOne(
    {
      _id: req.user._id,
      status: 'ACTIVE',
      tokenVersion: req.user.tokenVersion,
    },
    { $inc: { tokenVersion: 1 } },
  );
  if (!result.matchedCount) throw invalidSession();
  res.json(new ApiResponse('All sessions signed out'));
}
