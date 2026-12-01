import { z } from 'zod';

const objectId = z.string().regex(/^[a-f0-9]{24}$/);
const alt = z.string().trim().max(160);
const caption = z.string().trim().max(200);

export const idParams = z.strictObject({ id: objectId });

// Uploads send the raw image as the body, so the text fields ride in the query.
export const uploadQuery = z.strictObject({
  alt: alt.optional(),
  caption: caption.optional(),
  isPublished: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
});

export const updateBody = z
  .strictObject({
    alt: alt.optional(),
    caption: caption.optional(),
    isPublished: z.boolean().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, 'Nothing to update');

export const reorderBody = z.strictObject({
  ids: z
    .array(objectId)
    .max(1000)
    .refine((ids) => new Set(ids).size === ids.length, 'Duplicate ids'),
});
