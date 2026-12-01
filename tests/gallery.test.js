import { expect, it } from 'vitest';
import GalleryImage from '../models/GalleryImage.js';
import {
  adminGalleryRoot,
  createAdmin,
  fakeStorage,
  galleryRoot,
  jpeg,
  loginAs,
  makeApp,
  png,
  testConfig,
  useDatabase,
} from './testApp.js';

useDatabase('iron_gallery_tests');

async function setup(options) {
  const app = makeApp(options);
  await createAdmin(app.config);
  return { ...app, token: await loginAs(app.api) };
}

const upload = (api, token, body, type = 'image/jpeg', query = {}) =>
  api
    .post(adminGalleryRoot)
    .query(query)
    .set('Authorization', token)
    .set('Content-Type', type)
    .send(body);

it('requires an admin session for every admin gallery route', async () => {
  const { api } = makeApp();
  await api.get(adminGalleryRoot).expect(401);
  await api
    .post(adminGalleryRoot)
    .set('Content-Type', 'image/jpeg')
    .send(jpeg)
    .expect(401);
  await api.delete(`${adminGalleryRoot}/${'a'.repeat(24)}`).expect(401);
});

it('uploads to storage and shows only published images publicly, in order', async () => {
  const { api, token, storage } = await setup();
  const first = await upload(api, token, jpeg, 'image/jpeg', {
    alt: 'Squat racks',
    caption: 'Main floor',
  }).expect(201);
  expect(first.body.data).toMatchObject({
    alt: 'Squat racks',
    caption: 'Main floor',
    position: 0,
    isPublished: true,
    contentType: 'image/jpeg',
  });
  expect(first.body.data.key).toMatch(/^iron-addicts\/gallery\/[0-9a-f-]{36}$/);
  expect(first.body.data.url).toBe(
    `https://res.cloudinary.com/demo/image/upload/${first.body.data.key}`,
  );
  expect(storage.objects.get(first.body.data.key).contentType).toBe(
    'image/jpeg',
  );

  await upload(api, token, png, 'image/png', { isPublished: 'false' }).expect(
    201,
  );
  const third = await upload(api, token, png, 'image/png').expect(201);
  expect(third.body.data.position).toBe(2);

  const { body, headers } = await api.get(galleryRoot).expect(200);
  expect(headers['cache-control']).toBe('public, max-age=60');
  expect(body.data.map((image) => image.id)).toEqual([
    first.body.data.id,
    third.body.data.id,
  ]);
  expect(body.data[0]).not.toHaveProperty('key');

  const all = await api.get(adminGalleryRoot).set('Authorization', token);
  expect(all.body.data.storageConfigured).toBe(true);
  expect(all.body.data.images).toHaveLength(3);
});

it('rejects files that are not real images, whatever the header says', async () => {
  const { api, token, storage } = await setup();
  const fake = Buffer.from('<script>alert(1)</script> padding here');
  const { body } = await upload(api, token, fake, 'image/png').expect(400);
  expect(body.code).toBe('INVALID_IMAGE');
  await upload(api, token, '{"a":1}', 'application/json').expect(400);
  expect(storage.objects.size).toBe(0);
});

it('rejects images over the size limit', async () => {
  const { api, token } = await setup({
    config: testConfig({ MAX_IMAGE_BYTES: String(100 * 1024) }),
  });
  const big = Buffer.concat([jpeg, Buffer.alloc(101 * 1024)]);
  const { body } = await upload(api, token, big).expect(413);
  expect(body.code).toBe('PAYLOAD_TOO_LARGE');
});

it('explains when Cloudinary is not configured', async () => {
  const { api, token } = await setup({
    storage: fakeStorage({ configured: false }),
  });
  const { body } = await upload(api, token, jpeg).expect(503);
  expect(body.code).toBe('IMAGE_STORAGE_UNCONFIGURED');
});

it('does not save a record when the Cloudinary upload fails', async () => {
  const { api, token } = await setup({
    storage: fakeStorage({ failUpload: true }),
  });
  const { body } = await upload(api, token, jpeg).expect(502);
  expect(body.code).toBe('IMAGE_UPLOAD_FAILED');
  expect(await GalleryImage.countDocuments()).toBe(0);
});

it('edits text fields and hides an image', async () => {
  const { api, token } = await setup();
  const { body: created } = await upload(api, token, jpeg).expect(201);
  const { body } = await api
    .patch(`${adminGalleryRoot}/${created.data.id}`)
    .set('Authorization', token)
    .send({ caption: 'Deadlift platform', isPublished: false })
    .expect(200);
  expect(body.data).toMatchObject({
    caption: 'Deadlift platform',
    isPublished: false,
  });
  const publicList = await api.get(galleryRoot).expect(200);
  expect(publicList.body.data).toHaveLength(0);
  await api
    .patch(`${adminGalleryRoot}/${created.data.id}`)
    .set('Authorization', token)
    .send({})
    .expect(400);
  await api
    .patch(`${adminGalleryRoot}/${created.data.id}`)
    .set('Authorization', token)
    .send({ url: 'https://evil.example.com/x.jpg' })
    .expect(400);
});

it('replaces the picture and deletes the old file from storage', async () => {
  const { api, token, storage } = await setup();
  const { body: created } = await upload(api, token, jpeg, 'image/jpeg', {
    caption: 'Keep me',
  }).expect(201);
  const { body } = await api
    .put(`${adminGalleryRoot}/${created.data.id}/image`)
    .set('Authorization', token)
    .set('Content-Type', 'image/png')
    .send(png)
    .expect(200);
  expect(body.data.id).toBe(created.data.id);
  expect(body.data.caption).toBe('Keep me');
  expect(body.data.key).not.toBe(created.data.key);
  expect(body.data.contentType).toBe('image/png');
  expect(storage.objects.has(created.data.key)).toBe(false);
  expect(storage.objects.has(body.data.key)).toBe(true);
});

it('reorders only with the complete set of ids', async () => {
  const { api, token } = await setup();
  const ids = [];
  for (let i = 0; i < 3; i += 1) {
    const { body } = await upload(api, token, jpeg).expect(201);
    ids.push(body.data.id);
  }
  const reversed = [...ids].reverse();
  const { body } = await api
    .put(`${adminGalleryRoot}/order`)
    .set('Authorization', token)
    .send({ ids: reversed })
    .expect(200);
  expect(body.data.map((image) => image.id)).toEqual(reversed);
  const publicList = await api.get(galleryRoot);
  expect(publicList.body.data.map((image) => image.id)).toEqual(reversed);

  const mismatch = await api
    .put(`${adminGalleryRoot}/order`)
    .set('Authorization', token)
    .send({ ids: reversed.slice(1) })
    .expect(409);
  expect(mismatch.body.code).toBe('ORDER_MISMATCH');
  await api
    .put(`${adminGalleryRoot}/order`)
    .set('Authorization', token)
    .send({ ids: [ids[0], ids[0], ids[1]] })
    .expect(400);
});

it('deletes the record and the stored file', async () => {
  const { api, token, storage } = await setup();
  const { body: created } = await upload(api, token, jpeg).expect(201);
  await api
    .delete(`${adminGalleryRoot}/${created.data.id}`)
    .set('Authorization', token)
    .expect(200);
  expect(storage.objects.size).toBe(0);
  await api
    .delete(`${adminGalleryRoot}/${created.data.id}`)
    .set('Authorization', token)
    .expect(404);
  await api
    .delete(`${adminGalleryRoot}/not-an-id`)
    .set('Authorization', token)
    .expect(400);
});
