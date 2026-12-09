import pino from 'pino';
import { env } from './env';

export const logger = pino({
  level: env.LOG_LEVEL,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'req.body.password',
      'req.body.confirmPassword',
      'req.body.currentPassword',
      'req.body.newPassword',
      'req.body.token',
      'req.body.refreshToken',
      'password',
      'passwordHash',
      'tokenHash',
      'apiKey',
      'secret',
    ],
    censor: '[REDACTED]',
  },
  base: {
    service: 'peoplecore-backend',
    env: env.NODE_ENV,
  },
});
