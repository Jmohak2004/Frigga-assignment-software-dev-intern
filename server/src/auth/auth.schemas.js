import { z } from 'zod';

const email = z
  .string('Enter your email address.')
  .trim()
  .toLowerCase()
  .pipe(z.email('Enter a valid email address.').max(254));

export const registerSchema = z.object({
  name: z.string('Enter your name.').trim().min(1, 'Enter your name.').max(80),
  email,
  password: z
    .string('Enter a password.')
    .min(10, 'Use at least 10 characters.')
    // bcrypt silently ignores everything past 72 bytes.
    .refine((value) => Buffer.byteLength(value) <= 72, 'Use at most 72 bytes.'),
});

export const loginSchema = z.object({
  email,
  password: z.string('Enter your password.').min(1, 'Enter your password.').max(200),
});
