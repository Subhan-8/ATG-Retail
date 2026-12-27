// Shrinks photos before upload. Pure JS (jimp), which also applies the camera's EXIF rotation.
const Jimp = require('jimp');

const MAX_SIDE = 1600;
const JPEG_QUALITY = 80;

/** Smaller copy in the same format, or the original buffer if it can't be made smaller. Never throws. */
async function compressImage(buffer, contentType) {
  if (contentType !== 'image/jpeg' && contentType !== 'image/png') return buffer; // videos, gif, webp
  try {
    const image = await Jimp.read(buffer);
    if (image.getWidth() > MAX_SIDE || image.getHeight() > MAX_SIDE) image.scaleToFit(MAX_SIDE, MAX_SIDE);
    if (contentType === 'image/jpeg') image.quality(JPEG_QUALITY);
    const out = await image.getBufferAsync(contentType);
    return out.length < buffer.length * 0.9 ? out : buffer;
  } catch (err) {
    console.warn('[COMPRESS] Keeping original image:', err.message);
    return buffer;
  }
}

module.exports = { compressImage };
