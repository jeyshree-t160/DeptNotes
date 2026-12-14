const fs = require('fs');
const os = require('os');
const path = require('path');

const TEST_UPLOAD_DIR = path.join(os.tmpdir(), `deptnotes-perm-uploads-${process.pid}`);
process.env.UPLOAD_DIR = TEST_UPLOAD_DIR;

const bcrypt = require('bcrypt');
const request = require('supertest');
const { PDFDocument } = require('pdf-lib');
const app = require('../src/app');
const Department = require('../src/models/Department');
const User = require('../src/models/User');
const SystemSetting = require('../src/models/SystemSetting');
const { connectTestDb, clearTestDb, closeTestDb } = require('./helpers/testDb');
const { createValidTextPdfBuffer } = require('./helpers/fixtures');

const PASS = 'Academic!2026Pass';

async function loginAs(email) {
  const agent = request.agent(app);
  const csrf1 = (await agent.get('/api/auth/csrf-token')).body.csrfToken;
  const loginRes = await agent
    .post('/api/auth/login')
    .set('X-CSRF-Token', csrf1)
    .send({ email, password: PASS });
  expect(loginRes.status).toBe(200);
  const csrf2 = (await agent.get('/api/auth/csrf-token')).body.csrfToken;
  return { agent, csrfToken: csrf2 };
}

async function uploadPdfNote(agent, csrfToken, { title, visibility, allowedDepartments = [] }) {
  const pdfBuf = await createValidTextPdfBuffer(`${title} study material`);
  const req = agent
    .post('/api/notes')
    .set('X-CSRF-Token', csrfToken)
    .field('title', title)
    .field('subject', 'Distributed Systems')
    .field('semester', '6')
    .field('tags', 'security,visibility')
    .field('visibility', visibility);

  if (visibility === 'selected_departments') {
    req.field('allowedDepartments', JSON.stringify(allowedDepartments));
  }

  req.attach('file', pdfBuf, {
    filename: `${title.toLowerCase().replace(/\s+/g, '-')}.pdf`,
    contentType: 'application/pdf',
  });

  const res = await req;
  expect(res.status).toBe(201);
  return res.body.note.id;
}

describe('Stage 1: Visibility Matrix, Central 404 Masking, Comments & PDF Watermarking', () => {
  let cseDept;
  let eceDept;
  let mechDept;

  let cseStudent;
  let csePeerStudent;
  let cseFaculty;
  let eceHod;
  let mechStudent;
  let superAdmin;

  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    fs.rmSync(TEST_UPLOAD_DIR, { recursive: true, force: true });

    cseDept = await Department.create({ code: 'CSE', name: 'Computer Science', accentColor: '#2563EB' });
    eceDept = await Department.create({ code: 'ECE', name: 'Electronics', accentColor: '#0D9488' });
    mechDept = await Department.create({ code: 'MECH', name: 'Mechanical', accentColor: '#EA580C' });

    const hash = await bcrypt.hash(PASS, 4);

    cseStudent = await User.create({
      name: 'CSE Owner',
      email: 'owner.cse@college.edu',
      passwordHash: hash,
      role: 'student',
      department: cseDept._id,
      status: 'active',
    });

    csePeerStudent = await User.create({
      name: 'CSE Peer',
      email: 'peer.cse@college.edu',
      passwordHash: hash,
      role: 'student',
      department: cseDept._id,
      status: 'active',
    });

    cseFaculty = await User.create({
      name: 'CSE Faculty',
      email: 'faculty.cse@college.edu',
      passwordHash: hash,
      role: 'faculty',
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

    mechStudent = await User.create({
      name: 'MECH Student',
      email: 'stu.mech@college.edu',
      passwordHash: hash,
      role: 'student',
      department: mechDept._id,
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
    fs.rmSync(TEST_UPLOAD_DIR, { recursive: true, force: true });
    await closeTestDb();
  });

  test('enforces private, department, selected_departments, and all_departments across list, search, view, preview, download, and comment with 404 masking', async () => {
    const ownerSession = await loginAs(cseStudent.email);
    const peerSession = await loginAs(csePeerStudent.email);
    const facultySession = await loginAs(cseFaculty.email);
    const eceHodSession = await loginAs(eceHod.email);
    const mechSession = await loginAs(mechStudent.email);
    const superSession = await loginAs(superAdmin.email);

    const privateId = await uploadPdfNote(ownerSession.agent, ownerSession.csrfToken, {
      title: 'Secret Private Draft',
      visibility: 'private',
    });
    const deptId = await uploadPdfNote(ownerSession.agent, ownerSession.csrfToken, {
      title: 'CSE Department Guide',
      visibility: 'department',
    });
    const selectedId = await uploadPdfNote(ownerSession.agent, ownerSession.csrfToken, {
      title: 'CSE and ECE Shared Notes',
      visibility: 'selected_departments',
      allowedDepartments: [eceDept._id],
    });
    const allId = await uploadPdfNote(ownerSession.agent, ownerSession.csrfToken, {
      title: 'Campus Wide Handbook',
      visibility: 'all_departments',
    });

    async function assertAllowed(session, noteId) {
      expect((await session.agent.get(`/api/notes/${noteId}`)).status).toBe(200);
      expect((await session.agent.get(`/api/notes/${noteId}/preview`)).status).toBe(200);
      expect((await session.agent.get(`/api/notes/${noteId}/download`)).status).toBe(200);
      expect((await session.agent.get(`/api/notes/${noteId}/comments`)).status).toBe(200);
      const cRes = await session.agent
        .post(`/api/notes/${noteId}/comments`)
        .set('X-CSRF-Token', session.csrfToken)
        .send({ content: 'Helpful study guide!' });
      expect(cRes.status).toBe(201);
    }

    async function assertMasked404(session, noteId, searchKeyword) {
      expect((await session.agent.get(`/api/notes/${noteId}`)).status).toBe(404);
      expect((await session.agent.get(`/api/notes/${noteId}/preview`)).status).toBe(404);
      expect((await session.agent.get(`/api/notes/${noteId}/download`)).status).toBe(404);
      expect((await session.agent.get(`/api/notes/${noteId}/comments`)).status).toBe(404);
      const cRes = await session.agent
        .post(`/api/notes/${noteId}/comments`)
        .set('X-CSRF-Token', session.csrfToken)
        .send({ content: 'Unauthorized probe' });
      expect(cRes.status).toBe(404);

      const listIds = (await session.agent.get('/api/notes')).body.notes.map((n) => n.id);
      expect(listIds).not.toContain(noteId);

      const searchIds = (await session.agent.get(`/api/notes/search?q=${encodeURIComponent(searchKeyword)}`)).body.notes.map((n) => n.id);
      expect(searchIds).not.toContain(noteId);
    }

    // 1. Private: owner only; everyone else (including faculty, HOD, super_admin) gets 404
    await assertAllowed(ownerSession, privateId);
    await assertMasked404(peerSession, privateId, 'Secret Private Draft');
    await assertMasked404(facultySession, privateId, 'Secret Private Draft');
    await assertMasked404(eceHodSession, privateId, 'Secret Private Draft');
    await assertMasked404(mechSession, privateId, 'Secret Private Draft');
    await assertMasked404(superSession, privateId, 'Secret Private Draft');

    // 2. Department (CSE): CSE student/peer/faculty/super_admin (in CSE) can access; ECE HOD & MECH student get 404
    await assertAllowed(peerSession, deptId);
    await assertAllowed(facultySession, deptId);
    await assertAllowed(superSession, deptId);
    await assertMasked404(eceHodSession, deptId, 'CSE Department Guide');
    await assertMasked404(mechSession, deptId, 'CSE Department Guide');

    // 3. Selected departments (owner=CSE + allowed=ECE): CSE & ECE HOD can access; MECH student gets 404
    await assertAllowed(ownerSession, selectedId);
    await assertAllowed(eceHodSession, selectedId);
    await assertMasked404(mechSession, selectedId, 'CSE and ECE Shared Notes');

    // 4. All departments: all roles and departments can access and search
    await assertAllowed(mechSession, allId);
    await assertAllowed(eceHodSession, allId);
    await assertAllowed(superSession, allId);
    const mechSearch = await mechSession.agent.get('/api/notes/search?q=Campus%20Wide');
    expect(mechSearch.status).toBe(200);
    expect(mechSearch.body.notes.map((n) => n.id)).toContain(allId);
  });

  test('supports admin PDF watermarking toggle and stamps downloaded PDFs when enabled', async () => {
    const ownerSession = await loginAs(cseStudent.email);
    const hodSession = await loginAs(eceHod.email);
    const superSession = await loginAs(superAdmin.email);

    const noteId = await uploadPdfNote(ownerSession.agent, ownerSession.csrfToken, {
      title: 'Watermarked Algorithms PDF',
      visibility: 'all_departments',
    });

    // Non-super_admin cannot toggle settings
    const hodForbidden = await hodSession.agent
      .patch('/api/admin/settings')
      .set('X-CSRF-Token', hodSession.csrfToken)
      .send({ watermarkEnabled: true });
    expect(hodForbidden.status).toBe(403);

    // Download without watermark
    const plainRes = await hodSession.agent.get(`/api/notes/${noteId}/download`);
    expect(plainRes.status).toBe(200);
    expect(plainRes.headers['x-deptnotes-watermarked']).toBeUndefined();

    // Super Admin enables watermarking
    const enableRes = await superSession.agent
      .patch('/api/admin/settings')
      .set('X-CSRF-Token', superSession.csrfToken)
      .send({ watermarkEnabled: true });
    expect(enableRes.status).toBe(200);
    expect(enableRes.body.settings.watermarkEnabled).toBe(true);

    const settingDoc = await SystemSetting.findOne({ key: 'watermarkEnabled' });
    expect(settingDoc.value).toBe(true);

    // Detail endpoint reflects watermarkEnabled=true
    const detailRes = await hodSession.agent.get(`/api/notes/${noteId}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.watermarkEnabled).toBe(true);

    // Download with watermark enabled produces valid modified PDF bytes
    const wmRes = await hodSession.agent
      .get(`/api/notes/${noteId}/download`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });

    expect(wmRes.status).toBe(200);
    expect(wmRes.headers['x-deptnotes-watermarked']).toBe('true');
    expect(wmRes.body.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(wmRes.body.length).not.toBe(plainRes.text ? plainRes.text.length : 0);

    const parsed = await PDFDocument.load(wmRes.body);
    expect(parsed.getPageCount()).toBe(1);
  });
});
