import { expect, it } from 'vitest';
import {
  authRoot,
  createAdmin,
  loginAs,
  makeApp,
  password,
  testConfig,
  useDatabase,
} from './testApp.js';

useDatabase('iron_auth_tests');

it('logs an admin in and returns the account without the password', async () => {
  const { api, config } = makeApp();
  await createAdmin(config);
  const { body } = await api
    .post(authRoot + '/login')
    .send({ email: 'OWNER@example.com', password })
    .expect(200);
  expect(body.data.user).toMatchObject({
    email: 'owner@example.com',
    role: 'SUPER_ADMIN',
  });
  expect(body.data.user).not.toHaveProperty('password');
  await api
    .get(authRoot + '/me')
    .set('Authorization', `Bearer ${body.data.accessToken}`)
    .expect(200);
});

it('rejects wrong passwords, unknown emails and inactive accounts alike', async () => {
  const { api, config } = makeApp();
  await createAdmin(config);
  await createAdmin(config, { email: 'old@example.com', status: 'INACTIVE' });
  for (const attempt of [
    { email: 'owner@example.com', password: 'wrong password!!' },
    { email: 'nobody@example.com', password },
    { email: 'old@example.com', password },
  ]) {
    const { body } = await api
      .post(authRoot + '/login')
      .send(attempt)
      .expect(401);
    expect(body.code).toBe('INVALID_CREDENTIALS');
  }
});

it('has no public registration', async () => {
  const { api } = makeApp();
  await api
    .post(authRoot + '/register')
    .send({ name: 'x', email: 'x@example.com', password })
    .expect(401);
});

it('changing the password signs out existing sessions', async () => {
  const { api, config } = makeApp();
  await createAdmin(config);
  const token = await loginAs(api);
  await api
    .patch(authRoot + '/change-password')
    .set('Authorization', token)
    .send({ currentPassword: password, newPassword: 'a brand new password' })
    .expect(200);
  await api
    .get(authRoot + '/me')
    .set('Authorization', token)
    .expect(401);
  await api
    .post(authRoot + '/login')
    .send({ email: 'owner@example.com', password: 'a brand new password' })
    .expect(200);
});

it('logout-all invalidates the current token', async () => {
  const { api, config } = makeApp();
  await createAdmin(config);
  const token = await loginAs(api);
  await api
    .post(authRoot + '/logout-all')
    .set('Authorization', token)
    .expect(200);
  await api
    .get(authRoot + '/me')
    .set('Authorization', token)
    .expect(401);
});

it('reports login as unavailable without a JWT secret', async () => {
  const { api } = makeApp({ config: testConfig({ JWT_SECRET: '' }) });
  const { body } = await api
    .post(authRoot + '/login')
    .send({ email: 'owner@example.com', password })
    .expect(503);
  expect(body.code).toBe('AUTH_UNAVAILABLE');
});
