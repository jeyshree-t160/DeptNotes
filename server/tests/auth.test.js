const bcrypt = require('bcrypt');
const request = require('supertest');
const app = require('../src/app');
const Department = require('../src/models/Department');
const User = require('../src/models/User');
const { connectTestDb, clearTestDb, closeTestDb } = require('./helpers/testDb');

const STRONG_PASS = 'Academic!2026Pass';

async function getCsrfAgent() {
  const agent = request.agent(app);
  const res = await agent.get('/api/auth/csrf-token');
  return { agent, csrfToken: res.body.csrfToken };
}

describe('Phase A: Auth, Lockout, Refresh Rotation, CSRF & RBAC', () => {
  let cseDept;
  let eceDept;
  let hodCse;
  let superAdmin;

  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    cseDept = await Department.create({ code: 'CSE', name: 'Computer Science', accentColor: '#2563EB' });
    eceDept = await Department.create({ code: 'ECE', name: 'Electronics', accentColor: '#0D9488' });

    const hash = await bcrypt.hash(STRONG_PASS, 4);
    hodCse = await User.create({
      name: 'CSE HOD',
      email: 'hod.cse@college.edu',
      passwordHash: hash,
      role: 'hod',
      department: cseDept._id,
      status: 'active',
    });

    superAdmin = await User.create({
      name: 'Super Admin',
      email: 'super@college.edu',
      passwordHash: hash,
      role: 'super_admin',
      department: cseDept._id,
      status: 'active',
    });
  });

  afterAll(async () => {
    await closeTestDb();
  });

  test('rejects mutating requests without CSRF token', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'hod.cse@college.edu', password: STRONG_PASS });
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/CSRF/i);
  });

  test('rejects self-registration as hod or super_admin and weak passwords', async () => {
    const { agent, csrfToken } = await getCsrfAgent();

    const roleRes = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrfToken)
      .send({
        name: 'Attacker',
        email: 'atk@college.edu',
        password: STRONG_PASS,
        role: 'super_admin',
        departmentId: String(cseDept._id),
      });
    expect(roleRes.status).toBe(400);

    const weakRes = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrfToken)
      .send({
        name: 'Student One',
        registerNumber: '2403123456780099',
        password: 'weak',
        role: 'student',
        departmentId: String(cseDept._id),
      });
    expect(weakRes.status).toBe(400);
  });

  test('requires admin approval before login and enforces HOD department scoping', async () => {
    const { agent: studentAgent, csrfToken: sCsrf } = await getCsrfAgent();

    const regRes = await studentAgent
      .post('/api/auth/register')
      .set('X-CSRF-Token', sCsrf)
      .send({
        name: 'Student CSE',
        registerNumber: '2403123456780001',
        password: STRONG_PASS,
        role: 'student',
        departmentId: String(cseDept._id),
      });
    expect(regRes.status).toBe(201);
    expect(regRes.body.user.status).toBe('pending');

    // Pending user cannot sign in
    const pendingLogin = await studentAgent
      .post('/api/auth/login')
      .set('X-CSRF-Token', sCsrf)
      .send({ registerNumber: '2403123456780001', password: STRONG_PASS });
    expect(pendingLogin.status).toBe(403);

    // Create an ECE pending student
    const eceHash = await bcrypt.hash(STRONG_PASS, 4);
    const eceStudent = await User.create({
      name: 'Student ECE',
      registerNumber: '2403123456780002',
      passwordHash: eceHash,
      role: 'student',
      department: eceDept._id,
      status: 'pending',
    });

    // CSE HOD logs in
    const { agent: hodAgent, csrfToken: hodCsrf } = await getCsrfAgent();
    const hodLogin = await hodAgent
      .post('/api/auth/login')
      .set('X-CSRF-Token', hodCsrf)
      .send({ email: hodCse.email, password: STRONG_PASS });
    expect(hodLogin.status).toBe(200);

    // Get updated CSRF cookie after login
    const hodCsrfAfter = (await hodAgent.get('/api/auth/csrf-token')).body.csrfToken;

    // CSE HOD cannot approve ECE student (masked as 404)
    const crossDeptRes = await hodAgent
      .patch(`/api/admin/users/${eceStudent._id}/status`)
      .set('X-CSRF-Token', hodCsrfAfter)
      .send({ status: 'active' });
    expect(crossDeptRes.status).toBe(404);

    // CSE HOD approves CSE student
    const cseUser = await User.findOne({ registerNumber: '2403123456780001' });
    const approveRes = await hodAgent
      .patch(`/api/admin/users/${cseUser._id}/status`)
      .set('X-CSRF-Token', hodCsrfAfter)
      .send({ status: 'active' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.user.status).toBe('active');

    // Approved student can now sign in and gets httpOnly cookies
    const activeLogin = await studentAgent
      .post('/api/auth/login')
      .set('X-CSRF-Token', sCsrf)
      .send({ registerNumber: '2403123456780001', password: STRONG_PASS });
    expect(activeLogin.status).toBe(200);
    expect(activeLogin.headers['set-cookie'].join(';')).toContain('HttpOnly');
  });

  test('locks account after 5 failed login attempts', async () => {
    const { agent, csrfToken } = await getCsrfAgent();

    for (let i = 0; i < 5; i += 1) {
      const res = await agent
        .post('/api/auth/login')
        .set('X-CSRF-Token', csrfToken)
        .send({ email: hodCse.email, password: 'WrongPassword!123' });
      expect(res.status).toBe(401);
    }

    // 6th attempt even with correct password is locked
    const lockedRes = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrfToken)
      .send({ email: hodCse.email, password: STRONG_PASS });
    expect(lockedRes.status).toBe(423);
  });

  test('rotates refresh tokens and revokes family on token reuse', async () => {
    const { agent, csrfToken } = await getCsrfAgent();
    const loginRes = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrfToken)
      .send({ email: superAdmin.email, password: STRONG_PASS });
    expect(loginRes.status).toBe(200);

    const oldCookies = loginRes.headers['set-cookie'];
    const oldRefreshCookie = oldCookies.find((c) => c.startsWith('refresh_token='));
    expect(oldRefreshCookie).toBeDefined();

    const csrf2 = (await agent.get('/api/auth/csrf-token')).body.csrfToken;
    const refreshRes = await agent
      .post('/api/auth/refresh')
      .set('X-CSRF-Token', csrf2);
    expect(refreshRes.status).toBe(200);

    // Attempt to reuse the old rotated refresh token
    const csrf3 = (await agent.get('/api/auth/csrf-token')).body.csrfToken;
    const reuseRes = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', [oldRefreshCookie.split(';')[0], `XSRF-TOKEN=${csrf3}`])
      .set('X-CSRF-Token', csrf3);
    expect(reuseRes.status).toBe(401);

    // Subsequent refresh on the legitimate agent must now also fail because the family was revoked
    const csrf4 = (await agent.get('/api/auth/csrf-token')).body.csrfToken;
    const afterReuse = await agent
      .post('/api/auth/refresh')
      .set('X-CSRF-Token', csrf4);
    expect(afterReuse.status).toBe(401);
  });

  test('enforces super_admin role for department creation and password change works', async () => {
    const { agent: hodAgent, csrfToken: hodCsrf } = await getCsrfAgent();
    await hodAgent
      .post('/api/auth/login')
      .set('X-CSRF-Token', hodCsrf)
      .send({ email: hodCse.email, password: STRONG_PASS });

    const hodCsrf2 = (await hodAgent.get('/api/auth/csrf-token')).body.csrfToken;
    const forbiddenDept = await hodAgent
      .post('/api/departments')
      .set('X-CSRF-Token', hodCsrf2)
      .send({ code: 'CIVIL', name: 'Civil Engineering', accentColor: '#059669' });
    expect(forbiddenDept.status).toBe(403);

    const { agent: saAgent, csrfToken: saCsrf } = await getCsrfAgent();
    await saAgent
      .post('/api/auth/login')
      .set('X-CSRF-Token', saCsrf)
      .send({ email: superAdmin.email, password: STRONG_PASS });

    const saCsrf2 = (await saAgent.get('/api/auth/csrf-token')).body.csrfToken;
    const createDept = await saAgent
      .post('/api/departments')
      .set('X-CSRF-Token', saCsrf2)
      .send({ code: 'CIVIL', name: 'Civil Engineering', accentColor: '#059669' });
    expect(createDept.status).toBe(201);
    expect(createDept.body.department.code).toBe('CIVIL');

    // Password change
    const saCsrf3 = (await saAgent.get('/api/auth/csrf-token')).body.csrfToken;
    const chgRes = await saAgent
      .post('/api/auth/change-password')
      .set('X-CSRF-Token', saCsrf3)
      .send({ currentPassword: STRONG_PASS, newPassword: 'NewStrong!2026Password' });
    expect(chgRes.status).toBe(200);
  });
});
