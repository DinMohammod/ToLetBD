import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { getEnv } from '../../config/env.js';
import { badRequest } from '../errors.js';
import { decryptField, encryptField } from '../fieldCrypto.js';

export const MEDIA_URL_PREFIX = '/api/v1/media';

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
    throw badRequest('This file is not a photo we can read. Use a JPG, PNG or WebP photo.');
  }
}

const localDriver = {
  async save(name, data) {
    const dir = path.join(getEnv().UPLOAD_DIR, 'listings');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, name), data, { flag: 'wx' });
    return `${MEDIA_URL_PREFIX}/listings/${name}`;
  },
  async remove(name) {
    await fs.rm(path.join(getEnv().UPLOAD_DIR, 'listings', name), { force: true });
  },
};

const driver = () => localDriver;

/** Stores a listing photo and its thumbnail. Returns what the listing keeps about the photo. */
export async function saveListingPhoto(buffer) {
  const img = await processImage(buffer);
  const storageKey = crypto.randomBytes(16).toString('hex');
  const url = await driver().save(`${storageKey}.webp`, img.full);
  const thumbUrl = await driver().save(`${storageKey}_t.webp`, img.thumb);
  return { storageKey, url, thumbUrl, width: img.width, height: img.height };
}

export async function removeListingPhoto(storageKey) {
  if (!/^[a-f0-9]{32}$/.test(storageKey)) return;
  await Promise.all([
    driver().remove(`${storageKey}.webp`),
    driver().remove(`${storageKey}_t.webp`),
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
    throw badRequest('This file is not a photo we can read. Use a JPG, PNG or WebP photo.');
  }
  const storageKey = crypto.randomBytes(16).toString('hex');
  const dir = path.join(getEnv().UPLOAD_DIR, 'avatars');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, `${storageKey}.webp`), out, { flag: 'wx' });
  return { storageKey, url: `${MEDIA_URL_PREFIX}/avatars/${storageKey}.webp` };
}

export async function removeUserAvatar(storageKey) {
  if (!storageKey || !/^[a-f0-9]{32}$/.test(storageKey)) return;
  await fs.rm(path.join(getEnv().UPLOAD_DIR, 'avatars', `${storageKey}.webp`), { force: true });
}

/** Saves an optional complaint screenshot attachment (max 1600px WebP, metadata stripped). */
export async function saveComplaintAttachment(buffer) {
  let out;
  try {
    out = await sharp(buffer, { limitInputPixels: 25_000_000, failOn: 'error' })
      .rotate()
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
  } catch {
    throw badRequest('This file is not a photo we can read. Use a JPG, PNG or WebP image.');
  }
  const storageKey = crypto.randomBytes(16).toString('hex');
  const dir = path.join(getEnv().UPLOAD_DIR, 'complaints');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, `${storageKey}.webp`), out, { flag: 'wx' });
  return { storageKey, url: `${MEDIA_URL_PREFIX}/complaints/${storageKey}.webp` };
}

// ---------------------------------------------------------------- private documents

const PRIVATE_KEY_RX = /^[a-f0-9]{32}$/;
const privatePath = (key) => path.join(getEnv().PRIVATE_UPLOAD_DIR, `${key}.enc`);

/**
 * Stores a sensitive photo: NID, selfie, ownership proof or house nameplate. The photo is re-encoded
 * (drops GPS and other metadata), encrypted with the field key (AES-256-GCM) and written outside
 * UPLOAD_DIR, so no static route can ever serve it. Read it back only through an endpoint that checks
 * who is asking. Returns the storage key; there is no URL.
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
    throw badRequest('This file is not a photo we can read. Use a JPG, PNG or WebP photo.');
  }
  const key = crypto.randomBytes(16).toString('hex');
  await fs.mkdir(getEnv().PRIVATE_UPLOAD_DIR, { recursive: true });
  await fs.writeFile(privatePath(key), encryptField(out.toString('base64')), { flag: 'wx' });
  return key;
}

/** Decrypts a private document. Returns null if it is missing. */
export async function readPrivateDocument(key) {
  if (!key || !PRIVATE_KEY_RX.test(key)) return null;
  try {
    return Buffer.from(decryptField(await fs.readFile(privatePath(key), 'utf8')), 'base64');
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

export async function removePrivateDocument(key) {
  if (!key || !PRIVATE_KEY_RX.test(key)) return;
  await fs.rm(privatePath(key), { force: true });
}
