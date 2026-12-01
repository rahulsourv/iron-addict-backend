import { randomUUID } from 'node:crypto';
import GalleryImage from '../models/GalleryImage.js';
import ApiError from '../utils/ApiError.js';
import ApiResponse from '../utils/ApiResponse.js';
import detectImageType from '../utils/detectImageType.js';
import { ensureIndexes } from '../utils/ensureIndexes.js';

const publicView = ({ _id, url, alt, caption, position }) => ({
  id: _id,
  url,
  alt,
  caption,
  position,
});
const adminView = (image) => ({
  ...publicView(image),
  key: image.key,
  contentType: image.contentType,
  size: image.size,
  isPublished: image.isPublished,
  createdAt: image.createdAt,
  updatedAt: image.updatedAt,
});

const notFound = () =>
  new ApiError(404, 'IMAGE_NOT_FOUND', 'Gallery image not found');

function requireStorage(storage) {
  if (!storage.configured) {
    throw new ApiError(
      503,
      'IMAGE_STORAGE_UNCONFIGURED',
      'Set the CLOUDINARY_* variables in the backend environment and restart it.',
    );
  }
}

function readImage(body) {
  const type = detectImageType(body);
  if (!type) {
    throw new ApiError(
      400,
      'INVALID_IMAGE',
      'Send a JPEG, PNG, WebP or AVIF image as the request body.',
    );
  }
  return type;
}

// Uploads to image storage and hands back where it landed. The caller owns
// cleanup if saving the database record afterwards fails.
async function putImage(storage, body, { contentType }) {
  let stored;
  try {
    stored = await storage.upload(randomUUID(), body, contentType);
  } catch {
    throw new ApiError(
      502,
      'IMAGE_UPLOAD_FAILED',
      'Cloudinary rejected or did not answer the upload. Try again.',
    );
  }
  return { key: stored.key, url: stored.url, contentType, size: body.length };
}

async function removeQuietly(storage, key) {
  try {
    await storage.remove(key);
  } catch {
    console.error(
      `Could not delete Cloudinary image ${key}; remove it manually`,
    );
  }
}

export async function listPublished(req, res) {
  const images = await GalleryImage.find({ isPublished: true })
    .sort({ position: 1, createdAt: 1 })
    .lean();
  res.set('Cache-Control', 'public, max-age=60');
  res.json(new ApiResponse('Gallery retrieved', images.map(publicView)));
}

export async function listAll(req, res, storage) {
  const images = await GalleryImage.find()
    .sort({ position: 1, createdAt: 1 })
    .lean();
  res.json(
    new ApiResponse('Gallery retrieved', {
      storageConfigured: storage.configured,
      images: images.map(adminView),
    }),
  );
}

export async function create(req, res, storage) {
  requireStorage(storage);
  const type = readImage(req.body);
  const { alt = '', caption = '', isPublished = true } = req.validated.query;
  await ensureIndexes(GalleryImage);
  const stored = await putImage(storage, req.body, type);
  try {
    const last = await GalleryImage.findOne()
      .sort({ position: -1 })
      .select('position')
      .lean();
    const image = await GalleryImage.create({
      ...stored,
      alt,
      caption,
      isPublished,
      position: last ? last.position + 1 : 0,
      uploadedBy: req.user._id,
    });
    res.status(201).json(new ApiResponse('Image added', adminView(image)));
  } catch (error) {
    await removeQuietly(storage, stored.key);
    throw error;
  }
}

export async function replaceImage(req, res, storage) {
  requireStorage(storage);
  const type = readImage(req.body);
  const { id } = req.validated.params;
  const current = await GalleryImage.findById(id).lean();
  if (!current) throw notFound();
  const stored = await putImage(storage, req.body, type);
  const updated = await GalleryImage.findOneAndUpdate(
    { _id: id, key: current.key },
    { $set: stored },
    { returnDocument: 'after' },
  ).catch(async (error) => {
    await removeQuietly(storage, stored.key);
    throw error;
  });
  if (!updated) {
    // Deleted or replaced by someone else while this upload was running.
    await removeQuietly(storage, stored.key);
    throw new ApiError(
      409,
      'IMAGE_CHANGED',
      'This image changed while uploading. Reload and try again.',
    );
  }
  await removeQuietly(storage, current.key);
  res.json(new ApiResponse('Image replaced', adminView(updated)));
}

export async function update(req, res) {
  const updated = await GalleryImage.findByIdAndUpdate(
    req.validated.params.id,
    { $set: req.validated.body },
    { returnDocument: 'after', runValidators: true },
  );
  if (!updated) throw notFound();
  res.json(new ApiResponse('Image updated', adminView(updated)));
}

export async function reorder(req, res) {
  const { ids } = req.validated.body;
  const existing = await GalleryImage.find().select('_id').lean();
  const known = new Set(existing.map(({ _id }) => String(_id)));
  if (ids.length !== known.size || !ids.every((id) => known.has(id))) {
    throw new ApiError(
      409,
      'ORDER_MISMATCH',
      'Send every gallery image id exactly once. Reload and try again.',
    );
  }
  if (ids.length) {
    await GalleryImage.bulkWrite(
      ids.map((id, position) => ({
        updateOne: { filter: { _id: id }, update: { $set: { position } } },
      })),
    );
  }
  const images = await GalleryImage.find().sort({ position: 1 }).lean();
  res.json(new ApiResponse('Gallery reordered', images.map(adminView)));
}

export async function remove(req, res, storage) {
  const image = await GalleryImage.findByIdAndDelete(req.validated.params.id);
  if (!image) throw notFound();
  if (storage.configured) await removeQuietly(storage, image.key);
  res.json(new ApiResponse('Image deleted'));
}
