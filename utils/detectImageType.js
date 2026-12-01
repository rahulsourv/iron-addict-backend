// Identifies an image from its leading bytes, so a wrong Content-Type
// header cannot put a non-image file into the bucket.
export default function detectImageType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { contentType: 'image/jpeg', extension: 'jpg' };
  }
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buffer.subarray(0, 8).equals(png)) {
    return { contentType: 'image/png', extension: 'png' };
  }
  if (
    buffer.toString('latin1', 0, 4) === 'RIFF' &&
    buffer.toString('latin1', 8, 12) === 'WEBP'
  ) {
    return { contentType: 'image/webp', extension: 'webp' };
  }
  if (
    buffer.toString('latin1', 4, 8) === 'ftyp' &&
    ['avif', 'avis'].includes(buffer.toString('latin1', 8, 12))
  ) {
    return { contentType: 'image/avif', extension: 'avif' };
  }
  return null;
}
