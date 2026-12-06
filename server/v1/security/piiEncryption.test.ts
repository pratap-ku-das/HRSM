import { describe, it, expect } from 'vitest';
import crypto from 'node:crypto';
import {
  encryptSensitiveField,
  decryptSensitiveField,
  isEncrypted,
  maskAccountNumber,
  maskPan,
  maskTaxIdentifier,
  computeBlindIndex,
  getPiiEncryptionKey
} from './piiEncryption.js';

describe('OrbitHR PII & Sensitive Financial Data Encryption Suite', () => {
  const SYNTHETIC_BANK_ACCOUNT = '50100234567890';
  const SYNTHETIC_PAN = 'ABCDE1234F';
  const SYNTHETIC_AADHAAR = '999988887777';

  describe('1. Authenticated Encryption & Decryption (AES-256-GCM)', () => {
    it('encrypts plaintext bank account and produces enc:v1: formatted string', () => {
      const encrypted = encryptSensitiveField(SYNTHETIC_BANK_ACCOUNT);
      expect(encrypted).toBeDefined();
      expect(isEncrypted(encrypted)).toBe(true);
      expect(encrypted?.startsWith('enc:v1:')).toBe(true);
      expect(encrypted).not.toContain(SYNTHETIC_BANK_ACCOUNT);
    });

    it('decrypts encrypted bank account back to exact plaintext', () => {
      const encrypted = encryptSensitiveField(SYNTHETIC_BANK_ACCOUNT);
      const decrypted = decryptSensitiveField(encrypted);
      expect(decrypted).toBe(SYNTHETIC_BANK_ACCOUNT);
    });

    it('encrypts and decrypts PAN correctly', () => {
      const encrypted = encryptSensitiveField(SYNTHETIC_PAN);
      expect(isEncrypted(encrypted)).toBe(true);
      const decrypted = decryptSensitiveField(encrypted);
      expect(decrypted).toBe(SYNTHETIC_PAN);
    });

    it('handles null, undefined, and empty string gracefully', () => {
      expect(encryptSensitiveField(null)).toBeNull();
      expect(encryptSensitiveField(undefined)).toBeNull();
      expect(encryptSensitiveField('')).toBeNull();

      expect(decryptSensitiveField(null)).toBeNull();
      expect(decryptSensitiveField(undefined)).toBeNull();
      expect(decryptSensitiveField('')).toBeNull();
    });

    it('is idempotent: encrypting an already-encrypted value returns it unchanged', () => {
      const firstPass = encryptSensitiveField(SYNTHETIC_BANK_ACCOUNT);
      const secondPass = encryptSensitiveField(firstPass);
      expect(secondPass).toBe(firstPass);
    });

    it('is non-deterministic: two encryptions of the same plaintext use different IVs', () => {
      const enc1 = encryptSensitiveField(SYNTHETIC_BANK_ACCOUNT);
      const enc2 = encryptSensitiveField(SYNTHETIC_BANK_ACCOUNT);
      expect(enc1).not.toBe(enc2);
      expect(decryptSensitiveField(enc1)).toBe(SYNTHETIC_BANK_ACCOUNT);
      expect(decryptSensitiveField(enc2)).toBe(SYNTHETIC_BANK_ACCOUNT);
    });
  });

  describe('2. Tamper Detection & Integrity Verification', () => {
    it('detects tampered ciphertext and throws PII_INTEGRITY_TAMPER', () => {
      const encrypted = encryptSensitiveField(SYNTHETIC_BANK_ACCOUNT)!;
      const rawBase64 = encrypted.slice('enc:v1:'.length);
      const buf = Buffer.from(rawBase64, 'base64');
      // Flip a bit in the ciphertext portion
      buf[buf.length - 1] ^= 0x01;
      const tampered = `enc:v1:${buf.toString('base64')}`;

      expect(() => decryptSensitiveField(tampered)).toThrowError(
        /Failed to decrypt PII data: integrity check failed/
      );
    });

    it('detects tampered authentication tag and rejects decryption', () => {
      const encrypted = encryptSensitiveField(SYNTHETIC_PAN)!;
      const rawBase64 = encrypted.slice('enc:v1:'.length);
      const buf = Buffer.from(rawBase64, 'base64');
      // Flip a bit in auth tag (bytes 12-27)
      buf[15] ^= 0x01;
      const tampered = `enc:v1:${buf.toString('base64')}`;

      expect(() => decryptSensitiveField(tampered)).toThrowError(
        /Failed to decrypt PII data: integrity check failed/
      );
    });

    it('rejects truncated or malformed payload lengths', () => {
      const malformed = 'enc:v1:YWJj'; // too short (< 28 bytes)
      expect(() => decryptSensitiveField(malformed)).toThrowError(
        /Corrupted encrypted PII payload/
      );
    });
  });

  describe('3. Backward-Compatibility with Legacy Plaintext Records', () => {
    it('transparently returns unencrypted legacy bank accounts as-is without error', () => {
      const legacyPlaintext = '12345678901234';
      expect(isEncrypted(legacyPlaintext)).toBe(false);
      const result = decryptSensitiveField(legacyPlaintext);
      expect(result).toBe(legacyPlaintext);
    });

    it('transparently returns unencrypted legacy PAN as-is without error', () => {
      const legacyPan = 'ABCDE9999Z';
      expect(isEncrypted(legacyPan)).toBe(false);
      const result = decryptSensitiveField(legacyPan);
      expect(result).toBe(legacyPan);
    });
  });

  describe('4. Display Masking Utilities', () => {
    it('masks plaintext bank account showing only last 4 digits', () => {
      const masked = maskAccountNumber(SYNTHETIC_BANK_ACCOUNT);
      expect(masked).toBe('•••• •••• •••• 7890');
    });

    it('masks encrypted bank account transparently without caller needing to decrypt', () => {
      const encrypted = encryptSensitiveField(SYNTHETIC_BANK_ACCOUNT);
      const masked = maskAccountNumber(encrypted);
      expect(masked).toBe('•••• •••• •••• 7890');
    });

    it('masks PAN showing first 5 characters and last character', () => {
      const masked = maskPan(SYNTHETIC_PAN);
      expect(masked).toBe('ABCDE••••F');
    });

    it('masks encrypted PAN transparently', () => {
      const encrypted = encryptSensitiveField(SYNTHETIC_PAN);
      const masked = maskPan(encrypted);
      expect(masked).toBe('ABCDE••••F');
    });

    it('masks 12-digit Aadhaar / tax identifier', () => {
      const masked = maskTaxIdentifier(SYNTHETIC_AADHAAR);
      expect(masked).toBe('•••• •••• 7777');
    });
  });

  describe('5. Searchable Blind Indexing', () => {
    it('computes repeatable blind index for identical values', () => {
      const index1 = computeBlindIndex(SYNTHETIC_PAN, 'tenant-alpha');
      const index2 = computeBlindIndex(SYNTHETIC_PAN, 'tenant-alpha');
      expect(index1).toBe(index2);
      expect(index1).toHaveLength(64); // SHA-256 hex string
    });

    it('computes matching index whether input is plaintext or encrypted', () => {
      const encrypted = encryptSensitiveField(SYNTHETIC_PAN);
      const indexFromPlain = computeBlindIndex(SYNTHETIC_PAN, 'tenant-alpha');
      const indexFromEncrypted = computeBlindIndex(encrypted, 'tenant-alpha');
      expect(indexFromPlain).toBe(indexFromEncrypted);
    });

    it('enforces tenant scoping: different tenants produce different blind indexes for same PAN', () => {
      const indexTenantA = computeBlindIndex(SYNTHETIC_PAN, 'tenant-alpha');
      const indexTenantB = computeBlindIndex(SYNTHETIC_PAN, 'tenant-beta');
      expect(indexTenantA).not.toBe(indexTenantB);
    });

    it('is case-insensitive for PAN searches (e.g. abcde1234f matches ABCDE1234F)', () => {
      const indexLower = computeBlindIndex('abcde1234f', 'tenant-alpha');
      const indexUpper = computeBlindIndex('ABCDE1234F', 'tenant-alpha');
      expect(indexLower).toBe(indexUpper);
    });
  });

  describe('6. Key Rotation Simulation', () => {
    it('decrypts with old key and re-encrypts with new key cleanly', () => {
      const key1 = crypto.randomBytes(32);
      const key2 = crypto.randomBytes(32);

      // Encrypt with Key 1
      const encKey1 = encryptSensitiveField(SYNTHETIC_BANK_ACCOUNT, key1);
      expect(decryptSensitiveField(encKey1, key1)).toBe(SYNTHETIC_BANK_ACCOUNT);

      // Decrypt with Key 1 and re-encrypt with Key 2
      const decrypted = decryptSensitiveField(encKey1, key1);
      const encKey2 = encryptSensitiveField(decrypted, key2);

      // Key 1 can no longer decrypt encKey2
      expect(() => decryptSensitiveField(encKey2, key1)).toThrow();
      // Key 2 successfully decrypts encKey2
      expect(decryptSensitiveField(encKey2, key2)).toBe(SYNTHETIC_BANK_ACCOUNT);
    });
  });
});

