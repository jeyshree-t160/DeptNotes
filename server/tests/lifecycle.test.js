const fs = require('fs');
const os = require('os');
const path = require('path');

const TEST_UPLOAD_DIR = path.join(os.tmpdir(), `deptnotes-life-uploads-${process.pid}`);
process.env.UPLOAD_DIR = TEST_UPLOAD_DIR;

const bcrypt = require('bcrypt');
const request = require('supertest');
const app = require('../src/app');
const Department = require('../src/models/Department');
const User = require('../src/models/User');
const Note = require('../src/models/Note');
const { runStudentLifecycleCleanup } = require('../src/services/lifecycleService');
const { connectTestDb, clearTestDb, closeTestDb } = require('./helpers/testDb');
const { createValidTextPdfBuffer } = require('./helpers/fixtures');

const PASS = 'Academic!2026Pass';

async function loginAgent(credentials) {
  const agent = request.agent(app);
  const csrf1 = (await agent.get('/api/auth/csrf-token')).body.csrfToken;
  const res = await agent
    .post('/api/auth/login')
    .set('X-CSRF-Token', csrf1)
    .send({ ...credentials, password: PASS });
  expect(res.status).toBe(200);
  const csrfToken = (await agent.get('/api/auth/csrf-token')).body.csrfToken;
  return { agent, csrfToken };
}

async function uploadStudentNote(session, title, visibility = 'department') {
  const buf = await createValidTextPdfBuffer(`${title} content`);
  const res = await session.agent
    .post('/api/notes')
    .set('X-CSRF-Token', session.csrfToken)
    .field('title', title)
    .field('subject', 'Software Engineering')
    .field('semester', '5')
    .field('visibility', visibility)
    .attach('file', buf, { filename: 'notes.pdf', contentType: 'application/pdf' });
  expect(res.status).toBe(201);
  return res.body.note.id;
}

describe('Stage 4: Student Lifecycle Management, Removal Modes, Restore & Scoping', () => {
  let cseDept;
  let eceDept;
  let cseHod;
  let superAdmin;
  let cseStu1;
  let cseStu2;
  let eceStu;

  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    fs.rmSync(TEST_UPLOAD_DIR, { recursive: true, force: true });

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

    superAdmin = await User.create({
      name: 'Super Admin',
      email: 'super@college.edu',
      passwordHash: hash,
      role: 'super_admin',
      department: cseDept._id,
      status: 'active',
    });

    cseStu1 = await User.create({
      name: 'CSE Student One',
      registerNumber: '2403123456780001',
      batch: 2024,
      expectedGraduationYear: 2028,
      currentSemester: 3,
      passwordHash: hash,
      role: 'student',
      department: cseDept._id,
      status: 'active',
      lifecycleStatus: 'active',
    });

    cseStu2 = await User.create({
      name: 'CSE Student Two',
      registerNumber: '2403123456780002',
      batch: 2024,
      expectedGraduationYear: 2028,
      currentSemester: 3,
      passwordHash: hash,
      role: 'student',
      department: cseDept._id,
      status: 'active',
      lifecycleStatus: 'active',
    });

    eceStu = await User.create({
      name: 'ECE Student',
      registerNumber: '2403123456780003',
      batch: 2024,
      expectedGraduationYear: 2028,
      currentSemester: 3,
      passwordHash: hash,
      role: 'student',
      department: eceDept._id,
      status: 'active',
      lifecycleStatus: 'active',
    });
  });

  afterAll(async () => {
    fs.rmSync(TEST_UPLOAD_DIR, { recursive: true, force: true });
    await closeTestDb();
  });

  test('graduated/removed student cannot log in and existing access + refresh tokens fail immediately', async () => {
    const stuSession = await loginAgent({ registerNumber: cseStu1.registerNumber });
    const hodSession = await loginAgent({ email: cseHod.email });

    // Confirm session works before graduation
    expect((await stuSession.agent.get('/api/auth/me')).status).toBe(200);

    // Graduate with deactivate mode
    const gradRes = await hodSession.agent
      .post('/api/admin/students/bulk-action')
      .set('X-CSRF-Token', hodSession.csrfToken)
      .send({
        studentIds: [String(cseStu1._id)],
        targetLifecycle: 'graduated',
        removalMode: 'deactivate',
        confirmationText: 'CONFIRM',
      });
    expect(gradRes.status).toBe(200);
    expect(gradRes.body.affectedUsersCount).toBe(1);

    // Existing access token fails immediately
    expect((await stuSession.agent.get('/api/auth/me')).status).toBe(403);

    // Existing refresh token fails immediately
    const csrfAfter = (await stuSession.agent.get('/api/auth/csrf-token')).body.csrfToken;
    expect(
      (await stuSession.agent.post('/api/auth/refresh').set('X-CSRF-Token', csrfAfter)).status
    ).toBe(401);

    // New login is blocked
    const fresh = request.agent(app);
    const freshCsrf = (await fresh.get('/api/auth/csrf-token')).body.csrfToken;
    const loginRes = await fresh
      .post('/api/auth/login')
      .set('X-CSRF-Token', freshCsrf)
      .send({ registerNumber: cseStu1.registerNumber, password: PASS });
    expect(loginRes.status).toBe(403);
  });

  test('supports all 4 removal modes and 30-day restore / permanent purge cleanup', async () => {
    const stu1Session = await loginAgent({ registerNumber: cseStu1.registerNumber });
    const stu2Session = await loginAgent({ registerNumber: cseStu2.registerNumber });
    const hodSession = await loginAgent({ email: cseHod.email });

    const stu1NoteId = await uploadStudentNote(stu1Session, 'Stu1 Former Note', 'department');
    const stu2PrivateNoteId = await uploadStudentNote(stu2Session, 'Stu2 Private Transfer', 'private');

    // Mode 2: former_student -> note shows "Former student" with personal details hidden
    const mode2Res = await hodSession.agent
      .post('/api/admin/students/bulk-action')
      .set('X-CSRF-Token', hodSession.csrfToken)
      .send({
        studentIds: [String(cseStu1._id)],
        targetLifecycle: 'graduated',
        removalMode: 'former_student',
        confirmationText: 'CONFIRM',
      });
    expect(mode2Res.status).toBe(200);

    const viewStu1Note = await stu2Session.agent.get(`/api/notes/${stu1NoteId}`);
    expect(viewStu1Note.status).toBe(200);
    expect(viewStu1Note.body.note.owner.name).toBe('Former student');
    expect(viewStu1Note.body.note.owner.id).toBeNull();

    // Restore stu1 within 30 days -> login works again & note re-linked
    const restoreRes = await hodSession.agent
      .post(`/api/admin/students/${cseStu1._id}/restore`)
      .set('X-CSRF-Token', hodSession.csrfToken);
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.student.lifecycleStatus).toBe('active');
    const restoredLogin = await loginAgent({ registerNumber: cseStu1.registerNumber });
    expect((await restoredLogin.agent.get('/api/auth/me')).status).toBe(200);

    // Mode 3: transfer_to_department -> private note becomes department-accessible under CSE Department
    const mode3Res = await hodSession.agent
      .post('/api/admin/students/bulk-action')
      .set('X-CSRF-Token', hodSession.csrfToken)
      .send({
        studentIds: [String(cseStu2._id)],
        targetLifecycle: 'removed',
        removalMode: 'transfer_to_department',
        confirmationText: 'CONFIRM',
      });
    expect(mode3Res.status).toBe(200);

    const transferredView = await restoredLogin.agent.get(`/api/notes/${stu2PrivateNoteId}`);
    expect(transferredView.status).toBe(200);
    expect(transferredView.body.note.owner.name).toBe('CSE Department');
    expect(transferredView.body.note.visibility).toBe('department');

    // Mode 4: permanent_delete (with notesAction: 'delete') -> soft delete first, then cleanup after 30 days
    const noteBeforeDel = await Note.findById(stu1NoteId);
    const storedFilePath = path.join(TEST_UPLOAD_DIR, 'notes', noteBeforeDel.currentFile.storedName);
    expect(fs.existsSync(storedFilePath)).toBe(true);

    const mode4Res = await hodSession.agent
      .post('/api/admin/students/bulk-action')
      .set('X-CSRF-Token', hodSession.csrfToken)
      .send({
        studentIds: [String(cseStu1._id)],
        targetLifecycle: 'removed',
        removalMode: 'permanent_delete',
        notesAction: 'delete',
        confirmationText: 'CONFIRM',
      });
    expect(mode4Res.status).toBe(200);

    // Simulate > 30 days passing
    await User.updateOne(
      { _id: cseStu1._id },
      { $set: { restoreUntil: new Date(Date.now() - 1000) } }
    );

    // Restore after 30 days must fail
    const lateRestore = await hodSession.agent
      .post(`/api/admin/students/${cseStu1._id}/restore`)
      .set('X-CSRF-Token', hodSession.csrfToken);
    expect(lateRestore.status).toBe(400);

    // Run cleanup job -> wipes user personal data and deletes note + physical file
    const cleanupSummary = await runStudentLifecycleCleanup(new Date());
    expect(cleanupSummary.purgedUsersCount).toBe(1);
    expect(cleanupSummary.purgedNotesCount).toBe(1);

    const purgedUser = await User.findById(cseStu1._id);
    expect(purgedUser.isPermanentlyPurged).toBe(true);
    expect(purgedUser.name).toBe('Deleted User');
    expect(purgedUser.registerNumber).toBeUndefined();
    expect(await Note.findById(stu1NoteId)).toBeNull();
    expect(fs.existsSync(storedFilePath)).toBe(false);
  });

  test('enforces CONFIRM check, protects HOD/Super Admin, scopes HOD bulk/CSV actions, and exports safe CSV', async () => {
    const hodSession = await loginAgent({ email: cseHod.email });

    // Missing CONFIRM fails
    const noConfirm = await hodSession.agent
      .post('/api/admin/students/bulk-action')
      .set('X-CSRF-Token', hodSession.csrfToken)
      .send({
        batch: 2024,
        targetLifecycle: 'graduated',
        removalMode: 'former_student',
        confirmationText: 'yes',
      });
    expect(noConfirm.status).toBe(400);

    // Cannot target Super Admin or HOD
    const protectAdmin = await hodSession.agent
      .post('/api/admin/students/bulk-action')
      .set('X-CSRF-Token', hodSession.csrfToken)
      .send({
        studentIds: [String(superAdmin._id)],
        targetLifecycle: 'removed',
        removalMode: 'deactivate',
        confirmationText: 'CONFIRM',
      });
    expect(protectAdmin.status).toBe(403);

    // HOD CSV bulk action containing ECE student is blocked
    const crossCsv = await hodSession.agent
      .post('/api/admin/students/bulk-action')
      .set('X-CSRF-Token', hodSession.csrfToken)
      .send({
        csvText: `${eceStu.registerNumber}`,
        targetLifecycle: 'graduated',
        removalMode: 'deactivate',
        confirmationText: 'CONFIRM',
      });
    expect(crossCsv.status).toBe(403);

    // Batch promotion promotes ONLY CSE batch 2024, not ECE
    const promRes = await hodSession.agent
      .post('/api/admin/students/promote-batch')
      .set('X-CSRF-Token', hodSession.csrfToken)
      .send({ batch: 2024, incrementSemesters: 2 });
    expect(promRes.status).toBe(200);
    expect(promRes.body.updatedCount).toBe(2);

    expect((await User.findById(cseStu1._id)).currentSemester).toBe(5);
    expect((await User.findById(eceStu._id)).currentSemester).toBe(3);

    // Export CSV contains no passwordHash and masks register numbers
    const exportRes = await hodSession.agent.get('/api/admin/students/export');
    expect(exportRes.status).toBe(200);
    expect(exportRes.headers['content-type']).toContain('text/csv');
    expect(exportRes.text).toContain('2403••••••••0001');
    expect(exportRes.text).not.toContain('2403123456780001');
    expect(exportRes.text).not.toContain('password');
    expect(exportRes.text).not.toContain('ECE Student');
  });
});
