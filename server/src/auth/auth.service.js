import bcrypt from 'bcryptjs';
import { conflict, unauthorized } from '../lib/httpError.js';
import { User } from './user.model.js';

const BCRYPT_ROUNDS = 12;
const DUPLICATE_KEY = 11000;

// Compared against when the email is unknown, so both failures take the same time.
const PLACEHOLDER_HASH = bcrypt.hashSync('no-such-user', BCRYPT_ROUNDS);

export async function registerUser({ name, email, password }) {
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  try {
    return await User.create({ name, email, passwordHash });
  } catch (err) {
    if (err.code === DUPLICATE_KEY) {
      const message = 'An account with this email already exists.';
      throw conflict(message, { email: message });
    }
    throw err;
  }
}

export async function verifyCredentials({ email, password }) {
  const user = await User.findOne({ email }).select('+passwordHash');
  const matches = await bcrypt.compare(password, user?.passwordHash ?? PLACEHOLDER_HASH);
  if (!user || !matches) throw unauthorized('Email or password is incorrect.');
  return user;
}
