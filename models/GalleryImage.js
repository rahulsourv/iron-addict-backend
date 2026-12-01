import mongoose from 'mongoose';

export const IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
];

const schema = new mongoose.Schema(
  {
    key: { type: String, required: true, maxlength: 200 },
    url: { type: String, required: true, maxlength: 1024 },
    contentType: { type: String, enum: IMAGE_TYPES, required: true },
    size: { type: Number, required: true, min: 1 },
    alt: { type: String, trim: true, maxlength: 160, default: '' },
    caption: { type: String, trim: true, maxlength: 200, default: '' },
    position: { type: Number, required: true, min: 0 },
    isPublished: { type: Boolean, default: true },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);
schema.index({ key: 1 }, { unique: true });
schema.index({ isPublished: 1, position: 1 });

export default mongoose.model('GalleryImage', schema);
