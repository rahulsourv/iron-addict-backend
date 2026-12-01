import { createHash } from 'node:crypto';

// Signs Cloudinary Upload API parameters: sorted key=value pairs joined with
// "&", followed by the API secret, hashed with SHA-1.
export function signParams(params, secret) {
  const payload = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return createHash('sha1')
    .update(payload + secret)
    .digest('hex');
}

export default function createCloudinaryStorage(config) {
  const {
    CLOUDINARY_CLOUD_NAME: cloud,
    CLOUDINARY_API_KEY: apiKey,
    CLOUDINARY_API_SECRET: secret,
    CLOUDINARY_FOLDER: folder,
  } = config;
  if (!cloud || !apiKey || !secret) return { configured: false };

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloud)}/image`;

  async function call(action, params, extra = {}, timeout = 30000) {
    const signed = {
      ...params,
      timestamp: String(Math.floor(Date.now() / 1000)),
    };
    const form = new FormData();
    for (const [key, value] of Object.entries(signed)) form.set(key, value);
    form.set('api_key', apiKey);
    form.set('signature', signParams(signed, secret));
    for (const [key, value] of Object.entries(extra)) form.set(key, value);
    const response = await fetch(`${endpoint}/${action}`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(timeout),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result || result.error) {
      throw new Error(
        `Cloudinary ${action} failed (${response.status}): ${result?.error?.message ?? 'no details'}`,
      );
    }
    return result;
  }

  return {
    configured: true,
    async upload(id, body, contentType) {
      const result = await call(
        'upload',
        { public_id: `${folder}/${id}`, overwrite: 'false' },
        { file: new Blob([body], { type: contentType }) },
      );
      if (!result.secure_url?.startsWith('https://')) {
        throw new Error('Cloudinary returned no secure URL');
      }
      return { key: result.public_id, url: result.secure_url };
    },
    async remove(key) {
      const result = await call(
        'destroy',
        { public_id: key, invalidate: 'true' },
        {},
        15000,
      );
      if (!['ok', 'not found'].includes(result.result)) {
        throw new Error(`Cloudinary destroy returned ${result.result}`);
      }
    },
  };
}
