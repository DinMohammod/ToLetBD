import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { getEnv } from '../../config/env.js';
import { badRequest } from '../errors.js';
import { decryptField, encryptField } from '../fieldCrypto.js';
import { PrivateDocument } from './privateDocument.model.js';

export const MEDIA_URL_PREFIX = '/api/v1/media';

const unreadable = () =>
  badRequest('This file is not a photo we can read. Use a JPG, PNG or WebP photo.');

/**
 * Re-encodes an uploaded photo. Re-encoding drops all metadata, including the GPS position phones
 * write into photos: that position would reveal the exact location before unlock.
 */
async function processImage(buffer) {
  try {
    const base = sharp(buffer, { limitInputPixels: 50_000_000, failOn: 'error' }).rotate();
    const full = await base
      .clone()
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer({ resolveWithObject: true });
    const thumb = await base
      .clone()
      .resize({ width: 480, height: 360, fit: 'cover' })
      .webp({ quality: 72 })
      .toBuffer();
    return { full: full.data, width: full.info.width, height: full.info.height, thumb };
  } catch {
    throw unreadable();
  }
}

// ---------------------------------------------------------------- public photos

/**
 * Drivers for public images (listing photos, avatars). save(folder, name, bytes) returns the URL
 * the app shows; remove(folder, name) deletes it. Names are random hex plus ".webp".
 */
const localDriver = {
  async save(folder, name, data) {
    const dir = path.join(getEnv().UPLOAD_DIR, folder);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, name), data, { flag: 'wx' });
    return `${MEDIA_URL_PREFIX}/${folder}/${name}`;
  },
  async remove(folder, name) {
    await fs.rm(path.join(getEnv().UPLOAD_DIR, folder, name), { force: true });
  },
};

/** Cloudinary's upload API, called directly (no SDK): signed requests with the API secret. */
const cloudinaryPublicId = (folder, name) =>
  `${getEnv().CLOUDINARY_FOLDER}/${folder}/${name.replace(/\.webp$/, '')}`;

function cloudinarySign(params) {
  const toSign = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return crypto
    .createHash('sha1')
    .update(toSign + getEnv().CLOUDINARY_API_SECRET)
    .digest('hex');
}

async function cloudinaryCall(action, params, file) {
  const env = getEnv();
  const body = new FormData();
  const signed = { ...params, timestamp: Math.floor(Date.now() / 1000) };
  for (const [k, v] of Object.entries(signed)) body.append(k, String(v));
  body.append('api_key', env.CLOUDINARY_API_KEY);
  body.append('signature', cloudinarySign(signed));
  if (file) body.append('file', new Blob([file], { type: 'image/webp' }), 'image.webp');
  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(env.CLOUDINARY_CLOUD_NAME)}/image/${action}`,
    { method: 'POST', body, signal: AbortSignal.timeout(20_000) },
  );
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Cloudinary ${action} failed (HTTP ${res.status})`);
  return json;
}

const cloudinaryDriver = {
  async save(folder, name, data) {
    const out = await cloudinaryCall(
      'upload',
      { public_id: cloudinaryPublicId(folder, name) },
      data,
    );
    return out.secure_url;
  },
  async remove(folder, name) {
    await cloudinaryCall('destroy', { public_id: cloudinaryPublicId(folder, name) });
  },
};

const driver = () => (getEnv().STORAGE_DRIVER === 'cloudinary' ? cloudinaryDriver : localDriver);

/** Stores a listing photo and its thumbnail. Returns what the listing keeps about the photo. */
export async function saveListingPhoto(buffer) {
  const img = await processImage(buffer);
  const storageKey = crypto.randomBytes(16).toString('hex');
  const url = await driver().save('listings', `${storageKey}.webp`, img.full);
  const thumbUrl = await driver().save('listings', `${storageKey}_t.webp`, img.thumb);
  return { storageKey, url, thumbUrl, width: img.width, height: img.height };
}

export async function removeListingPhoto(storageKey) {
  if (!/^[a-f0-9]{32}$/.test(storageKey)) return;
  await Promise.all([
    driver().remove('listings', `${storageKey}.webp`),
    driver().remove('listings', `${storageKey}_t.webp`),
  ]);
}

/** Saves a user profile avatar (400×400 square WebP, metadata stripped). */
export async function saveUserAvatar(buffer) {
  let out;
  try {
    out = await sharp(buffer, { limitInputPixels: 25_000_000, failOn: 'error' })
      .rotate()
      .resize({ width: 400, height: 400, fit: 'cover' })
      .webp({ quality: 80 })
      .toBuffer();
  } catch {
    throw unreadable();
  }
  const storageKey = crypto.randomBytes(16).toString('hex');
  const url = await driver().save('avatars', `${storageKey}.webp`, out);
  return { storageKey, url };
}

export async function removeUserAvatar(storageKey) {
  if (!storageKey || !/^[a-f0-9]{32}$/.test(storageKey)) return;
  await driver().remove('avatars', `${storageKey}.webp`);
}

// ---------------------------------------------------------------- private documents

const PRIVATE_KEY_RX = /^[a-f0-9]{32}$/;
const legacyPath = (key) => path.join(getEnv().PRIVATE_UPLOAD_DIR, `${key}.enc`);

/**
 * Stores a sensitive photo: NID, selfie, ownership proof, house nameplate or complaint screenshot.
 * The photo is re-encoded (drops GPS and other metadata), encrypted with the field key (AES-256-GCM)
 * and kept in the database, never as a file a URL could reach. Read it back only through an endpoint
 * that checks who is asking. Returns the storage key; there is no URL.
 */
export async function savePrivateDocument(buffer) {
  let out;
  try {
    out = await sharp(buffer, { limitInputPixels: 50_000_000, failOn: 'error' })
      .rotate()
      .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer();
  } catch {
    throw unreadable();
  }
  const key = crypto.randomBytes(16).toString('hex');
  await PrivateDocument.create({ _id: key, data: encryptField(out.toString('base64')) });
  return key;
}

/** Decrypts a private document. Returns null if it is missing. */
export async function readPrivateDocument(key) {
  if (!key || !PRIVATE_KEY_RX.test(key)) return null;
  const doc = await PrivateDocument.findById(key).lean();
  let encrypted = doc?.data;
  if (!encrypted) {
    // Documents saved before they moved to the database.
    try {
      encrypted = await fs.readFile(legacyPath(key), 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') return null;
      throw err;
    }
  }
  return Buffer.from(decryptField(encrypted), 'base64');
}

export async function removePrivateDocument(key) {
  if (!key || !PRIVATE_KEY_RX.test(key)) return;
  await Promise.all([
    PrivateDocument.deleteOne({ _id: key }),
    fs.rm(legacyPath(key), { force: true }),
  ]);
}
