import { Router } from 'express';
import requireAdmin from '../middlewares/adminMiddleware.js';
import authenticate from '../middlewares/authMiddleware.js';
import createAdminGalleryRoutes from './adminGalleryRoutes.js';
import createAuthRoutes from './authRoutes.js';
import galleryRoutes from './galleryRoutes.js';
import healthRoutes from './healthRoutes.js';

export default function createApiRoutes(config, { storage }) {
  const router = Router();
  const admin = Router();
  router.use(healthRoutes);
  router.use('/gallery', galleryRoutes);
  router.use('/auth', createAuthRoutes(config));
  admin.use('/gallery', createAdminGalleryRoutes(config, storage));
  router.use('/admin', authenticate(config), requireAdmin, admin);
  return router;
}
