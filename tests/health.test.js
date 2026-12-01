import { describe, expect, it } from 'vitest';
import { validateEnv } from '../config/env.js';
import { signParams } from '../utils/cloudinaryStorage.js';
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

  it('rejects a partial Cloudinary configuration', () => {
    expect(() => testConfig({ CLOUDINARY_CLOUD_NAME: 'demo' })).toThrow(
      /CLOUDINARY_API_KEY/,
    );
  });

  it('accepts a full Cloudinary configuration with a default folder', () => {
    const config = testConfig({
      CLOUDINARY_CLOUD_NAME: 'demo',
      CLOUDINARY_API_KEY: '123456789012345',
      CLOUDINARY_API_SECRET: 'abcdefghijklmnopqrstuvwxyz0',
    });
    expect(config.CLOUDINARY_FOLDER).toBe('iron-addicts/gallery');
  });

  it('signs Cloudinary parameters the documented way', () => {
    // Example from Cloudinary's "Generating authentication signatures" guide.
    expect(
      signParams(
        {
          eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop',
          public_id: 'sample_image',
          timestamp: '1315060510',
        },
        'abcd',
      ),
    ).toBe('bfd09f95f331f558cbd1320e67aa8d488770583e');
  });
});
