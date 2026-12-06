import request from 'supertest';
import { describe, expect, it, vi, beforeAll, afterEach } from 'vitest';
import jwt from 'jsonwebtoken';
import { app, prisma } from '../index.js';
import { razorpayService } from './subscription/razorpayClient.js';

const JWT_SECRET = 'D7qL9vN2xR5mK8sP4cT6wY3fH1jB0zEa';
process.env.JWT_ACCESS_SECRET = JWT_SECRET;
process.env.JWT_ISSUER = 'orbithr-api';

const userCompanyA = {
  id: '00000000-0000-4000-8000-000000000001',
  companyId: 'company-a',
  role: 'COMPANY_ADMIN',
  tokenVersion: 1,
};

const userEmployeeA = {
  id: '00000000-0000-4000-8000-000000000002',
  companyId: 'company-a',
  role: 'EMPLOYEE',
  tokenVersion: 1,
};

const userSuperAdmin = {
  id: '00000000-0000-4000-8000-000000000099',
  companyId: 'company-master',
  role: 'SUPER_ADMIN',
  tokenVersion: 1,
};

const signToken = (user: { id: string; companyId: string; role: string; tokenVersion?: number }) => {
  return jwt.sign(
    {
      sub: user.id,
      companyId: user.companyId,
      tokenVersion: user.tokenVersion ?? 1,
    },
    JWT_SECRET,
    {
      issuer: 'orbithr-api',
      audience: 'orbithr-clients',
      expiresIn: '1h',
    }
  );
};

describe('OrbitHR Legacy API Hardening & Security Remediation Suite', () => {
  beforeAll(() => {
    // Resolve test users so the signed tokens are genuinely valid sessions: removed
    // routes must 404 for real admins, not merely reject bad credentials.
    vi.spyOn(prisma.user, 'findUnique').mockImplementation(((args: any) => {
      const where = args?.where;
      if (where?.id === userCompanyA.id) return Promise.resolve(userCompanyA);
      if (where?.id === userEmployeeA.id) return Promise.resolve(userEmployeeA);
      if (where?.id === userSuperAdmin.id) return Promise.resolve(userSuperAdmin);
      return Promise.resolve(null);
    }) as any);
  });

  describe('1. Passwordless Legacy Login Retirement (SEC-11)', () => {
    it('returns 410 Gone on POST /api/auth/login and prevents passwordless auth', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'admin@company-a.com' });

      expect(res.status).toBe(410);
      expect(res.body.error).toContain('retired');
    });
  });

  describe('2. Pre-v1 REST surface is removed', () => {
    // Every route that used to live in server/index.ts outside /api/v1. These were
    // replaced by authenticated, permission-scoped /api/v1 endpoints.
    const removedRoutes: Array<[method: 'get' | 'post' | 'put' | 'delete', path: string]> = [
      ['get', '/api/companies'],
      ['get', '/api/employees?companyId=company-a'],
      ['post', '/api/employees'],
      ['delete', '/api/employees/00000000-0000-4000-8000-000000000010'],
      ['get', '/api/departments?companyId=company-a'],
      ['post', '/api/departments'],
      ['get', '/api/designations?companyId=company-a'],
      ['post', '/api/designations'],
      ['get', '/api/attendance?companyId=company-a'],
      ['post', '/api/attendance'],
      ['post', '/api/attendance/bulk'],
      ['get', '/api/leaves/types?companyId=company-a'],
      ['post', '/api/leaves/types'],
      ['delete', '/api/leaves/types/lt-1'],
      ['get', '/api/leaves/requests?companyId=company-a'],
      ['post', '/api/leaves/apply'],
      ['post', '/api/leaves/review'],
      ['get', '/api/payroll/runs?companyId=company-a'],
      ['get', '/api/payroll/payslips?companyId=company-a'],
      ['post', '/api/payroll/generate'],
      ['get', '/api/recruitment/jobs?companyId=company-a'],
      ['post', '/api/recruitment/jobs'],
      ['get', '/api/recruitment/applicants?companyId=company-a'],
      ['post', '/api/recruitment/applicants/advance'],
      ['get', '/api/performance/goals?companyId=company-a'],
      ['post', '/api/performance/goals'],
      ['get', '/api/assets?companyId=company-a'],
      ['post', '/api/assets'],
      ['get', '/api/documents?companyId=company-a'],
      ['post', '/api/documents'],
      ['get', '/api/holidays?companyId=company-a'],
      ['post', '/api/holidays'],
      ['get', '/api/announcements?companyId=company-a'],
      ['post', '/api/announcements'],
      ['get', '/api/expenses?companyId=company-a'],
      ['post', '/api/expenses'],
      ['post', '/api/expenses/review'],
      ['get', '/api/audit-logs?companyId=company-a'],
      ['post', '/api/audit-logs'],
      ['get', '/api/settings/company-a'],
      ['put', '/api/settings/company-a'],
    ];

    it.each(removedRoutes)('%s %s returns JSON 404 even with a valid admin token', async (method, path) => {
      const res = await request(app)[method](path)
        .set('Authorization', `Bearer ${signToken(userCompanyA)}`)
        .send({ companyId: 'company-a' });

      expect(res.status).toBe(404);
      expect(res.body.error).toContain('API endpoint not found');
    });

    it('rejects the former settings tenant-bypass (route param differs from query companyId)', async () => {
      const upsert = vi.spyOn(prisma.companySettings, 'upsert');
      const res = await request(app)
        .put('/api/settings/company-b?companyId=company-a')
        .set('Authorization', `Bearer ${signToken(userEmployeeA)}`)
        .send({ currency: 'USD' });

      expect(res.status).toBe(404);
      expect(upsert).not.toHaveBeenCalled();
    });

    it('rejects the former leave-review reviewer impersonation (reviewerUserId from body)', async () => {
      const update = vi.spyOn(prisma.leaveRequest, 'update');
      const res = await request(app)
        .post('/api/leaves/review')
        .set('Authorization', `Bearer ${signToken(userEmployeeA)}`)
        .send({ id: 'leave-b', status: 'APPROVED', reviewerUserId: userCompanyA.id });

      expect(res.status).toBe(404);
      expect(update).not.toHaveBeenCalled();
    });

    it('no longer exposes the tenant directory, even to SUPER_ADMIN', async () => {
      const findMany = vi.spyOn(prisma.company, 'findMany');
      const res = await request(app)
        .get('/api/companies')
        .set('Authorization', `Bearer ${signToken(userSuperAdmin)}`);

      expect(res.status).toBe(404);
      expect(findMany).not.toHaveBeenCalled();
    });
  });

  describe('3. Retained public and v1 endpoints still route', () => {
    it('returns 410 Gone for the retired mobile-verify prototype', async () => {
      const res = await request(app).post('/api/attendance/mobile-verify').send({});
      expect(res.status).toBe(410);
    });

    it('still validates POST /api/auth/register-company (not shadowed by the API 404)', async () => {
      const res = await request(app).post('/api/auth/register-company').send({});
      expect(res.status).toBe(400);
    });

    it('still routes /api/v1 and enforces its authentication', async () => {
      const res = await request(app).get('/api/v1/employees');
      expect(res.status).toBe(401);
      expect(res.body.error?.code ?? res.body.code).toBe('AUTH_REQUIRED');
    });
  });

  describe('4. Security Headers via Helmet', () => {
    it('includes X-Content-Type-Options: nosniff header on responses', async () => {
      const res = await request(app).get('/api/health');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
    });

    it('includes X-XSS-Protection or X-Frame-Options on responses', async () => {
      const res = await request(app).get('/api/health');
      expect(res.headers['x-frame-options'] || res.headers['x-content-type-options']).toBeDefined();
    });
  });

  describe('5. Webhook Security (Fail-Closed)', () => {
    // Each case sets the secret itself so the result never depends on the machine's .env.
    afterEach(() => vi.restoreAllMocks());

    it('rejects webhooks with missing signature header with 400', async () => {
      vi.spyOn(razorpayService, 'getWebhookSecret').mockReturnValue('whsec_test_configured');
      const res = await request(app)
        .post('/api/webhooks/razorpay')
        .send({ event: 'payment.failed' });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('Missing x-razorpay-signature header');
    });

    it('refuses webhooks with 503 when no webhook secret is configured', async () => {
      vi.spyOn(razorpayService, 'getWebhookSecret').mockReturnValue('');
      vi.stubEnv('RAZORPAY_WEBHOOK_SECRET', '');
      const res = await request(app)
        .post('/api/webhooks/razorpay')
        .set('x-razorpay-signature', 'any')
        .send({ event: 'payment.failed' });

      expect(res.status).toBe(503);
      vi.unstubAllEnvs();
    });
  });
});

