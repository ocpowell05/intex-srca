/**
 * FILE: services/image.service.js — Make an uploaded photo safe and the right size before it is stored
 *
 * PURPOSE: Every photo is decoded and written out again (sharp), which:
 *   • strips all metadata: EXIF, GPS location, camera details, embedded thumbnails and comments
 *     (sharp writes none unless asked), after turning the picture upright from its EXIF orientation;
 *   • shrinks it to a sensible size, so pages load quickly on Solomon Islands mobile data;
 *   • proves it really is an image: a file that only starts with image bytes fails to decode.
 *
 *   cleanPhoto(input, opts)  keep the shape, fit inside maxSize × maxSize (default 2000). Project report and
 *                            field app photos (middleware/upload.js storePhoto, services/fieldSync.service.js).
 *   cropToSlot(input, slot)  crop to a fixed shape and size, e.g. { width: 1600, height: 1200 } for 4:3.
 *                            Site page photos (Page 6, config/contentSections.js image fields). The crop keeps
 *                            the part of the picture with the most detail (sharp's "attention" strategy).
 *                            A photo under half the slot's size is refused (it would look blurry).
 *
 *   input: a file path or a Buffer. Both return { buffer, mime, ext, width, height }.
 *   Throws ImageError (with a message for staff) when the file can't be read as an image.
 *
 * Output is JPEG, except a PNG with transparency (a logo), which stays PNG so its background stays clear.
 */

const sharp = require('sharp');

const MAX_INPUT_PIXELS = 100_000_000; // refuse "decompression bombs": tiny files that expand to huge images
const JPEG = { quality: 82, mozjpeg: true };

class ImageError extends Error {}

function open(input) {
  // failOn 'error': accept the small warnings some phones' JPEGs trigger, refuse anything that won't decode.
  return sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' }).rotate();
}

async function encode(pipeline, keepAlpha) {
  try {
    const out = keepAlpha ? pipeline.png({ compressionLevel: 9 }) : pipeline.flatten({ background: '#ffffff' }).jpeg(JPEG);
    const { data, info } = await out.toBuffer({ resolveWithObject: true });
    return keepAlpha
      ? { buffer: data, mime: 'image/png', ext: 'png', width: info.width, height: info.height }
      : { buffer: data, mime: 'image/jpeg', ext: 'jpg', width: info.width, height: info.height };
  } catch (err) {
    throw new ImageError(/pixel limit/i.test(err.message)
      ? 'This photo is too large to process. Choose a smaller one.'
      : 'This file couldn’t be read as a photo. It may be damaged. Choose another one.');
  }
}

async function hasAlpha(input) {
  try {
    const meta = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
    return meta.format === 'png' && Boolean(meta.hasAlpha);
  } catch {
    return false; // encode() reports the real problem
  }
}

/** Upright, metadata-free copy that fits inside maxSize × maxSize (never enlarged). */
async function cleanPhoto(input, { maxSize = 2000 } = {}) {
  return encode(open(input).resize(maxSize, maxSize, { fit: 'inside', withoutEnlargement: true }), await hasAlpha(input));
}

/**
 * Upright, metadata-free copy cropped to exactly slot.width × slot.height.
 * A photo less than half the slot's size would look blurry when stretched, so it is refused.
 */
async function cropToSlot(input, { width, height }) {
  let meta;
  try {
    meta = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
  } catch {
    meta = null; // encode() reports the real problem
  }
  if (meta && meta.width && meta.height) {
    const turned = (meta.orientation || 1) >= 5; // EXIF orientations 5–8 swap width and height
    const w = turned ? meta.height : meta.width;
    const h = turned ? meta.width : meta.height;
    if (w < width / 2 || h < height / 2) {
      throw new ImageError(`This photo is too small (${w} × ${h} pixels) and would look blurry. Choose one at least ${Math.ceil(width / 2)} × ${Math.ceil(height / 2)}.`);
    }
  }
  return encode(open(input).resize(width, height, { fit: 'cover', position: sharp.strategy.attention }), false);
}

module.exports = { cleanPhoto, cropToSlot, ImageError };
