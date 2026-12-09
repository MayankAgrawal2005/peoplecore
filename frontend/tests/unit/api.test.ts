import { describe, it, expect } from 'vitest';
import { ApiError } from '../../src/lib/api';

describe('Frontend API Error Contract', () => {
  it('preserves HTTP status, code, message, and requestId', () => {
    const err = new ApiError(403, 'FORBIDDEN', 'Access denied', 'req-123');
    expect(err.status).toBe(403);
    expect(err.code).toBe('FORBIDDEN');
    expect(err.message).toBe('Access denied');
    expect(err.requestId).toBe('req-123');
  });
});
