import { Router } from 'express';
import { listPublished } from '../controllers/galleryController.js';

const router = Router();
router.get('/', listPublished);

export default router;
