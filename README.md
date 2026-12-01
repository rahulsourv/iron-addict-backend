# Iron Addicts Backend

Node.js 24 and Express 5 REST API for the Iron Addicts gym website. The gym admin logs in and manages the photo gallery. Photos are stored in Cloudflare R2, and their details and order are stored in MongoDB.

## Local setup

1. Install Node.js 24, then run `npm ci`.
2. Copy `.env.example` to `.env`. Keep it private and out of Git.
3. Set `MONGODB_URI` to a MongoDB Atlas or local URI that includes a database name.
4. Set `JWT_SECRET` to at least 32 random bytes, for example with `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`.
5. Set up Cloudflare R2 (see below), or leave the `R2_*` variables empty. Without them the API still runs, but uploads return `503 IMAGE_STORAGE_UNCONFIGURED`.
6. Create the admin account, then run `npm run dev`.

```powershell
$env:ADMIN_NAME = Read-Host 'Administrator name'
$env:ADMIN_EMAIL = Read-Host 'Administrator email'
$env:ADMIN_PASSWORD = Read-Host 'Administrator password (12+ characters)' -MaskInput
try {
  npm run seed:admin
} finally {
  Remove-Item Env:ADMIN_PASSWORD
}
```

There is no public sign-up. Every account is created with the seed script.

## Cloudflare R2

1. In the Cloudflare dashboard, open **R2** and create a bucket, for example `iron-addicts-gallery`.
2. In the bucket's **Settings**, turn on public access. Either connect a custom domain (recommended, such as `media.yourdomain.com`) or enable the `r2.dev` URL.
3. Under **R2 → Manage API tokens**, create a token with **Object Read & Write** on that bucket only.
4. Fill in `.env`:

| Variable               | Value                                                        |
| ---------------------- | ------------------------------------------------------------ |
| `R2_ACCOUNT_ID`        | The 32-character account ID shown on the R2 overview page    |
| `R2_ACCESS_KEY_ID`     | The token's access key ID                                    |
| `R2_SECRET_ACCESS_KEY` | The token's secret access key                                |
| `R2_BUCKET`            | The bucket name                                              |
| `R2_PUBLIC_URL`        | The public bucket URL or custom domain, with no trailing `/` |

Set all five or none. A partial setup stops the server at startup.

Each upload gets a new random key under `gallery/`, so files are served with a one-year immutable cache. Replacing or deleting a photo removes the old file from the bucket.

## API

All responses use `{ success, message, data }`, and errors use `{ success: false, message, code, requestId }`.

| Method   | Path                              | Auth  | Purpose                                                                                       |
| -------- | --------------------------------- | ----- | --------------------------------------------------------------------------------------------- |
| `GET`    | `/api/v1/health`, `/api/v1/ready` | —     | Liveness, and readiness including MongoDB                                                     |
| `GET`    | `/api/v1/gallery`                 | —     | Published photos in display order: `id, url, alt, caption, position`                          |
| `POST`   | `/api/v1/auth/login`              | —     | `{ email, password }` returns `{ accessToken, expiresIn, user }`                              |
| `GET`    | `/api/v1/auth/me`                 | Admin | Current account                                                                               |
| `PATCH`  | `/api/v1/auth/change-password`    | Admin | `{ currentPassword, newPassword }`, which signs out every session                             |
| `POST`   | `/api/v1/auth/logout-all`         | Admin | Signs out every session                                                                       |
| `GET`    | `/api/v1/admin/gallery`           | Admin | All photos, including hidden ones, plus `storageConfigured`                                   |
| `POST`   | `/api/v1/admin/gallery`           | Admin | Upload. The body is the raw image file. Optional query: `alt`, `caption`, `isPublished=false` |
| `PATCH`  | `/api/v1/admin/gallery/:id`       | Admin | `{ alt?, caption?, isPublished? }`                                                            |
| `PUT`    | `/api/v1/admin/gallery/:id/image` | Admin | Swap the picture and keep its text and position. The body is the raw image file               |
| `PUT`    | `/api/v1/admin/gallery/order`     | Admin | `{ ids: [...] }` containing every photo id once, in the new order                             |
| `DELETE` | `/api/v1/admin/gallery/:id`       | Admin | Deletes the record and the R2 file                                                            |

Admin routes need `Authorization: Bearer <accessToken>`. Uploads accept JPEG, PNG, WebP and AVIF up to `MAX_IMAGE_BYTES` (8 MB by default). The file's bytes are checked, so a renamed non-image file is rejected.

Upload from the browser:

```js
await fetch(
  `${API}/api/v1/admin/gallery?caption=${encodeURIComponent(caption)}`,
  {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': file.type },
    body: file,
  },
);
```

## Environment

| Variable                                                    | Default and purpose                                                        |
| ----------------------------------------------------------- | -------------------------------------------------------------------------- |
| `NODE_ENV`                                                  | `development`. Can be development, test or production.                     |
| `PORT`                                                      | `5000`                                                                     |
| `MONGODB_URI`                                               | Required.                                                                  |
| `CORS_ORIGINS`                                              | `http://localhost:3000`. Comma-separated exact frontend origins.           |
| `JWT_SECRET`                                                | Required in production. Without it, login returns `503 AUTH_UNAVAILABLE`.  |
| `JWT_EXPIRES_IN`                                            | `7d`, up to `30d`.                                                         |
| `JWT_ISSUER`, `JWT_AUDIENCE`                                | `iron-addicts-backend`, `iron-addicts-admin`                               |
| `BCRYPT_SALT_ROUNDS`                                        | `12`, within 10–14.                                                        |
| `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX_REQUESTS`           | `900000` and `300` requests per client per window.                         |
| `AUTH_RATE_LIMIT_WINDOW_MS`, `AUTH_RATE_LIMIT_MAX_REQUESTS` | `900000` and `10` login or password-change attempts per window.            |
| `MAX_IMAGE_BYTES`                                           | `8388608` (8 MB), within 100 KB–20 MB.                                     |
| `R2_*`                                                      | See [Cloudflare R2](#cloudflare-r2).                                       |
| `TRUST_PROXY_HOPS`                                          | Optional. Set it behind a known reverse proxy so rate limits see real IPs. |

## Repository layout

```text
iron-addicts-backend/
  config/        Environment parsing and the MongoDB connection lifecycle
  controllers/   Health, auth, gallery
  middlewares/   Authentication, admin authorization, validation, rate limits, errors
  models/        User, GalleryImage
  routes/        Public routes and authenticated admin routers
  scripts/       Admin seed
  utils/         JWT, passwords, R2 storage, image-type detection, response helpers
  validations/   Zod request schemas
  tests/         HTTP tests against an in-memory MongoDB and a fake R2
  app.js         Express application factory
  server.js      Startup and graceful shutdown
```

## Scripts

`npm run dev` starts the API with file watching, `npm start` runs it normally, `npm test` runs the tests (the first run downloads a MongoDB binary for `mongodb-memory-server`), `npm run lint` checks the code, and `npm run format` formats it.
