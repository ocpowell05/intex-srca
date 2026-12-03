/**
 * FILE: services/storage.service.js — Where uploaded files (photos, signed consent forms) are kept
 *
 * PURPOSE: One place that saves, sends and deletes uploaded files, so they survive deploys.
 *   • PHOTO_BUCKET set (production)  → a private S3 bucket. The server's IAM role gives access;
 *                                      no keys in the app. Files are never public: they are sent
 *                                      through the app, which checks sign-in / consent first.
 *   • PHOTO_BUCKET not set (laptop)   → the local uploads/ folder, as before.
 *
 * KEYS: the same relative paths stored in photos.file_path / consents.form_file_path,
 *       e.g. "field/2026/12/<uuid>.jpg". A key can never contain "..", so it can't point elsewhere.
 *
 * USED BY: middleware/upload.js, services/photoFile.service.js, services/fieldSync.service.js,
 *          controllers/consent.controller.js
 */

const fs = require('fs');
const path = require('path');

const BUCKET = process.env.PHOTO_BUCKET || '';
const LOCAL_DIR = path.resolve(__dirname, '..', 'uploads');

let s3;
function client() {
  if (!s3) {
    const { S3Client } = require('@aws-sdk/client-s3');
    s3 = new S3Client({ region: process.env.AWS_REGION || process.env.PHOTO_BUCKET_REGION || 'ap-southeast-2' });
  }
  return s3;
}
const cmd = (name, input) => new (require('@aws-sdk/client-s3')[name])({ Bucket: BUCKET, ...input });

/** The key if it is a safe relative path, else null. */
function cleanKey(key) {
  const k = String(key || '');
  if (!k || k.length > 500 || k.startsWith('/') || k.includes('\\')) return null;
  return k.split('/').every((p) => p && p !== '.' && p !== '..') ? k : null;
}
function localPath(key) {
  const k = cleanKey(key);
  if (!k) throw new Error('Unsafe storage key');
  return path.join(LOCAL_DIR, ...k.split('/'));
}
const isMissing = (err) => err && (err.code === 'ENOENT' || err.name === 'NoSuchKey' || err.name === 'NotFound' || err.$metadata?.httpStatusCode === 404);

/** Save a Buffer under key. */
async function putBuffer(key, buffer, contentType = 'application/octet-stream') {
  if (BUCKET) {
    if (!cleanKey(key)) throw new Error('Unsafe storage key');
    await client().send(cmd('PutObjectCommand', { Key: key, Body: buffer, ContentType: contentType, ServerSideEncryption: 'AES256' }));
    return;
  }
  const file = localPath(key);
  await fs.promises.mkdir(path.dirname(file), { recursive: true });
  await fs.promises.writeFile(file, buffer);
}

/** Move a temp file on this server's disk (e.g. from multer) into storage under key. */
async function putFile(key, tempPath, contentType) {
  if (BUCKET) {
    if (!cleanKey(key)) throw new Error('Unsafe storage key');
    const { size } = await fs.promises.stat(tempPath);
    await client().send(cmd('PutObjectCommand', {
      Key: key, Body: fs.createReadStream(tempPath), ContentLength: size, ContentType: contentType, ServerSideEncryption: 'AES256',
    }));
    await fs.promises.rm(tempPath, { force: true });
    return;
  }
  const file = localPath(key);
  await fs.promises.mkdir(path.dirname(file), { recursive: true });
  await fs.promises.rename(tempPath, file);
}

/** The whole file as a Buffer, or null if it isn't there. */
async function getBuffer(key) {
  try {
    if (!BUCKET) return await fs.promises.readFile(localPath(key));
    if (!cleanKey(key)) return null;
    const out = await client().send(cmd('GetObjectCommand', { Key: key }));
    return Buffer.from(await out.Body.transformToByteArray());
  } catch (err) {
    if (isMissing(err)) return null;
    throw err;
  }
}

async function exists(key) {
  if (!cleanKey(key)) return false;
  try {
    if (BUCKET) await client().send(cmd('HeadObjectCommand', { Key: key }));
    else await fs.promises.access(localPath(key));
    return true;
  } catch (err) {
    if (isMissing(err)) return false;
    throw err;
  }
}

/** Keys that start with prefix (a folder, ending in "/"), sorted. */
async function list(prefix) {
  if (!cleanKey(prefix.replace(/\/$/, ''))) return [];
  if (BUCKET) {
    const keys = [];
    let token;
    do {
      const out = await client().send(cmd('ListObjectsV2Command', { Prefix: prefix, ContinuationToken: token }));
      (out.Contents || []).forEach((o) => keys.push(o.Key));
      token = out.IsTruncated ? out.NextContinuationToken : undefined;
    } while (token);
    return keys.sort();
  }
  const names = await fs.promises.readdir(localPath(prefix.replace(/\/$/, ''))).catch(() => []);
  return names.map((n) => prefix + n).sort();
}

/** Delete files; missing ones are fine. Never throws (used for clean-up). */
async function remove(keys = []) {
  const safe = keys.filter(cleanKey);
  if (!safe.length) return;
  try {
    if (BUCKET) {
      for (let i = 0; i < safe.length; i += 1000) {
        await client().send(cmd('DeleteObjectsCommand', { Delete: { Objects: safe.slice(i, i + 1000).map((Key) => ({ Key })), Quiet: true } }));
      }
    } else {
      await Promise.all(safe.map((k) => fs.promises.rm(localPath(k), { force: true, recursive: true })));
    }
  } catch (err) {
    console.error('Could not delete stored files:', err.message);
  }
}

/** Send a stored file as the response. Calls onMissing() if it isn't there. */
async function send(res, key, contentType, onMissing) {
  if (!cleanKey(key)) return onMissing();
  if (!BUCKET) {
    res.type(contentType);
    return res.sendFile(localPath(key), { dotfiles: 'deny' }, (err) => { if (err && !res.headersSent) onMissing(); });
  }
  try {
    const out = await client().send(cmd('GetObjectCommand', { Key: key }));
    res.type(contentType);
    if (out.ContentLength != null) res.set('Content-Length', String(out.ContentLength));
    out.Body.on('error', () => res.destroy());
    out.Body.pipe(res);
  } catch (err) {
    if (isMissing(err) && !res.headersSent) return onMissing();
    console.error('Could not read stored file:', err.message);
    if (!res.headersSent) onMissing();
  }
}

module.exports = { putBuffer, putFile, getBuffer, exists, list, remove, send, cleanKey, usingS3: Boolean(BUCKET), LOCAL_DIR };
