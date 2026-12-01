import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, inject } from 'vitest';
import createApp from '../app.js';
import { validateEnv } from '../config/env.js';
import User from '../models/User.js';
import { hashPassword } from '../utils/passwordUtils.js';

export const password = 'correct horse battery staple';
export const authRoot = '/api/v1/auth';
export const galleryRoot = '/api/v1/gallery';
export const adminGalleryRoot = '/api/v1/admin/gallery';
export const bearer = (token) => `Bearer ${token}`;

export const jpeg = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.alloc(64, 1),
]);
export const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64, 2),
]);

export function testConfig(overrides = {}) {
  return validateEnv({
    NODE_ENV: 'test',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/unused',
    JWT_SECRET: 'x'.repeat(48),
    BCRYPT_SALT_ROUNDS: '10',
    ...overrides,
  });
}

// In-memory stand-in for Cloudinary.
export function fakeStorage({ configured = true, failUpload = false } = {}) {
  const objects = new Map();
  return {
    configured,
    objects,
    async upload(id, body, contentType) {
      if (failUpload) throw new Error('upload failed');
      const key = `iron-addicts/gallery/${id}`;
      objects.set(key, { body, contentType });
      return {
        key,
        url: `https://res.cloudinary.com/demo/image/upload/${key}`,
      };
    },
    async remove(key) {
      objects.delete(key);
    },
  };
}

export function useDatabase(name) {
  beforeAll(async () => {
    await mongoose.connect(inject('mongoUri'), { dbName: name });
  });
  beforeEach(async () => {
    await mongoose.connection.db.dropDatabase();
  });
  afterAll(async () => {
    await mongoose.disconnect();
  });
}

export function makeApp({
  config = testConfig(),
  storage = fakeStorage(),
} = {}) {
  return { api: request(createApp(config, { storage })), config, storage };
}

export async function createAdmin(config, overrides = {}) {
  return User.create({
    name: 'Gym Owner',
    email: 'owner@example.com',
    password: await hashPassword(password, config.BCRYPT_SALT_ROUNDS),
    role: 'SUPER_ADMIN',
    ...overrides,
  });
}

export async function loginAs(api, email = 'owner@example.com') {
  const { body } = await api
    .post(authRoot + '/login')
    .send({ email, password })
    .expect(200);
  return bearer(body.data.accessToken);
}
