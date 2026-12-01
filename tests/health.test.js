import { describe, expect, it } from 'vitest';
import { validateEnv } from '../config/env.js';
import { makeApp, testConfig } from './testApp.js';

describe('health and configuration', () => {
  it('returns API metadata and liveness', async () => {
    const { api } = makeApp();
    const info = await api.get('/api/v1').expect(200);
    expect(info.body.data).toEqual({
      name: 'iron-addicts-backend',
      version: '1.0.0',
      status: 'UP',
    });
    await api.get('/api/v1/health').expect(200);
  });

  it('reports not ready without a database connection', async () => {
    const { api } = makeApp();
    const { body } = await api.get('/api/v1/ready').expect(503);
    expect(body.code).toBe('DATABASE_UNAVAILABLE');
  });

  it('returns the standard error envelope for unknown routes', async () => {
    const { api } = makeApp();
    const { body, headers } = await api.get('/api/v1/missing').expect(404);
    expect(body).toEqual({
      success: false,
      message: 'Resource not found',
      code: 'NOT_FOUND',
      requestId: headers['x-request-id'],
    });
  });

  it('requires JWT_SECRET in production', () => {
    expect(() =>
      validateEnv({ NODE_ENV: 'production', MONGODB_URI: 'mongodb://db/x' }),
    ).toThrow(/JWT_SECRET/);
  });

  it('rejects a partial R2 configuration', () => {
    expect(() => testConfig({ R2_BUCKET: 'gym-gallery' })).toThrow(
      /R2_ACCOUNT_ID/,
    );
  });

  it('accepts a full R2 configuration and trims the public URL', () => {
    const config = testConfig({
      R2_ACCOUNT_ID: 'a'.repeat(32),
      R2_ACCESS_KEY_ID: 'key',
      R2_SECRET_ACCESS_KEY: 'secret',
      R2_BUCKET: 'gym-gallery',
      R2_PUBLIC_URL: 'https://media.example.com/',
    });
    expect(config.R2_PUBLIC_URL).toBe('https://media.example.com');
  });
});
