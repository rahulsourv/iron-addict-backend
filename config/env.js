import dotenv from 'dotenv';
import { z } from 'zod';

const positiveInteger = z.coerce.number().int().positive();
const webUrl = z.url({ protocol: /^https?$/ });
const origin = webUrl.refine((value) => {
  return URL.parse(value)?.origin === value;
}, 'Expected a canonical HTTP or HTTPS origin');
const blankToUndefined = (value) =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;
const optional = (schema) => z.preprocess(blankToUndefined, schema.optional());

const CLOUDINARY_KEYS = [
  'CLOUDINARY_CLOUD_NAME',
  'CLOUDINARY_API_KEY',
  'CLOUDINARY_API_SECRET',
];

const schema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    PORT: positiveInteger.max(65535).default(5000),
    MONGODB_URI: z
      .string()
      .trim()
      .regex(/^mongodb(?:\+srv)?:\/\/\S+$/),
    CORS_ORIGINS: z
      .string()
      .default('http://localhost:3000')
      .transform((value) =>
        value.trim() ? value.split(',').map((entry) => entry.trim()) : [],
      )
      .pipe(z.array(origin)),
    RATE_LIMIT_WINDOW_MS: positiveInteger.max(2147483647).default(900000),
    RATE_LIMIT_MAX_REQUESTS: positiveInteger.default(300),
    JWT_SECRET: optional(z.string().min(32).max(512)),
    JWT_EXPIRES_IN: z
      .string()
      .regex(/^\d{1,7}[smhd]$/)
      .transform((value) => {
        const units = { s: 1, m: 60, h: 3600, d: 86400 };
        return Number(value.slice(0, -1)) * units[value.at(-1)];
      })
      .pipe(
        z
          .int()
          .min(1)
          .max(30 * 86400),
      )
      .prefault('7d'),
    JWT_ISSUER: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .default('iron-addicts-backend'),
    JWT_AUDIENCE: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .default('iron-addicts-admin'),
    BCRYPT_SALT_ROUNDS: positiveInteger.min(10).max(14).default(12),
    AUTH_RATE_LIMIT_WINDOW_MS: positiveInteger.max(2147483647).default(900000),
    AUTH_RATE_LIMIT_MAX_REQUESTS: positiveInteger.max(1000).default(10),
    MAX_IMAGE_BYTES: positiveInteger
      .min(100 * 1024)
      .max(20 * 1024 * 1024)
      .default(8 * 1024 * 1024),
    CLOUDINARY_CLOUD_NAME: optional(z.string().regex(/^[A-Za-z0-9_-]{1,128}$/)),
    CLOUDINARY_API_KEY: optional(z.string().regex(/^\d{6,32}$/)),
    CLOUDINARY_API_SECRET: optional(
      z.string().regex(/^[A-Za-z0-9_-]{10,128}$/),
    ),
    CLOUDINARY_FOLDER: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*$/)
      .default('iron-addicts/gallery'),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(1).max(5).optional(),
  })
  .superRefine((value, context) => {
    if (value.NODE_ENV === 'production' && !value.JWT_SECRET) {
      context.addIssue({
        code: 'custom',
        path: ['JWT_SECRET'],
        message: 'JWT signing secret is required in production',
      });
    }
    const provided = CLOUDINARY_KEYS.filter((key) => value[key]);
    if (provided.length && provided.length !== CLOUDINARY_KEYS.length) {
      for (const key of CLOUDINARY_KEYS.filter((entry) => !value[entry])) {
        context.addIssue({
          code: 'custom',
          path: [key],
          message: 'Set all Cloudinary variables or none of them',
        });
      }
    }
  });

export function validateEnv(source) {
  const result = schema.safeParse(source);
  if (!result.success) {
    const fields = new Set(result.error.issues.map((issue) => issue.path[0]));
    throw new Error(
      `Invalid environment configuration: ${[...fields].join(', ')}`,
    );
  }
  return result.data;
}

export function loadEnv() {
  const { error } = dotenv.config({ quiet: true });
  if (error && error.code !== 'ENOENT') {
    throw new Error('Unable to read the environment file');
  }
  return validateEnv(process.env);
}
