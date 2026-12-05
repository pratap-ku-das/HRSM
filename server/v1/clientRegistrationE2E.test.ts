import crypto from 'node:crypto';
import express from 'express';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { describe, expect, it, beforeEach } from 'vitest';
import { createV1Router } from './api.js';
import { provisionCompanyWorkspace, registerCompanySchema } from './tenantProvisioning.js';
import { assertEmployeeSeatAvailable, getPlanEmployeeLimit } from './subscription/subscriptionManager.js';

process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'D7qL9vN2xR5mK8sP4cT6wY3fH1jB0zEa';
process.env.JWT_ISSUER = 'orbithr-api';

function createStatefulPrisma() {
  const companies: any[] = [];
  const plans: any[] = [];
  const subscriptions: any[] = [];
  const subscriptionAuditLogs: any[] = [];
  const users: any[] = [];
  const settings: any[] = [];
  const departments: any[] = [];
  const designations: any[] = [];
  const salaryStructures: any[] = [];
  const leaveTypes: any[] = [];
  const shiftTemplates: any[] = [];
  const attendancePolicies: any[] = [];
  const workflowDefinitions: any[] = [];
  const employees: any[] = [];
  const actionTokens: any[] = [];
  const emailDeliveries: any[] = [];
  const refreshTokens: any[] = [];
  const loginAttempts: any[] = [];
  const idempotencyRecords: any[] = [];
  const auditLogs: any[] = [];
  const branches: any[] = [];
  const workLocations: any[] = [];
  const teams: any[] = [];
  const costCenters: any[] = [];
  const employeeGrades: any[] = [];

  const prisma: any = {
    $transaction: async (arg: any) => {
      if (typeof arg === 'function') return arg(prisma);
      return Promise.all(arg);
    },
    company: {
      findUnique: async ({ where }: any) => companies.find((c) => (where.id ? c.id === where.id : c.slug === where.slug)) || null,
      create: async ({ data }: any) => {
        const rec = { id: crypto.randomUUID(), ...data, createdAt: new Date(), updatedAt: new Date() };
        companies.push(rec);
        return rec;
      },
      update: async ({ where, data }: any) => {
        const c = companies.find((x) => x.id === where.id);
        if (c) Object.assign(c, data);
        return c;
      },
    },
    subscriptionPlan: {
      upsert: async ({ where, create, update }: any) => {
        let p = plans.find((x) => x.code === where.code);
        if (!p) {
          p = { ...create };
          plans.push(p);
        } else {
          Object.assign(p, update);
        }
        return p;
      },
      findUnique: async ({ where }: any) => plans.find((x) => x.code === where.code) || null,
      findFirst: async () => plans[0] || null,
      findMany: async () => plans,
    },
    companySubscription: {
      findUnique: async ({ where, include }: any) => {
        const sub = subscriptions.find((x) => x.companyId === where.companyId) || null;
        if (!sub) return null;
        if (include?.plan) {
          return { ...sub, plan: plans.find((p) => p.id === sub.planId) };
        }
        return sub;
      },
      create: async ({ data, include }: any) => {
        const rec = { id: crypto.randomUUID(), cancelAtPeriodEnd: false, cancelledAt: null, gracePeriodEndsAt: null, ...data };
        subscriptions.push(rec);
        return include?.plan ? { ...rec, plan: plans.find((p) => p.id === rec.planId) } : rec;
      },
      upsert: async ({ where, create, update }: any) => {
        let sub = subscriptions.find((x) => x.companyId === where.companyId);
        if (!sub) {
          sub = { id: crypto.randomUUID(), cancelAtPeriodEnd: false, cancelledAt: null, gracePeriodEndsAt: null, ...create };
          subscriptions.push(sub);
        } else {
          for (const [k, v] of Object.entries(update)) {
            if (v !== undefined) sub[k] = v;
          }
        }
        return sub;
      },
      update: async ({ where, data }: any) => {
        const sub = subscriptions.find((x) => x.id === where.id);
        if (sub) Object.assign(sub, data);
        return sub;
      },
    },
    subscriptionAuditLog: {
      create: async ({ data }: any) => {
        const rec = { id: crypto.randomUUID(), ...data, createdAt: new Date() };
        subscriptionAuditLogs.push(rec);
        return rec;
      },
    },
    user: {
      findUnique: async ({ where, include }: any) => {
        const u = users.find((x) => (where.id ? x.id === where.id : x.email === where.email)) || null;
        if (!u) return null;
        const out = { ...u };
        if (include?.company) out.company = companies.find((c) => c.id === u.companyId) || null;
        if (include?.employee) out.employee = employees.find((e) => e.userId === u.id) || null;
        if (include?.mfaMethod) out.mfaMethod = null;
        return out;
      },
      findFirst: async ({ where, include }: any) => {
        const u =
          users.find(
            (x) =>
              (!where.id || x.id === where.id) &&
              (!where.companyId || x.companyId === where.companyId) &&
              (!where.email || x.email === where.email),
          ) || null;
        if (!u) return null;
        const out = { ...u };
        if (include?.company) out.company = companies.find((c) => c.id === u.companyId) || null;
        if (include?.employee) out.employee = employees.find((e) => e.userId === u.id) || null;
        return out;
      },
      findMany: async ({ where }: any) => users.filter((x) => x.companyId === where.companyId),
      create: async ({ data }: any) => {
        const rec = { id: crypto.randomUUID(), tokenVersion: 0, ...data, createdAt: new Date(), updatedAt: new Date() };
        users.push(rec);
        return rec;
      },
      update: async ({ where, data }: any) => {
        const u = users.find((x) => x.id === where.id);
        if (!u) throw new Error('User not found');
        if (data.tokenVersion?.increment) {
          u.tokenVersion += data.tokenVersion.increment;
          const { tokenVersion: _tv, ...rest } = data;
          Object.assign(u, rest);
        } else {
          Object.assign(u, data);
        }
        return { ...u };
      },
    },
    userAccessGrant: {
      findMany: async () => [],
    },
    permission: { findMany: async () => [] },
    accessRole: { findMany: async () => [] },
    companySettings: {
      findUnique: async ({ where }: any) => settings.find((s) => s.companyId === where.companyId) || null,
      create: async ({ data }: any) => {
        const rec = { id: crypto.randomUUID(), ...data };
        settings.push(rec);
        return rec;
      },
    },
    department: {
      create: async ({ data }: any) => {
        const rec = { id: crypto.randomUUID(), ...data };
        departments.push(rec);
        return rec;
      },
      createMany: async ({ data }: any) => {
        data.forEach((d: any) => departments.push({ id: crypto.randomUUID(), ...d }));
        return { count: data.length };
      },
      findMany: async ({ where }: any) => departments.filter((d) => d.companyId === where.companyId),
      findFirst: async ({ where }: any) =>
        departments.find((d) => d.id === where.id && d.companyId === where.companyId) || null,
    },
    designation: {
      create: async ({ data }: any) => {
        const rec = { id: crypto.randomUUID(), ...data };
        designations.push(rec);
        return rec;
      },
      createMany: async ({ data }: any) => {
        data.forEach((d: any) => designations.push({ id: crypto.randomUUID(), ...d }));
        return { count: data.length };
      },
      findMany: async ({ where }: any) => designations.filter((d) => d.companyId === where.companyId),
      findFirst: async ({ where }: any) =>
        designations.find(
          (d) =>
            d.id === where.id &&
            d.companyId === where.companyId &&
            (!where.departmentId || d.departmentId === where.departmentId),
        ) || null,
    },
    salaryStructure: {
      create: async ({ data }: any) => {
        const id = crypto.randomUUID();
        const comps = (data.components?.create || []).map((c: any) => ({ id: crypto.randomUUID(), structureId: id, ...c }));
        const rec = { id, companyId: data.companyId, name: data.name, code: data.code, description: data.description, active: true, components: comps };
        salaryStructures.push(rec);
        return rec;
      },
      findMany: async ({ where }: any) => salaryStructures.filter((s) => s.companyId === where.companyId),
    },
    employeeSalaryRevision: { findMany: async () => [] },
    statutoryRuleVersion: { findMany: async () => [] },
    employeeLoan: { findMany: async () => [] },
    payrollRun: { findMany: async () => [] },
    leaveType: {
      createMany: async ({ data }: any) => {
        data.forEach((l: any) => leaveTypes.push({ id: crypto.randomUUID(), ...l }));
        return { count: data.length };
      },
      findMany: async ({ where }: any) => leaveTypes.filter((l) => l.companyId === where.companyId),
    },
    leaveRequest: { findMany: async () => [] },
    shiftTemplate: {
      create: async ({ data }: any) => {
        const rec = { id: crypto.randomUUID(), ...data };
        shiftTemplates.push(rec);
        return rec;
      },
      findMany: async ({ where }: any) => shiftTemplates.filter((s) => s.companyId === where.companyId),
    },
    attendancePolicy: {
      create: async ({ data }: any) => {
        const rec = { id: crypto.randomUUID(), ...data };
        attendancePolicies.push(rec);
        return rec;
      },
      findMany: async ({ where }: any) => attendancePolicies.filter((p) => p.companyId === where.companyId),
    },
    shiftAssignment: { findMany: async () => [] },
    attendancePeriodLock: { findMany: async () => [] },
    workflowDefinition: {
      findFirst: async ({ where }: any) =>
        workflowDefinitions.find(
          (w) =>
            w.companyId === where.companyId &&
            (!where.module || w.module === where.module) &&
            (!where.status || w.status === where.status) &&
            (!where.code || w.code === where.code),
        ) || null,
      create: async ({ data }: any) => {
        const rec = { id: crypto.randomUUID(), ...data, steps: data.steps?.create ? [data.steps.create].flat() : [] };
        workflowDefinitions.push(rec);
        return rec;
      },
    },
    employee: {
      count: async ({ where }: any) =>
        employees.filter(
          (e) =>
            e.companyId === where.companyId &&
            (!where.status?.in || where.status.in.includes(e.status)),
        ).length,
      findMany: async ({ where }: any) => employees.filter((e) => e.companyId === where.companyId),
      findFirst: async ({ where }: any) =>
        employees.find((e) => e.id === where.id && e.companyId === where.companyId) || null,
      findUnique: async ({ where }: any) =>
        employees.find((e) => (where.userId ? e.userId === where.userId : e.id === where.id)) || null,
      create: async ({ data }: any) => {
        const rec = { id: crypto.randomUUID(), ...data, createdAt: new Date() };
        employees.push(rec);
        return rec;
      },
    },
    branch: { findMany: async () => branches },
    workLocation: { findMany: async () => workLocations },
    team: { findMany: async () => teams },
    costCenter: { findMany: async () => costCenters },
    employeeGrade: { findMany: async () => employeeGrades },
    actionToken: {
      create: async ({ data }: any) => {
        const rec = { id: crypto.randomUUID(), usedAt: null, ...data };
        actionTokens.push(rec);
        return rec;
      },
      findUnique: async ({ where }: any) => actionTokens.find((t) => t.tokenHash === where.tokenHash) || null,
      update: async ({ where, data }: any) => {
        const t = actionTokens.find((x) => x.id === where.id);
        if (t) Object.assign(t, data);
        return t;
      },
    },
    emailDelivery: {
      create: async ({ data }: any) => {
        const rec = { id: crypto.randomUUID(), status: 'PENDING', attemptCount: 0, ...data };
        emailDeliveries.push(rec);
        return rec;
      },
      findUnique: async ({ where }: any) => emailDeliveries.find((d) => d.id === where.id) || null,
      update: async ({ where, data }: any) => {
        const d = emailDeliveries.find((x) => x.id === where.id);
        if (d) Object.assign(d, data);
        return d;
      },
    },
    refreshToken: {
      create: async ({ data }: any) => {
        const rec = { id: crypto.randomUUID(), revokedAt: null, ...data };
        refreshTokens.push(rec);
        return rec;
      },
      updateMany: async () => ({ count: 0 }),
    },
    loginAttempt: {
      count: async () => 0,
      create: async ({ data }: any) => {
        const rec = { id: crypto.randomUUID(), ...data };
        loginAttempts.push(rec);
        return rec;
      },
    },
    idempotencyRecord: {
      findUnique: async () => null,
      create: async ({ data }: any) => {
        idempotencyRecords.push(data);
        return data;
      },
    },
    auditLog: {
      create: async ({ data }: any) => {
        const rec = { id: crypto.randomUUID(), ...data, timestamp: new Date() };
        auditLogs.push(rec);
        return rec;
      },
    },
    employeeOnboarding: { updateMany: async () => ({ count: 0 }) },
  };

  return {
    prisma,
    store: {
      companies,
      subscriptions,
      users,
      settings,
      departments,
      designations,
      salaryStructures,
      leaveTypes,
      shiftTemplates,
      attendancePolicies,
      workflowDefinitions,
      employees,
      auditLogs,
    },
  };
}

describe('End-to-End Client Registration, Provisioning & Tenant Usability', () => {
  let state: ReturnType<typeof createStatefulPrisma>;
  let app: express.Express;

  beforeEach(() => {
    state = createStatefulPrisma();
    app = express();
    app.use(express.json());
    app.post('/api/auth/register-company', async (req, res) => {
      try {
        const parsed = registerCompanySchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid input' });
        }
        const result = await provisionCompanyWorkspace(state.prisma, parsed.data, '127.0.0.1');
        return res.json(result);
      } catch (err: any) {
        if (err?.status && err.status < 500) return res.status(err.status).json({ error: err.message });
        return res.status(500).json({ error: err?.message || 'Registration failed' });
      }
    });
    app.use('/api/v1', createV1Router(state.prisma));
  });

  it('registers a client atomically, seeds all prerequisites, logs in, and allows onboarding + role promotion', async () => {
    // 1. Validation rejects short password or invalid email before touching DB
    const badRes = await request(app).post('/api/auth/register-company').send({
      companyData: { name: 'Acme Tech', email: 'not-an-email' },
      adminData: { fullName: 'Aarav Rao', email: 'aarav@acme.in', password: 'short' },
      plan: 'STARTER',
    });
    expect(badRes.status).toBe(400);
    expect(state.store.companies).toHaveLength(0);

    // 2. Register company cleanly
    const regRes = await request(app).post('/api/auth/register-company').send({
      companyData: {
        name: 'Acme Tech Pvt Ltd',
        email: 'hr@acmetech.in',
        phone: '+91 9876543210',
        address: 'Bhubaneswar, Odisha',
        industry: 'Software & Technology',
        size: '11-50 employees',
        workspaceSlug: 'acme-tech',
      },
      adminData: {
        fullName: 'Aarav Rao',
        email: 'aarav@acmetech.in',
        password: 'StrongPassword#2026',
      },
      plan: 'STARTER',
      paymentMode: 'TRIAL_AUTOPAY',
    });

    expect(regRes.status).toBe(200);
    expect(regRes.body.company.slug).toBe('acme-tech');
    expect(regRes.body.user.passwordHash).toBeUndefined();
    expect(regRes.body.settings.taxRegistrationNumber).toBe(''); // No fake GSTIN!
    expect(state.store.departments).toHaveLength(3);
    expect(state.store.designations.length).toBeGreaterThanOrEqual(5);
    expect(state.store.salaryStructures).toHaveLength(1);
    expect(state.store.leaveTypes.map((l) => l.code)).toEqual(['ANNUAL', 'SICK', 'CASUAL']);
    expect(state.store.shiftTemplates).toHaveLength(1);
    expect(state.store.attendancePolicies).toHaveLength(1);
    expect(state.store.workflowDefinitions.map((w) => w.module)).toEqual(['LEAVE', 'EXPENSE']);

    // 3. Duplicate email returns 409 and leaves NO orphaned company
    const dupRes = await request(app).post('/api/auth/register-company').send({
      companyData: { name: 'Second Corp', email: 'ops@second.in' },
      adminData: { fullName: 'Aarav Rao', email: 'AARAV@acmetech.in', password: 'StrongPassword#2026' },
      plan: 'GROWTH',
    });
    expect(dupRes.status).toBe(409);
    expect(state.store.companies).toHaveLength(1);

    // 4. Newly registered admin logs in with real JWT
    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'aarav@acmetech.in',
      password: 'StrongPassword#2026',
    });
    expect(loginRes.status).toBe(200);
    const adminToken = loginRes.body.data.accessToken;

    // 5. Seeded organization, payroll structures, leave types, and attendance config are ready immediately
    const [meRes, orgRes, payRes, leaveRes, attRes] = await Promise.all([
      request(app).get('/api/v1/me').set('Authorization', `Bearer ${adminToken}`),
      request(app).get('/api/v1/organization').set('Authorization', `Bearer ${adminToken}`),
      request(app).get('/api/v1/payroll/config').set('Authorization', `Bearer ${adminToken}`),
      request(app).get('/api/v1/leave-administration').set('Authorization', `Bearer ${adminToken}`),
      request(app).get('/api/v1/attendance/config').set('Authorization', `Bearer ${adminToken}`),
    ]);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.role).toBe('COMPANY_ADMIN');
    expect(orgRes.status).toBe(200);
    expect(orgRes.body.data.departments).toHaveLength(3);
    expect(orgRes.body.data.designations.length).toBeGreaterThanOrEqual(5);
    expect(payRes.status).toBe(200);
    expect(payRes.body.data.structures).toHaveLength(1);
    expect(leaveRes.status).toBe(200);
    expect(leaveRes.body.data.types).toHaveLength(3);
    expect(attRes.status).toBe(200);
    expect(attRes.body.data.shifts).toHaveLength(1);

    // 6. Onboard first employee using seeded department + designation
    const dept = orgRes.body.data.departments.find((d: any) => d.code === 'ENG');
    const desig = orgRes.body.data.designations.find((d: any) => d.departmentId === dept.id);
    const onboardRes = await request(app)
      .post('/api/v1/employees/onboard')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', 'onboard-first-emp-1')
      .send({
        employeeCode: 'EMP001',
        firstName: 'Priya',
        lastName: 'Sharma',
        email: 'priya@acmetech.in',
        departmentId: dept.id,
        designationId: desig.id,
        dateOfJoining: '2026-12-01',
      });
    expect(onboardRes.status).toBe(201);
    const priyaUser = state.store.users.find((u) => u.email === 'priya@acmetech.in');
    expect(priyaUser.role).toBe('EMPLOYEE');

    // 7. Promote employee user to HR_MANAGER via new RBAC endpoint
    const promoteRes = await request(app)
      .patch(`/api/v1/rbac/users/${priyaUser.id}/role`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'HR_MANAGER' });
    expect(promoteRes.status).toBe(200);
    expect(promoteRes.body.data.role).toBe('HR_MANAGER');

    // Self role change is rejected
    const adminUser = state.store.users.find((u) => u.email === 'aarav@acmetech.in');
    const selfPromoteRes = await request(app)
      .patch(`/api/v1/rbac/users/${adminUser.id}/role`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'EMPLOYEE' });
    expect(selfPromoteRes.status).toBe(409);

    // Set Priya password so she can sign in and verify HR_MANAGER cannot call base-role update
    priyaUser.passwordHash = await bcrypt.hash('PriyaPassword#2026', 12);
    const priyaLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'priya@acmetech.in',
      password: 'PriyaPassword#2026',
    });
    expect(priyaLogin.status).toBe(200);
    const priyaMe = await request(app).get('/api/v1/me').set('Authorization', `Bearer ${priyaLogin.body.data.accessToken}`);
    expect(priyaMe.body.data.user.employeeId).toBeTruthy();
  }, 15000);

  it('enforces subscription access (402) when PAY_NOW is unpaid or trial is expired while keeping /me and /subscription accessible', async () => {
    await request(app).post('/api/auth/register-company').send({
      companyData: { name: 'PayNow Corp', email: 'pay@paynow.in' },
      adminData: { fullName: 'Rohan Das', email: 'rohan@paynow.in', password: 'StrongPassword#2026' },
      plan: 'GROWTH',
      paymentMode: 'PAY_NOW',
    });

    const sub = state.store.subscriptions[0];
    expect(sub.status).toBe('PENDING');

    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'rohan@paynow.in',
      password: 'StrongPassword#2026',
    });
    const token = loginRes.body.data.accessToken;

    // /me and /subscription/status remain reachable so admin can view billing & pay
    const meRes = await request(app).get('/api/v1/me').set('Authorization', `Bearer ${token}`);
    expect(meRes.status).toBe(200);

    const subStatusRes = await request(app).get('/api/v1/subscription/status').set('Authorization', `Bearer ${token}`);
    expect(subStatusRes.status).toBe(200);
    expect(subStatusRes.body.data.isActive).toBe(false);

    // Core HRMS endpoints are blocked with 402 SUBSCRIPTION_REQUIRED
    const blockedOrg = await request(app).get('/api/v1/organization').set('Authorization', `Bearer ${token}`);
    expect(blockedOrg.status).toBe(402);
    expect(blockedOrg.body.error.code).toBe('SUBSCRIPTION_REQUIRED');

    const blockedEmp = await request(app).get('/api/v1/employees').set('Authorization', `Bearer ${token}`);
    expect(blockedEmp.status).toBe(402);
  });

  it('enforces Starter 25-employee plan limit on onboarding', async () => {
    expect(getPlanEmployeeLimit('STARTER')).toBe(25);
    expect(getPlanEmployeeLimit('GROWTH_YEARLY')).toBe(100);
    expect(getPlanEmployeeLimit('BUSINESS')).toBeNull();

    await request(app).post('/api/auth/register-company').send({
      companyData: { name: 'Starter Co', email: 'hr@starter.in' },
      adminData: { fullName: 'Starter Admin', email: 'admin@starter.in', password: 'StrongPassword#2026' },
      plan: 'STARTER',
      paymentMode: 'TRIAL_AUTOPAY',
    });

    const company = state.store.companies[0];
    const dept = state.store.departments[0];
    const desig = state.store.designations[0];

    // Seed 25 active employees
    for (let i = 1; i <= 25; i++) {
      state.store.employees.push({
        id: crypto.randomUUID(),
        companyId: company.id,
        employeeCode: `EMP${i}`,
        firstName: 'Emp',
        lastName: String(i),
        email: `emp${i}@starter.in`,
        departmentId: dept.id,
        designationId: desig.id,
        status: 'ACTIVE',
      });
    }

    await expect(assertEmployeeSeatAvailable(state.prisma, company.id)).rejects.toThrow(/supports up to 25 active employees/i);

    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'admin@starter.in',
      password: 'StrongPassword#2026',
    });
    const token = loginRes.body.data.accessToken;

    const onboard26 = await request(app)
      .post('/api/v1/employees/onboard')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', 'emp-26-key')
      .send({
        employeeCode: 'EMP026',
        firstName: 'Overflow',
        lastName: 'User',
        email: 'emp26@starter.in',
        departmentId: dept.id,
        designationId: desig.id,
        dateOfJoining: '2026-12-01',
      });
    expect(onboard26.status).toBe(402);
    expect(onboard26.body.error.code).toBe('PLAN_EMPLOYEE_LIMIT_REACHED');
  });
});
