import bcrypt from 'bcryptjs';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { ensureDefaultLeaveWorkflow, ensureDefaultExpenseWorkflow } from './workflows.js';
import { ensureDefaultPlans, initializeSubscriptionCheckout, TRIAL_PERIOD_DAYS } from './subscription/subscriptionManager.js';

export const ALLOWED_PLAN_CODES = [
  'STARTER',
  'GROWTH',
  'BUSINESS',
  'STARTER_YEARLY',
  'GROWTH_YEARLY',
  'BUSINESS_YEARLY',
] as const;

export const registerCompanySchema = z.object({
  companyData: z.object({
    name: z.string().trim().min(2, 'Company name must be at least 2 characters.').max(160),
    email: z.union([z.literal(''), z.string().trim().email('Enter a valid official company email.')]).optional(),
    phone: z.string().trim().max(30).optional(),
    address: z.string().trim().max(500).optional(),
    industry: z.string().trim().max(120).optional(),
    size: z.string().trim().max(60).optional(),
    workspaceSlug: z.string().trim().max(80).optional(),
  }),
  adminData: z.object({
    fullName: z.string().trim().min(2, 'Admin full name must be at least 2 characters.').max(120),
    email: z.string().trim().email('Enter a valid administrator email.'),
    password: z.string().min(10, 'Admin password must contain at least 10 characters.').max(128),
  }),
  plan: z.string().optional(),
  paymentMode: z.enum(['TRIAL_AUTOPAY', 'PAY_NOW']).default('TRIAL_AUTOPAY'),
});

export type RegisterCompanyInput = z.infer<typeof registerCompanySchema>;

function sanitizeSlug(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-+/g, '-')
    .slice(0, 48);
  return cleaned || 'company';
}

export async function provisionCompanyWorkspace(
  prisma: PrismaClient,
  input: RegisterCompanyInput,
  ipAddress: string,
) {
  const { companyData, adminData, plan, paymentMode } = input;
  const adminEmail = adminData.email.toLowerCase();
  const companyEmail = (companyData.email || adminEmail).toLowerCase();

  // Check duplicate admin email before touching external payment providers or creating records
  const existingUser = await prisma.user.findUnique({
    where: { email: adminEmail },
    select: { id: true },
  });
  if (existingUser) {
    throw Object.assign(
      new Error('An account with this administrator email already exists. Please sign in or use a different email.'),
      { status: 409, code: 'EMAIL_EXISTS' },
    );
  }

  const rawPlan = String(plan || 'STARTER').toUpperCase();
  const planCode = (ALLOWED_PLAN_CODES as readonly string[]).includes(rawPlan) ? rawPlan : 'STARTER';
  const basePlanTier = planCode.startsWith('BUSINESS')
    ? 'BUSINESS'
    : planCode.startsWith('GROWTH')
    ? 'GROWTH'
    : 'STARTER';

  const baseSlug = sanitizeSlug(companyData.workspaceSlug || companyData.name);
  let resolvedSlug = baseSlug;
  const existingSlug = await prisma.company.findUnique({
    where: { slug: resolvedSlug },
    select: { id: true },
  });
  if (existingSlug) {
    resolvedSlug = `${baseSlug}-${Math.floor(1000 + Math.random() * 9000)}`;
  }

  await ensureDefaultPlans(prisma);
  const selectedDbPlan = await prisma.subscriptionPlan.findUnique({
    where: { code: planCode },
  });

  const passwordHash = await bcrypt.hash(adminData.password, 12);
  const now = new Date();
  const trialEndsAt = new Date(now.getTime() + TRIAL_PERIOD_DAYS * 86_400_000);
  const isPayNow = paymentMode === 'PAY_NOW';

  const provisioned = await prisma.$transaction(async (tx) => {
    const company = await tx.company.create({
      data: {
        name: companyData.name,
        slug: resolvedSlug,
        email: companyEmail,
        phone: companyData.phone || '',
        address: companyData.address || '',
        industry: companyData.industry || 'Software & Technology',
        size: companyData.size || '11-50 employees',
        plan: basePlanTier as any,
      },
    });

    let companySubscription: any = null;
    if (selectedDbPlan) {
      companySubscription = await tx.companySubscription.create({
        data: {
          companyId: company.id,
          planId: selectedDbPlan.id,
          status: isPayNow ? 'PENDING' : 'TRIAL',
          currentPeriodStart: now,
          currentPeriodEnd: isPayNow ? null : trialEndsAt,
          trialEndsAt: isPayNow ? null : trialEndsAt,
        },
      });

      await tx.subscriptionAuditLog.create({
        data: {
          companyId: company.id,
          subscriptionId: companySubscription.id,
          action: isPayNow ? 'CHECKOUT_INITIATED' : 'TRIAL_STARTED',
          newStatus: isPayNow ? 'PENDING' : 'TRIAL',
          reason: isPayNow
            ? `Workspace registered with Pay Now selected for ${selectedDbPlan.name} plan; awaiting payment verification.`
            : `Registration 14-day trial initiated for ${selectedDbPlan.name} plan.`,
        },
      });
    }

    const adminUser = await tx.user.create({
      data: {
        companyId: company.id,
        email: adminEmail,
        fullName: adminData.fullName,
        role: 'COMPANY_ADMIN',
        passwordHash,
        emailVerifiedAt: now,
        avatarUrl: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&auto=format&fit=crop&q=80',
      },
    });

    const settings = await tx.companySettings.create({
      data: {
        companyId: company.id,
        companyName: company.name,
        legalEntityName: company.name,
        taxRegistrationNumber: '',
        officialEmail: companyEmail,
        officialPhone: companyData.phone || '',
        registeredAddress: companyData.address || '',
        industry: company.industry,
        companySize: company.size,
        currency: 'INR',
        currencySymbol: '₹',
        timezone: 'Asia/Kolkata',
        workDays: [1, 2, 3, 4, 5],
        businessHoursStart: '09:30',
        businessHoursEnd: '18:30',
        enableAutomaticOvertime: true,
        enableAuditLogging: true,
        defaultProbationPeriodMonths: 3,
      },
    });

    // Seed default departments and starter designations so employee onboarding works out of the box
    const execDept = await tx.department.create({
      data: { companyId: company.id, name: 'Executive & Leadership', code: 'EXEC', budget: 0, location: companyData.address || 'Headquarters', description: 'Core leadership.' },
    });
    const engDept = await tx.department.create({
      data: { companyId: company.id, name: 'Engineering & Technology', code: 'ENG', budget: 0, location: companyData.address || 'Headquarters', description: 'Software engineering.' },
    });
    const hrDept = await tx.department.create({
      data: { companyId: company.id, name: 'People Operations & HR', code: 'HR', budget: 0, location: companyData.address || 'Headquarters', description: 'Human resources and talent acquisition.' },
    });

    await tx.designation.createMany({
      data: [
        { companyId: company.id, departmentId: execDept.id, title: 'Director / Founder', gradeLevel: 'L6', description: 'Executive leadership' },
        { companyId: company.id, departmentId: engDept.id, title: 'Software Engineer', gradeLevel: 'L3', description: 'Software engineering' },
        { companyId: company.id, departmentId: engDept.id, title: 'Senior Software Engineer', gradeLevel: 'L4', description: 'Senior engineering' },
        { companyId: company.id, departmentId: hrDept.id, title: 'HR Executive', gradeLevel: 'L3', description: 'People operations' },
        { companyId: company.id, departmentId: hrDept.id, title: 'HR Manager', gradeLevel: 'L5', description: 'People operations leadership' },
      ],
    });

    // Seed default salary template so onboarding Step 3 (Salary) works immediately
    await tx.salaryStructure.create({
      data: {
        companyId: company.id,
        name: 'India Standard Monthly',
        code: 'IN_STD',
        description: 'Default standard Indian CTC salary structure (Basic, HRA, Special Allowance).',
        components: {
          create: [
            { code: 'BASIC', name: 'Basic Salary', kind: 'EARNING', method: 'FIXED', value: 30000, taxable: true, proratable: true, sequence: 1 },
            { code: 'HRA', name: 'House Rent Allowance', kind: 'EARNING', method: 'PERCENT_BASIC', value: 40, taxable: true, proratable: true, sequence: 2 },
            { code: 'SPECIAL', name: 'Special Allowance', kind: 'EARNING', method: 'FIXED', value: 10000, taxable: true, proratable: true, sequence: 3 },
          ],
        },
      },
    });

    // Seed default leave categories (Annual, Sick, Casual) as promised on signup
    await tx.leaveType.createMany({
      data: [
        { companyId: company.id, name: 'Annual Leave', code: 'ANNUAL', daysAllowedPerYear: 18, isPaid: true, color: '#6366f1', accrualFrequency: 'ANNUAL', carryForwardDays: 5 },
        { companyId: company.id, name: 'Sick Leave', code: 'SICK', daysAllowedPerYear: 12, isPaid: true, color: '#ef4444', accrualFrequency: 'ANNUAL', carryForwardDays: 0 },
        { companyId: company.id, name: 'Casual Leave', code: 'CASUAL', daysAllowedPerYear: 8, isPaid: true, color: '#10b981', accrualFrequency: 'ANNUAL', carryForwardDays: 0 },
      ],
    });

    // Seed default shift template and attendance policy
    const defaultShift = await tx.shiftTemplate.create({
      data: {
        companyId: company.id,
        name: 'General Day Shift',
        code: 'DAY_SHIFT',
        type: 'FIXED',
        startMinute: 9 * 60 + 30,
        endMinute: 18 * 60 + 30,
        breakMinutes: 60,
        weeklyOffDays: [0, 6],
        active: true,
      },
    });

    await tx.attendancePolicy.create({
      data: {
        companyId: company.id,
        shiftTemplateId: defaultShift.id,
        name: 'Standard Attendance Policy',
        graceInMinutes: 15,
        graceOutMinutes: 15,
        halfDayAfterMinutes: 240,
        fullDayMinutes: 480,
        overtimeAfterMinutes: 480,
        effectiveFrom: now,
        active: true,
      },
    });

    // Seed default active workflows for Leave and Expense approvals
    await ensureDefaultLeaveWorkflow(tx, company.id, adminUser.id);
    await ensureDefaultExpenseWorkflow(tx, company.id, adminUser.id);

    await tx.auditLog.create({
      data: {
        companyId: company.id,
        userId: adminUser.id,
        userName: adminUser.fullName,
        userRole: adminUser.role,
        action: 'REGISTER_COMPANY',
        category: 'SYSTEM',
        details: `Company workspace ${company.name} (${company.slug}) provisioned with starter organization, leave, attendance, and payroll defaults.`,
        ipAddress: ipAddress || '127.0.0.1',
      },
    });

    const { passwordHash: _omitted, ...safeAdminUser } = adminUser;
    return { company, user: safeAdminUser, settings, subscription: companySubscription };
  });

  // Initialize Razorpay checkout outside DB transaction so external latency never locks DB
  let checkout: any = null;
  try {
    checkout = await initializeSubscriptionCheckout(prisma, provisioned.company.id, planCode, {
      withTrial: !isPayNow,
      trialDays: TRIAL_PERIOD_DAYS,
    });
  } catch (checkoutErr: any) {
    console.warn('[REGISTRATION_CHECKOUT_INIT_WARNING]', checkoutErr?.message);
  }

  return {
    ...provisioned,
    checkout,
  };
}
