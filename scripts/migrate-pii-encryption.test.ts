import { describe, it, expect, vi } from 'vitest';
import { runPiiEncryptionMigration } from './migrate-pii-encryption.js';
import { isEncrypted, decryptSensitiveField } from '../server/v1/security/piiEncryption.js';

describe('OrbitHR PII Encryption Migration Script Suite (Staging Rehearsal)', () => {
  const SYNTHETIC_COMPANY_ID = 'test-company-c1';

  it('runs dry-run mode without modifying records, reporting planned migrations', async () => {
    const mockPrisma = {
      employee: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'emp-1', companyId: SYNTHETIC_COMPANY_ID, accountNumber: '50100234567890', taxIdentifier: 'ABCDE1234F' },
          { id: 'emp-2', companyId: SYNTHETIC_COMPANY_ID, accountNumber: null, taxIdentifier: null }
        ]),
        update: vi.fn()
      },
      employeeStatutoryProfile: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'prof-1', companyId: SYNTHETIC_COMPANY_ID, panNumber: 'XYZAB5678K' }
        ]),
        update: vi.fn()
      }
    };

    const report = await runPiiEncryptionMigration(mockPrisma as any, {
      mode: 'dry-run',
      companyId: SYNTHETIC_COMPANY_ID
    });

    expect(report.mode).toBe('dry-run');
    expect(report.summary.totalScanned).toBe(3); // emp-1 (2 fields) + prof-1 (1 field)
    expect(report.summary.migrated).toBe(3);
    expect(report.summary.skippedEmpty).toBe(2); // emp-2 (2 empty fields)
    expect(mockPrisma.employee.update).not.toHaveBeenCalled();
    expect(mockPrisma.employeeStatutoryProfile.update).not.toHaveBeenCalled();

    // Verify previews are properly masked
    expect(report.items[0].maskedPreview).toBe('•••• •••• •••• 7890');
    expect(report.items[1].maskedPreview).toBe('ABCDE••••F');
    expect(report.items[2].maskedPreview).toBe('XYZAB••••K');
  });

  it('runs execute mode: updates records with encrypted ciphertext', async () => {
    const updatedEmployees: any[] = [];
    const updatedProfiles: any[] = [];

    const mockPrisma = {
      employee: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'emp-1', companyId: SYNTHETIC_COMPANY_ID, accountNumber: '50100234567890', taxIdentifier: 'ABCDE1234F' }
        ]),
        update: vi.fn().mockImplementation(({ where, data }) => {
          updatedEmployees.push({ where, data });
          return Promise.resolve({ id: where.id, ...data });
        })
      },
      employeeStatutoryProfile: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'prof-1', companyId: SYNTHETIC_COMPANY_ID, panNumber: 'XYZAB5678K' }
        ]),
        update: vi.fn().mockImplementation(({ where, data }) => {
          updatedProfiles.push({ where, data });
          return Promise.resolve({ id: where.id, ...data });
        })
      }
    };

    const report = await runPiiEncryptionMigration(mockPrisma as any, {
      mode: 'execute',
      companyId: SYNTHETIC_COMPANY_ID
    });

    expect(report.summary.migrated).toBe(3);
    expect(report.summary.failed).toBe(0);
    expect(updatedEmployees).toHaveLength(2); // accountNumber, taxIdentifier
    expect(updatedProfiles).toHaveLength(1); // panNumber

    // Verify encrypted fields start with enc:v1:
    const encAccount = updatedEmployees[0].data.accountNumber;
    expect(isEncrypted(encAccount)).toBe(true);
    expect(decryptSensitiveField(encAccount)).toBe('50100234567890');

    const encPan = updatedProfiles[0].data.panNumber;
    expect(isEncrypted(encPan)).toBe(true);
    expect(decryptSensitiveField(encPan)).toBe('XYZAB5678K');
  });

  it('skips already encrypted records safely without double-encrypting', async () => {
    const mockPrisma = {
      employee: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'emp-1',
            companyId: SYNTHETIC_COMPANY_ID,
            accountNumber: 'enc:v1:YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXoxMjM0NTY3ODkw',
            taxIdentifier: 'enc:v1:YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXoxMjM0NTY3ODkw'
          }
        ]),
        update: vi.fn()
      },
      employeeStatutoryProfile: {
        findMany: vi.fn().mockResolvedValue([]),
        update: vi.fn()
      }
    };

    const report = await runPiiEncryptionMigration(mockPrisma as any, {
      mode: 'execute',
      companyId: SYNTHETIC_COMPANY_ID
    });

    expect(report.summary.alreadyEncrypted).toBe(2);
    expect(report.summary.migrated).toBe(0);
    expect(mockPrisma.employee.update).not.toHaveBeenCalled();
  });
});

