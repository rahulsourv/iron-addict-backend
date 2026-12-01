import express, { Router } from 'express';
import {
  create,
  listAll,
  remove,
  reorder,
  replaceImage,
  update,
} from '../controllers/galleryController.js';
import validate from '../middlewares/validateMiddleware.js';
import { IMAGE_TYPES } from '../models/GalleryImage.js';
import {
  idParams,
  reorderBody,
  updateBody,
  uploadQuery,
} from '../validations/galleryValidation.js';

export default function createAdminGalleryRoutes(config, storage) {
  const router = Router();
  const rawImage = express.raw({
    type: IMAGE_TYPES,
    limit: config.MAX_IMAGE_BYTES,
    inflate: false,
  });

  router.get('/', (req, res) => listAll(req, res, storage));
  router.post('/', rawImage, validate({ query: uploadQuery }), (req, res) =>
    create(req, res, storage),
  );
  router.put('/order', validate({ body: reorderBody }), reorder);
  router.patch(
    '/:id',
    validate({ params: idParams, body: updateBody }),
    update,
  );
  router.put(
    '/:id/image',
    rawImage,
    validate({ params: idParams }),
    (req, res) => replaceImage(req, res, storage),
  );
  router.delete('/:id', validate({ params: idParams }), (req, res) =>
    remove(req, res, storage),
  );
  return router;
}
