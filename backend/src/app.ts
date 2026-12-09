import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import compression from 'compression';
import pinoHttp from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { logger } from './config/logger';
import { prisma } from './config/prisma';
import { checkRedisHealth } from './config/redis';
import { requestContext } from './middleware/requestContext';
import { csrfProtection } from './middleware/csrf';
import { errorHandler } from './middleware/errorHandler';
import { authRouter } from './modules/auth/auth.routes';
import { invitationRouter } from './modules/invitations/invitation.routes';
import { platformRouter } from './modules/platform/platform.routes';
import { orgRouter } from './modules/org/org.routes';
import { employeeRouter } from './modules/employees/employee.routes';
import { onboardingRouter } from './modules/onboarding/onboarding.routes';
import { attendanceRouter } from './modules/attendance/attendance.routes';
import { leaveRouter } from './modules/leave/leave.routes';
import { payrollRouter } from './modules/payroll/payroll.routes';
import { payslipRouter } from './modules/payslips/payslip.routes';
import { handleRazorpayWebhook, razorpayRouter } from './modules/sandbox/razorpay.routes';
import { performanceRouter } from './modules/performance/performance.routes';
import { documentRouter } from './modules/documents/document.routes';
import { offboardingRouter } from './modules/offboarding/offboarding.routes';
import { calendarRouter } from './modules/calendar/calendar.routes';
import { analyticsRouter } from './modules/analytics/analytics.routes';
import { aiRouter } from './modules/ai/ai.routes';

const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'PeopleCore HRMS API',
    version: '1.0.0',
    description: 'Multi-tenant Employee Lifecycle, Attendance, Leave, Payroll & AI HRMS Platform API',
  },
  servers: [{ url: '/api/v1' }],
  paths: {
    '/health': { get: { summary: 'Health & readiness check', responses: { '200': { description: 'Healthy' } } } },
    '/auth/register-company': { post: { summary: 'Register a new company organization' } },
    '/auth/login': { post: { summary: 'Authenticate user and issue HTTP-only cookies' } },
    '/auth/me': { get: { summary: 'Get authenticated user and active organization context' } },
    '/invitations': { get: { summary: 'List invitations' }, post: { summary: 'Invite staff or employee' } },
    '/employees': { get: { summary: 'List scoped employees' } },
    '/attendance/check-in': { post: { summary: 'Record server-side UTC check-in' } },
    '/attendance/check-out': { post: { summary: 'Record server-side UTC check-out' } },
    '/leave/requests': { get: { summary: 'List leave requests' }, post: { summary: 'Apply for leave' } },
    '/payroll/runs': { get: { summary: 'List payroll runs' }, post: { summary: 'Create payroll run' } },
    '/payroll/runs/{id}/calculate': { post: { summary: 'Calculate payroll via Python Decimal engine' } },
    '/payslips': { get: { summary: 'List authorized published payslips' } },
    '/analytics/workforce': { get: { summary: 'Compute workforce analytics via FastAPI' } },
    '/ai/chat': { post: { summary: 'Ask PeopleCore HR Assistant' } },
    '/ai/agent/leave/propose': { post: { summary: 'Propose leave via stateful Leave Assistance Agent' } },
  },
};

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(requestContext);
  app.use(
    helmet({
      contentSecurityPolicy: false,
    })
  );
  app.use(
    cors({
      origin: [env.FRONTEND_URL, env.APP_URL],
      credentials: true,
    })
  );
  app.use(compression());
  app.use(cookieParser(env.COOKIE_SECRET));

  // Raw body route for Razorpay webhook verification
  app.post('/api/v1/webhooks/razorpay', express.text({ type: 'application/json' }), handleRazorpayWebhook);

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as express.Request).requestId,
      autoLogging: env.NODE_ENV !== 'test',
    })
  );
  app.use(csrfProtection);

  app.get('/api/v1/health', async (_req, res) => {
    let dbStatus = 'down';
    try {
      await prisma.$queryRaw`SELECT 1`;
      dbStatus = 'up';
    } catch {
      dbStatus = 'down';
    }
    const redis = await checkRedisHealth();
    res.status(dbStatus === 'up' ? 200 : 503).json({
      status: dbStatus === 'up' ? 'ok' : 'degraded',
      service: 'peoplecore-backend',
      dependencies: {
        database: dbStatus,
        redis: redis.status,
      },
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));
  app.get('/api/openapi.json', (_req, res) => res.json(openApiSpec));

  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/invitations', invitationRouter);
  app.use('/api/v1/platform', platformRouter);
  app.use('/api/v1/org', orgRouter);
  app.use('/api/v1/employees', employeeRouter);
  app.use('/api/v1/onboarding', onboardingRouter);
  app.use('/api/v1/attendance', attendanceRouter);
  app.use('/api/v1/leave', leaveRouter);
  app.use('/api/v1/payroll', payrollRouter);
  app.use('/api/v1/payslips', payslipRouter);
  app.use('/api/v1/sandbox/razorpay', razorpayRouter);
  app.use('/api/v1/performance', performanceRouter);
  app.use('/api/v1/documents', documentRouter);
  app.use('/api/v1/offboarding', offboardingRouter);
  app.use('/api/v1/calendar', calendarRouter);
  app.use('/api/v1/analytics', analyticsRouter);
  app.use('/api/v1/ai', aiRouter);

  app.use((_req, res) => {
    res.status(404).json({
      error: { code: 'NOT_FOUND', message: 'Endpoint not found' },
    });
  });

  app.use(errorHandler);
  return app;
}
