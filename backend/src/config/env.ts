import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  APP_NAME: z.string().default('PeopleCore'),
  APP_URL: z.string().url().default('http://localhost:3000'),
  API_URL: z.string().url().default('http://localhost:4000'),
  FRONTEND_URL: z.string().url().default('http://localhost:3000'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  DIRECT_URL: z.string().optional(),
  TEST_DATABASE_URL: z.string().optional(),
  DATABASE_SSL_CA_PATH: z.string().optional(),
  JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET must be at least 16 characters'),
  JWT_REFRESH_SECRET: z.string().min(16, 'JWT_REFRESH_SECRET must be at least 16 characters'),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL: z.string().default('7d'),
  COOKIE_SECRET: z.string().min(16, 'COOKIE_SECRET must be at least 16 characters'),
  TOKEN_ENCRYPTION_KEY: z.string().min(16, 'TOKEN_ENCRYPTION_KEY must be at least 16 characters'),
  CSRF_SECRET: z.string().min(16, 'CSRF_SECRET must be at least 16 characters'),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  REDIS_KEY_PREFIX: z.string().default('peoplecore'),
  PYTHON_SERVICE_URL: z.string().url().default('http://localhost:8000'),
  INTERNAL_SERVICE_TOKEN: z.string().min(8, 'INTERNAL_SERVICE_TOKEN is required'),
  SUPABASE_URL: z.string().optional().default(''),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional().default(''),
  SUPABASE_DOCUMENT_BUCKET: z.string().default('employee-documents'),
  SUPABASE_POLICY_BUCKET: z.string().default('company-policies'),
  SUPABASE_PAYSLIP_BUCKET: z.string().default('payslips'),
  EMAIL_PROVIDER: z.string().default('brevo'),
  BREVO_API_KEY: z.string().optional().default(''),
  EMAIL_FROM: z.string().default('noreply@peoplecore.example'),
  EMAIL_FROM_NAME: z.string().default('PeopleCore'),
  EMAIL_REPLY_TO: z.string().default('support@peoplecore.example'),
  RAZORPAY_ENABLED: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  RAZORPAY_MODE: z.enum(['test']).default('test'),
  RAZORPAY_KEY_ID: z.string().optional().default(''),
  RAZORPAY_KEY_SECRET: z.string().optional().default(''),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional().default(''),
  DEFAULT_TIMEZONE: z.string().default('Asia/Kolkata'),
  DEFAULT_CURRENCY: z.string().default('INR'),
  INVITATION_EXPIRY_HOURS: z.coerce.number().int().positive().default(48),
  PASSWORD_RESET_EXPIRY_MINUTES: z.coerce.number().int().positive().default(30),
  AI_ENABLED: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
  AI_PROVIDER: z.string().default('mock'),
  AI_BASE_URL: z.string().optional().default(''),
  AI_API_KEY: z.string().optional().default(''),
  AI_MODEL: z.string().default('mock-hr-v1'),
  AI_EMBEDDING_PROVIDER: z.string().default('mock'),
  AI_EMBEDDING_MODEL: z.string().default('mock-embed-384'),
  AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().positive().default(1000),
  AI_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),
  AI_DAILY_TOKEN_BUDGET: z.coerce.number().int().positive().default(10000),
  ENABLE_WORKER: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
  ENABLE_SCHEDULER: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
  SEED_ENABLED: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  SEED_DEMO_DATA: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  SEED_PASSWORD: z.string().optional().default(''),
  SEED_SUPER_ADMIN_EMAIL: z.string().default('superadmin@peoplecore.example'),
  SEED_COMPANY_ADMIN_EMAIL: z.string().default('admin@demo.peoplecore.example'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const formatted = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
    .join('\n');
  throw new Error(`Invalid backend environment configuration:\n${formatted}`);
}

export const env = parsed.data;
