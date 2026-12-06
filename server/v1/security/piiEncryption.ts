import crypto from 'node:crypto';

/**
 * OrbitHR PII & Sensitive Financial Data Encryption Service
 * 
 * Provides AES-256-GCM authenticated envelope encryption, blind indexing
 * for searchable lookups without plaintext exposure, and standard masking.
 * 
 * Wire format: "enc:v1:<base64(iv:12 + authTag:16 + ciphertext)>"
 */

const ENCRYPTION_PREFIX = 'enc:v1:';
const BLIND_INDEX_SALT_DEFAULT = 'orbithr-blind-index-pii-v1';

/**
 * Retrieve the 32-byte AES-256 master key for PII encryption.
 * Priority:
 * 1. PII_ENCRYPTION_KEY (base64 or hex)
 * 2. ENCRYPTION_KEY (base64 or hex)
 * 3. In non-production (test/dev), deterministic derivation from JWT_SECRET or local fallback.
 */
export function getPiiEncryptionKey(): Buffer {
  const envKey = process.env.PII_ENCRYPTION_KEY || process.env.ENCRYPTION_KEY;
  if (envKey) {
    if (/^[A-Za-z0-9+/]{43}=$/.test(envKey)) {
      return Buffer.from(envKey, 'base64');
    }
    if (/^[0-9a-fA-F]{64}$/.test(envKey)) {
      return Buffer.from(envKey, 'hex');
    }
    if (Buffer.byteLength(envKey, 'utf8') === 32) {
      return Buffer.from(envKey, 'utf8');
    }
    // Hash arbitrary length secret to 32 bytes
    return crypto.createHash('sha256').update(envKey).digest();
  }

  if (process.env.NODE_ENV === 'production') {
    throw Object.assign(
      new Error('PII_ENCRYPTION_KEY is required in production environment.'),
      { status: 503, code: 'PII_ENCRYPTION_NOT_CONFIGURED' }
    );
  }

  // Safe development / test fallback (deterministic HMAC)
  const devSeed = process.env.JWT_SECRET || 'orbithr-dev-pii-synthetic-key-32b-seed';
  return crypto.createHmac('sha256', 'orbithr-pii-fallback').update(devSeed).digest();
}

/**
 * Check if a string is already encrypted in the OrbitHR PII format.
 */
export function isEncrypted(value?: string | null): boolean {
  return typeof value === 'string' && value.startsWith(ENCRYPTION_PREFIX);
}

/**
 * Encrypt a plaintext sensitive value using AES-256-GCM.
 * Idempotent: If value is already encrypted, returns it unchanged.
 */
export function encryptSensitiveField(plaintext?: string | null, customKey?: Buffer): string | null {
  if (plaintext === null || plaintext === undefined || plaintext === '') {
    return null;
  }
  const str = String(plaintext);
  if (isEncrypted(str)) {
    return str;
  }

  const key = customKey || getPiiEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

  const ciphertext = Buffer.concat([
    cipher.update(str, 'utf8'),
    cipher.final()
  ]);
  const authTag = cipher.getAuthTag();

  // Pack: 12-byte IV + 16-byte Auth Tag + Ciphertext
  const payload = Buffer.concat([iv, authTag, ciphertext]);
  return `${ENCRYPTION_PREFIX}${payload.toString('base64')}`;
}

/**
 * Decrypt a sensitive field.
 * Backward-compatible: If the field is legacy plaintext, returns it as-is.
 */
export function decryptSensitiveField(value?: string | null, customKey?: Buffer): string | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const str = String(value);
  if (!isEncrypted(str)) {
    return str; // Legacy unencrypted value (transparent backward-compatibility)
  }

  const key = customKey || getPiiEncryptionKey();
  const rawBase64 = str.slice(ENCRYPTION_PREFIX.length);
  const packed = Buffer.from(rawBase64, 'base64');

  if (packed.length < 28) {
    throw Object.assign(new Error('Corrupted encrypted PII payload (invalid length).'), {
      status: 500,
      code: 'PII_PAYLOAD_CORRUPT'
    });
  }

  const iv = packed.subarray(0, 12);
  const authTag = packed.subarray(12, 28);
  const ciphertext = packed.subarray(28);

  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([
      decipher.update(ciphertext),
      decipher.final()
    ]).toString('utf8');
  } catch (err: any) {
    throw Object.assign(new Error('Failed to decrypt PII data: integrity check failed or invalid key.'), {
      status: 500,
      code: 'PII_INTEGRITY_TAMPER'
    });
  }
}

/**
 * Compute an HMAC-SHA256 blind index for exact search match without plaintext storage.
 */
export function computeBlindIndex(value?: string | null, tenantId: string = ''): string | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const plaintext = isEncrypted(value) ? decryptSensitiveField(value) : String(value);
  if (!plaintext) return null;

  const normalized = plaintext.trim().toUpperCase();
  const salt = process.env.PII_BLIND_INDEX_SALT || BLIND_INDEX_SALT_DEFAULT;
  return crypto
    .createHmac('sha256', `${salt}:${tenantId}`)
    .update(normalized)
    .digest('hex');
}

/**
 * Mask a bank account number for display (e.g. "•••• •••• •••• 5678").
 * Safely decrypts first if value is in encrypted format.
 */
export function maskAccountNumber(account?: string | null): string {
  if (!account) return '';
  let plain = String(account);
  if (isEncrypted(account)) {
    try {
      plain = decryptSensitiveField(account) || '';
    } catch {
      return '•••• •••• •••• ••••';
    }
  }
  const clean = plain.trim();
  if (clean.length <= 4) return '••••';
  const last4 = clean.slice(-4);
  return `•••• •••• •••• ${last4}`;
}

/**
 * Mask an Indian PAN number for display (e.g. "ABCDE••••F").
 * Safely decrypts first if value is in encrypted format.
 */
export function maskPan(pan?: string | null): string {
  if (!pan) return '';
  let plain = String(pan);
  if (isEncrypted(pan)) {
    try {
      plain = decryptSensitiveField(pan) || '';
    } catch {
      return '••••••••••';
    }
  }
  const clean = plain.trim().toUpperCase();
  if (clean.length !== 10) {
    return clean.length > 4 ? `••••${clean.slice(-4)}` : '••••';
  }
  return `${clean.slice(0, 5)}••••${clean.slice(9)}`;
}

/**
 * Mask Aadhaar or tax identifier.
 */
export function maskTaxIdentifier(taxId?: string | null): string {
  if (!taxId) return '';
  const plain = isEncrypted(taxId) ? (decryptSensitiveField(taxId) || '') : String(taxId);
  const clean = plain.trim().toUpperCase();
  if (clean.length === 10) {
    return maskPan(clean);
  }
  if (clean.length === 12) {
    return `•••• •••• ${clean.slice(-4)}`;
  }
  return clean.length > 4 ? `••••${clean.slice(-4)}` : '••••';
}

