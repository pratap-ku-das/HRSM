import { PrismaClient } from '@prisma/client';
import {
  encryptSensitiveField,
  decryptSensitiveField,
  isEncrypted,
  maskAccountNumber,
  maskPan
} from '../server/v1/security/piiEncryption.js';

export interface PiiMigrationOptions {
  mode: 'dry-run' | 'execute' | 'verify' | 'report';
  batchSize?: number;
  companyId?: string;
}

export interface PiiMigrationRecordItem {
  model: 'Employee' | 'EmployeeStatutoryProfile';
  id: string;
  companyId: string;
  field: string;
  status: 'ALREADY_ENCRYPTED' | 'MIGRATED' | 'VERIFIED' | 'FAILED' | 'SKIPPED_EMPTY';
  maskedPreview?: string;
  error?: string;
}

export interface PiiMigrationReport {
  timestamp: string;
  mode: string;
  summary: {
    totalScanned: number;
    alreadyEncrypted: number;
    migrated: number;
    verified: number;
    failed: number;
    skippedEmpty: number;
  };
  items: PiiMigrationRecordItem[];
}

export async function runPiiEncryptionMigration(
  prisma: any,
  options: PiiMigrationOptions
): Promise<PiiMigrationReport> {
  const mode = options.mode || 'dry-run';
  const batchSize = options.batchSize || 100;
  const items: PiiMigrationRecordItem[] = [];

  const summary = {
    totalScanned: 0,
    alreadyEncrypted: 0,
    migrated: 0,
    verified: 0,
    failed: 0,
    skippedEmpty: 0
  };

  const whereClause = options.companyId ? { companyId: options.companyId } : {};

  // 1. Process Employee records (accountNumber, taxIdentifier)
  const employees = await prisma.employee.findMany({
    where: whereClause,
    select: { id: true, companyId: true, accountNumber: true, taxIdentifier: true },
    take: batchSize
  });

  for (const emp of employees) {
    // Process accountNumber
    if (!emp.accountNumber) {
      summary.skippedEmpty++;
    } else if (isEncrypted(emp.accountNumber)) {
      summary.alreadyEncrypted++;
      items.push({
        model: 'Employee',
        id: emp.id,
        companyId: emp.companyId,
        field: 'accountNumber',
        status: 'ALREADY_ENCRYPTED',
        maskedPreview: maskAccountNumber(emp.accountNumber)
      });
    } else {
      summary.totalScanned++;
      const encrypted = encryptSensitiveField(emp.accountNumber);
      if (mode === 'execute') {
        try {
          await prisma.employee.update({
            where: { id: emp.id },
            data: { accountNumber: encrypted }
          });
          summary.migrated++;
          items.push({
            model: 'Employee',
            id: emp.id,
            companyId: emp.companyId,
            field: 'accountNumber',
            status: 'MIGRATED',
            maskedPreview: maskAccountNumber(encrypted)
          });
        } catch (err: any) {
          summary.failed++;
          items.push({
            model: 'Employee',
            id: emp.id,
            companyId: emp.companyId,
            field: 'accountNumber',
            status: 'FAILED',
            error: err.message
          });
        }
      } else if (mode === 'verify') {
        const canDecrypt = decryptSensitiveField(emp.accountNumber);
        if (canDecrypt) {
          summary.verified++;
          items.push({
            model: 'Employee',
            id: emp.id,
            companyId: emp.companyId,
            field: 'accountNumber',
            status: 'VERIFIED',
            maskedPreview: maskAccountNumber(emp.accountNumber)
          });
        }
      } else {
        // dry-run
        summary.migrated++;
        items.push({
          model: 'Employee',
          id: emp.id,
          companyId: emp.companyId,
          field: 'accountNumber',
          status: 'MIGRATED',
          maskedPreview: maskAccountNumber(encrypted)
        });
      }
    }

    // Process taxIdentifier
    if (!emp.taxIdentifier) {
      summary.skippedEmpty++;
    } else if (isEncrypted(emp.taxIdentifier)) {
      summary.alreadyEncrypted++;
      items.push({
        model: 'Employee',
        id: emp.id,
        companyId: emp.companyId,
        field: 'taxIdentifier',
        status: 'ALREADY_ENCRYPTED',
        maskedPreview: maskPan(emp.taxIdentifier)
      });
    } else {
      summary.totalScanned++;
      const encrypted = encryptSensitiveField(emp.taxIdentifier);
      if (mode === 'execute') {
        try {
          await prisma.employee.update({
            where: { id: emp.id },
            data: { taxIdentifier: encrypted }
          });
          summary.migrated++;
          items.push({
            model: 'Employee',
            id: emp.id,
            companyId: emp.companyId,
            field: 'taxIdentifier',
            status: 'MIGRATED',
            maskedPreview: maskPan(encrypted)
          });
        } catch (err: any) {
          summary.failed++;
          items.push({
            model: 'Employee',
            id: emp.id,
            companyId: emp.companyId,
            field: 'taxIdentifier',
            status: 'FAILED',
            error: err.message
          });
        }
      } else {
        summary.migrated++;
        items.push({
          model: 'Employee',
          id: emp.id,
          companyId: emp.companyId,
          field: 'taxIdentifier',
          status: 'MIGRATED',
          maskedPreview: maskPan(encrypted)
        });
      }
    }
  }

  // 2. Process EmployeeStatutoryProfile (panNumber)
  const profiles = await prisma.employeeStatutoryProfile.findMany({
    where: whereClause,
    select: { id: true, companyId: true, panNumber: true },
    take: batchSize
  });

  for (const prof of profiles) {
    if (!prof.panNumber) {
      summary.skippedEmpty++;
    } else if (isEncrypted(prof.panNumber)) {
      summary.alreadyEncrypted++;
      items.push({
        model: 'EmployeeStatutoryProfile',
        id: prof.id,
        companyId: prof.companyId,
        field: 'panNumber',
        status: 'ALREADY_ENCRYPTED',
        maskedPreview: maskPan(prof.panNumber)
      });
    } else {
      summary.totalScanned++;
      const encrypted = encryptSensitiveField(prof.panNumber);
      if (mode === 'execute') {
        try {
          await prisma.employeeStatutoryProfile.update({
            where: { id: prof.id },
            data: { panNumber: encrypted }
          });
          summary.migrated++;
          items.push({
            model: 'EmployeeStatutoryProfile',
            id: prof.id,
            companyId: prof.companyId,
            field: 'panNumber',
            status: 'MIGRATED',
            maskedPreview: maskPan(encrypted)
          });
        } catch (err: any) {
          summary.failed++;
          items.push({
            model: 'EmployeeStatutoryProfile',
            id: prof.id,
            companyId: prof.companyId,
            field: 'panNumber',
            status: 'FAILED',
            error: err.message
          });
        }
      } else {
        summary.migrated++;
        items.push({
          model: 'EmployeeStatutoryProfile',
          id: prof.id,
          companyId: prof.companyId,
          field: 'panNumber',
          status: 'MIGRATED',
          maskedPreview: maskPan(encrypted)
        });
      }
    }
  }

  return {
    timestamp: new Date().toISOString(),
    mode,
    summary,
    items
  };
}

