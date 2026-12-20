import { z } from 'zod';

const envSchema = z.object({
  PORT: z.coerce.number().int().min(0).max(65535).default(4000),
  MONGODB_URI: z
    .string()
    .regex(/^mongodb(\+srv)?:\/\//, 'must be a mongodb:// or mongodb+srv:// URI'),
  JWT_SECRET: z.string().min(32, 'must be at least 32 characters'),
  SESSION_DAYS: z.coerce.number().int().min(1).max(30).default(7),
  COOKIE_SECURE: z.stringbool().default(false),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
});

/** Validates the environment up front so a bad deployment fails at boot, not mid-request. */
export function loadConfig(env = process.env) {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid configuration (see server/.env.example):\n${problems.join('\n')}`);
  }
  return {
    port: result.data.PORT,
    mongoUri: result.data.MONGODB_URI,
    jwtSecret: result.data.JWT_SECRET,
    sessionDays: result.data.SESSION_DAYS,
    cookieSecure: result.data.COOKIE_SECURE,
    trustProxy: result.data.TRUST_PROXY,
  };
}
