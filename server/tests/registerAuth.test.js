const bcrypt = require('bcrypt');
const request = require('supertest');
const app = require('../src/app');
const Department = require('../src/models/Department');
const User = require('../src/models/User');
const AuditLog = require('../src/models/AuditLog');
const { maskRegisterNumber } = require('../src/utils/registerNumber');
const { connectTestDb, clearTestDb, closeTestDb } = require('./helpers/testDb');

const PASS = 'Academic!2026Pass';

async function createCsrfAgent() {
  const agent = request.agent(app);
  const csrfToken = (await agent.get('/api/auth/csrf-token')).body.csrfToken;
  return { agent, csrfToken };
}

async function loginByEmail(email) {
  const { agent, csrfToken } = await createCsrfAgent();
  const res = await agent
    .post('/api/auth/login')
    .set('X-CSRF-Token', csrfToken)
    .send({ email, password: PASS });
  expect(res.status).toBe(200);
  const nextCsrf = (await agent.get('/api/auth/csrf-token')).body.csrfToken;
  return { agent, csrfToken: nextCsrf };
}

describe('Stage 2: 16-Digit Register Number Auth, Roster CSV/Manual Import & Masking', () => {
  let cseDept;
  let eceDept;
  let cseHod;
  let eceHod;
  let superAdmin;

  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    cseDept = await Department.create({ code: 'CSE', name: 'Computer Science', accentColor: '#2563EB' });
    eceDept = await Department.create({ code: 'ECE', name: 'Electronics', accentColor: '#0D9488' });

    const hash = await bcrypt.hash(PASS, 4);
    cseHod = await User.create({
      name: 'CSE HOD',
      email: 'hod.cse@college.edu',
      passwordHash: hash,
      role: 'hod',
      department: cseDept._id,
      status: 'active',
    });
    eceHod = await User.create({
      name: 'ECE HOD',
      email: 'hod.ece@college.edu',
      passwordHash: hash,
      role: 'hod',
      department: eceDept._id,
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

  test('rejects invalid 15-digit, 17-digit, and non-numeric register numbers', async () => {
    const { agent, csrfToken } = await createCsrfAgent();
    const invalidNums = ['123456789012345', '12345678901234567', '240312345678ABCD', '2403-1234-567890'];

    for (const bad of invalidNums) {
      const regRes = await agent
        .post('/api/auth/register')
        .set('X-CSRF-Token', csrfToken)
        .send({
          role: 'student',
          registerNumber: bad,
          name: 'Bad Student',
          departmentId: String(cseDept._id),
          password: PASS,
        });
      expect(regRes.status).toBe(400);

      const loginRes = await agent
        .post('/api/auth/login')
        .set('X-CSRF-Token', csrfToken)
        .send({ registerNumber: bad, password: PASS });
      expect(loginRes.status).toBe(400);
    }
  });

  test('rejects duplicate student register numbers', async () => {
    const { agent, csrfToken } = await createCsrfAgent();
    const regNumber = '2403123456782053';

    const first = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrfToken)
      .send({
        role: 'student',
        registerNumber: regNumber,
        name: 'First Student',
        departmentId: String(cseDept._id),
        password: PASS,
      });
    expect(first.status).toBe(201);

    const dup = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrfToken)
      .send({
        role: 'student',
        registerNumber: regNumber,
        name: 'Second Student',
        departmentId: String(cseDept._id),
        password: PASS,
      });
    expect(dup.status).toBe(409);
    expect(dup.body.error).not.toContain(regNumber);
  });

  test('auto-activates student matching CSV/manual roster and leaves unmatched student pending', async () => {
    const cseHodSession = await loginByEmail(cseHod.email);
    const matchedReg = '2403123456782053';
    const unmatchedReg = '2403123456789999';

    // CSE HOD cannot add ECE roster entry
    const crossDeptManual = await cseHodSession.agent
      .post('/api/admin/roster')
      .set('X-CSRF-Token', cseHodSession.csrfToken)
      .send({
        registerNumber: '2403123456781111',
        name: 'ECE Student',
        departmentId: String(eceDept._id),
        batch: 2024,
      });
    expect(crossDeptManual.status).toBe(403);

    // Import CSV containing 1 valid CSE row and 1 cross-dept ECE row (should skip/error ECE)
    const csvText = [
      'registerNumber,name,department,batch',
      `${matchedReg},Priya Nair,CSE,2024`,
      '2403123456782222,Cross Dept,ECE,2024',
    ].join('\n');

    const importRes = await cseHodSession.agent
      .post('/api/admin/roster/import')
      .set('X-CSRF-Token', cseHodSession.csrfToken)
      .send({ csvText });
    expect(importRes.status).toBe(200);
    expect(importRes.body.importedCount).toBe(1);
    expect(importRes.body.errorCount).toBe(1);

    // Matched student registers without email and even without supplying name/department
    const stuSession = await createCsrfAgent();
    const matchedRegRes = await stuSession.agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', stuSession.csrfToken)
      .send({
        role: 'student',
        registerNumber: matchedReg,
        password: PASS,
      });
    expect(matchedRegRes.status).toBe(201);
    expect(matchedRegRes.body.user.status).toBe('active');
    expect(matchedRegRes.body.user.name).toBe('Priya Nair');
    expect(matchedRegRes.body.user.registerNumberMasked).toBe(maskRegisterNumber(matchedReg));

    // Matched student can sign in immediately with 16-digit register number
    const loginRes = await stuSession.agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', stuSession.csrfToken)
      .send({ registerNumber: matchedReg, password: PASS });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.registerNumber).toBe(matchedReg);
    expect(loginRes.body.user.batch).toBe(2024);
    expect(loginRes.body.user.department.code).toBe('CSE');

    // Unmatched student stays pending and cannot log in until approved
    const unmatchedSession = await createCsrfAgent();
    const unmatchedRes = await unmatchedSession.agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', unmatchedSession.csrfToken)
      .send({
        role: 'student',
        registerNumber: unmatchedReg,
        name: 'Unmatched Student',
        departmentId: String(cseDept._id),
        password: PASS,
      });
    expect(unmatchedRes.status).toBe(201);
    expect(unmatchedRes.body.user.status).toBe('pending');

    const pendingLogin = await unmatchedSession.agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', unmatchedSession.csrfToken)
      .send({ registerNumber: unmatchedReg, password: PASS });
    expect(pendingLogin.status).toBe(403);
  });

  test('masks register numbers in audit logs and cross-dept scopes, and uses identical generic errors with lockout', async () => {
    const regNum = '2403123456782053';
    const hash = await bcrypt.hash(PASS, 4);
    await User.create({
      name: 'CSE Student',
      registerNumber: regNum,
      batch: 2024,
      passwordHash: hash,
      role: 'student',
      department: cseDept._id,
      status: 'active',
    });

    const { agent, csrfToken } = await createCsrfAgent();

    // Generic error for unknown register number vs wrong password must match
    const unknownRes = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrfToken)
      .send({ registerNumber: '2403999999999999', password: PASS });

    const wrongPassRes = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrfToken)
      .send({ registerNumber: regNum, password: 'WrongPassword!123' });

    expect(unknownRes.status).toBe(401);
    expect(wrongPassRes.status).toBe(401);
    expect(unknownRes.body.error).toBe(wrongPassRes.body.error);

    // 4 more wrong attempts lock the student account
    for (let i = 0; i < 4; i += 1) {
      await agent
        .post('/api/auth/login')
        .set('X-CSRF-Token', csrfToken)
        .send({ registerNumber: regNum, password: 'WrongPassword!123' });
    }
    const lockedRes = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrfToken)
      .send({ registerNumber: regNum, password: PASS });
    expect(lockedRes.status).toBe(423);

    // CSE HOD and Super Admin see masked AND authorized full registerNumber for CSE student
    const cseHodSession = await loginByEmail(cseHod.email);
    const cseList = await cseHodSession.agent.get('/api/admin/users');
    const foundByCseHod = cseList.body.users.find((u) => u.name === 'CSE Student');
    expect(foundByCseHod.registerNumberMasked).toBe('2403••••••••2053');
    expect(foundByCseHod.registerNumber).toBe(regNum);

    const superSession = await loginByEmail(superAdmin.email);
    const superList = await superSession.agent.get('/api/admin/users');
    const foundBySuper = superList.body.users.find((u) => u.name === 'CSE Student');
    expect(foundBySuper.registerNumberMasked).toBe('2403••••••••2053');
    expect(foundBySuper.registerNumber).toBe(regNum);

    // ECE HOD cannot view CSE student at all
    const eceHodSession = await loginByEmail(eceHod.email);
    const eceList = await eceHodSession.agent.get('/api/admin/users');
    expect(eceList.body.users.find((u) => u.name === 'CSE Student')).toBeUndefined();

    // AuditLog never stores the full 16-digit register number
    const logs = await AuditLog.find({}).lean();
    expect(JSON.stringify(logs)).not.toContain(regNum);
  });
});
