const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Minimal encrypted-at-rest local storage adapter. Swap STORAGE_PROVIDER=s3 and
// fill STORAGE_* env vars for a real cloud bucket — the interface below stays
// the same either way, so routes never need to change.
// TODO: implement S3 (or GCS) adapter when STORAGE_PROVIDER=s3 and credentials are supplied.

const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

function getKey() {
  const hex = process.env.STORAGE_ENCRYPTION_KEY;
  if (hex && hex.length === 64) return Buffer.from(hex, 'hex');
  return crypto.createHash('sha256').update('dev-only-insecure-key').digest(); // dev fallback only
}

function encryptBuffer(buffer) {
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-cbc', getKey(), iv);
  const encrypted = Buffer.concat([cipher.update(buffer), cipher.final()]);
  return Buffer.concat([iv, encrypted]); // prepend IV for decryption
}

function decryptBuffer(payload) {
  const iv = payload.subarray(0, 16);
  const encrypted = payload.subarray(16);
  const decipher = crypto.createDecipheriv('aes-256-cbc', getKey(), iv);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]);
}

async function saveEncryptedFile(buffer, filenameHint = 'file') {
  const storageKey = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}-${filenameHint}`;
  const encrypted = encryptBuffer(buffer);
  fs.writeFileSync(path.join(UPLOAD_DIR, storageKey), encrypted);
  return storageKey;
}

async function readDecryptedFile(storageKey) {
  const raw = fs.readFileSync(path.join(UPLOAD_DIR, storageKey));
  return decryptBuffer(raw);
}

module.exports = { saveEncryptedFile, readDecryptedFile };
