const fs = require('fs');
const os = require('os');
const path = require('path');

const TEST_UPLOAD_DIR = path.join(os.tmpdir(), `deptnotes-ann-uploads-${process.pid}`);
process.env.UPLOAD_DIR = TEST_UPLOAD_DIR;

const bcrypt = require('bcrypt');
const request = require('supertest');
const app = require('../src/app');
const Department = require('../src/models/Department');
const User = require('../src/models/User');
const Announcement = require('../src/models/Announcement');
const { connectTestDb, clearTestDb, closeTestDb } = require('./helpers/testDb');
const { createJpegBuffer, createValidTextPdfBuffer } = require('./helpers/fixtures');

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

describe('Stage 3: Announcements, HOD Scoping, Scheduling, Expiry, Unread Bell & Attachments', () => {
  let cseDept;
  let eceDept;
  let cseStudent2024;
  let cseStudent2025;
  let eceStudent2024;
  let cseFaculty;
  let cseHod;
  let eceHod;
  let superAdmin;

  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    fs.rmSync(TEST_UPLOAD_DIR, { recursive: true, force: true });

    cseDept = await Department.create({ code: 'CSE', name: 'Computer Science', accentColor: '#2563EB' });
    eceDept = await Department.create({ code: 'ECE', name: 'Electronics', accentColor: '#0D9488' });
    const hash = await bcrypt.hash(PASS, 4);

    cseStudent2024 = await User.create({
      name: 'CSE Batch 2024',
      registerNumber: '2403123456780001',
      batch: 2024,
      passwordHash: hash,
      role: 'student',
      department: cseDept._id,
      status: 'active',
    });

    cseStudent2025 = await User.create({
      name: 'CSE Batch 2025',
      registerNumber: '2503123456780002',
      batch: 2025,
      passwordHash: hash,
      role: 'student',
      department: cseDept._id,
      status: 'active',
    });

    eceStudent2024 = await User.create({
      name: 'ECE Batch 2024',
      registerNumber: '2403123456780003',
      batch: 2024,
      passwordHash: hash,
      role: 'student',
      department: eceDept._id,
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
    fs.rmSync(TEST_UPLOAD_DIR, { recursive: true, force: true });
    await closeTestDb();
  });

  test('enforces cross-department visibility, batch/role filtering, and HOD/author management scope', async () => {
    const stuCse24 = await loginAgent({ registerNumber: cseStudent2024.registerNumber });
    const stuCse25 = await loginAgent({ registerNumber: cseStudent2025.registerNumber });
    const stuEce24 = await loginAgent({ registerNumber: eceStudent2024.registerNumber });
    const facCse = await loginAgent({ email: cseFaculty.email });
    const hodCse = await loginAgent({ email: cseHod.email });
    const hodEce = await loginAgent({ email: eceHod.email });
    const admin = await loginAgent({ email: superAdmin.email });

    // Students cannot publish announcements
    const studentForbidden = await stuCse24.agent
      .post('/api/announcements')
      .set('X-CSRF-Token', stuCse24.csrfToken)
      .send({ title: 'Student Notice', message: 'Not allowed' });
    expect(studentForbidden.status).toBe(403);

    // CSE HOD cannot publish to ECE department
    const hodCrossDept = await hodCse.agent
      .post('/api/announcements')
      .set('X-CSRF-Token', hodCse.csrfToken)
      .send({
        title: 'Cross Dept Attempt',
        message: 'Should be blocked',
        audienceScope: 'selected_departments',
        targetDepartments: [String(eceDept._id)],
      });
    expect(hodCrossDept.status).toBe(403);

    // CSE Faculty publishes a CSE batch-2024 announcement
    const facRes = await facCse.agent
      .post('/api/announcements')
      .set('X-CSRF-Token', facCse.csrfToken)
      .send({
        title: 'CSE 2024 Lab Schedule',
        message: 'Labs start Monday at 9 AM.',
        targetBatch: 2024,
        priority: 'important',
        pinned: true,
      });
    expect(facRes.status).toBe(201);
    const cseAnnId = facRes.body.announcement.id;

    // CSE 2024 student sees it; CSE 2025 and ECE 2024 do NOT
    expect((await stuCse24.agent.get('/api/announcements')).body.announcements.map((a) => a.id)).toContain(cseAnnId);
    expect((await stuCse25.agent.get('/api/announcements')).body.announcements.map((a) => a.id)).not.toContain(cseAnnId);
    expect((await stuEce24.agent.get('/api/announcements')).body.announcements.map((a) => a.id)).not.toContain(cseAnnId);
    expect((await stuEce24.agent.get(`/api/announcements/${cseAnnId}`)).status).toBe(404);

    // Super Admin publishes to ECE only
    const globalEceRes = await admin.agent
      .post('/api/announcements')
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        title: 'ECE Accreditation Briefing',
        message: 'Only for ECE department.',
        audienceScope: 'selected_departments',
        targetDepartments: [String(eceDept._id)],
      });
    expect(globalEceRes.status).toBe(201);
    const eceOnlyId = globalEceRes.body.announcement.id;

    expect((await stuEce24.agent.get('/api/announcements')).body.announcements.map((a) => a.id)).toContain(eceOnlyId);
    expect((await stuCse24.agent.get('/api/announcements')).body.announcements.map((a) => a.id)).not.toContain(eceOnlyId);
    expect((await stuCse24.agent.get(`/api/announcements/${eceOnlyId}`)).status).toBe(404);

    // ECE HOD cannot edit/delete CSE announcement (masked 404); CSE HOD CAN edit CSE faculty's announcement
    const eceEditCse = await hodEce.agent
      .patch(`/api/announcements/${cseAnnId}`)
      .set('X-CSRF-Token', hodEce.csrfToken)
      .send({ title: 'Tampered' });
    expect(eceEditCse.status).toBe(404);

    const cseHodEdit = await hodCse.agent
      .patch(`/api/announcements/${cseAnnId}`)
      .set('X-CSRF-Token', hodCse.csrfToken)
      .send({ title: 'CSE 2024 Updated Lab Schedule' });
    expect(cseHodEdit.status).toBe(200);
    expect(cseHodEdit.body.announcement.title).toBe('CSE 2024 Updated Lab Schedule');

    // Author unpublishes back to draft -> hidden from student feed
    const unpubRes = await facCse.agent
      .patch(`/api/announcements/${cseAnnId}`)
      .set('X-CSRF-Token', facCse.csrfToken)
      .send({ status: 'draft' });
    expect(unpubRes.status).toBe(200);
    expect((await stuCse24.agent.get('/api/announcements')).body.announcements.map((a) => a.id)).not.toContain(cseAnnId);
  });

  test('handles scheduling, expiry, priority/pin ordering, and unread bell count', async () => {
    const hodCse = await loginAgent({ email: cseHod.email });
    const stuCse24 = await loginAgent({ registerNumber: cseStudent2024.registerNumber });

    const futureDate = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const pastPublish = new Date(Date.now() - 10 * 60 * 1000);

    // Scheduled for future -> hidden from feed and unread count
    const schedRes = await hodCse.agent
      .post('/api/announcements')
      .set('X-CSRF-Token', hodCse.csrfToken)
      .send({
        title: 'Scheduled Exam Notice',
        message: 'Goes live later.',
        status: 'scheduled',
        publishAt: futureDate,
        priority: 'important',
        pinned: true,
      });
    expect(schedRes.status).toBe(201);
    const schedId = schedRes.body.announcement.id;

    expect((await stuCse24.agent.get('/api/announcements/unread-count')).body.unreadCount).toBe(0);

    // Simulate publishAt arriving
    await Announcement.updateOne({ _id: schedId }, { $set: { publishAt: pastPublish } });

    // Also publish a normal unpinned announcement
    await hodCse.agent
      .post('/api/announcements')
      .set('X-CSRF-Token', hodCse.csrfToken)
      .send({
        title: 'Normal Library Notice',
        message: 'Library open until 8 PM.',
        priority: 'normal',
        pinned: false,
      });

    const unreadRes = await stuCse24.agent.get('/api/announcements/unread-count');
    expect(unreadRes.status).toBe(200);
    expect(unreadRes.body.unreadCount).toBe(2);

    // Pinned + important scheduled announcement appears first once published
    const feedRes = await stuCse24.agent.get('/api/announcements');
    expect(feedRes.status).toBe(200);
    expect(feedRes.body.announcements[0].id).toBe(schedId);
    expect(feedRes.body.announcements[0].status).toBe('published');
    expect(feedRes.body.announcements[0].isRead).toBe(false);

    // Mark one as read -> unread count drops to 1
    await stuCse24.agent
      .post(`/api/announcements/${schedId}/read`)
      .set('X-CSRF-Token', stuCse24.csrfToken);
    expect((await stuCse24.agent.get('/api/announcements/unread-count')).body.unreadCount).toBe(1);

    // Expire the scheduled announcement -> transitions to expired & drops out of feed
    await Announcement.updateOne(
      { _id: schedId },
      { $set: { expiresAt: new Date(Date.now() - 1000) } }
    );
    const afterExpireFeed = await stuCse24.agent.get('/api/announcements');
    expect(afterExpireFeed.body.announcements.map((a) => a.id)).not.toContain(schedId);

    // Mark all read -> unread count becomes 0
    await stuCse24.agent
      .post('/api/announcements/read-all')
      .set('X-CSRF-Token', stuCse24.csrfToken);
    expect((await stuCse24.agent.get('/api/announcements/unread-count')).body.unreadCount).toBe(0);
  });

  test('validates announcement attachment signatures and restricts attachment downloads by audience', async () => {
    const hodCse = await loginAgent({ email: cseHod.email });
    const stuCse24 = await loginAgent({ registerNumber: cseStudent2024.registerNumber });
    const stuEce24 = await loginAgent({ registerNumber: eceStudent2024.registerNumber });

    // Disguised JPG as PDF must be rejected (400)
    const badRes = await hodCse.agent
      .post('/api/announcements')
      .set('X-CSRF-Token', hodCse.csrfToken)
      .field('title', 'Bad Image Attachment')
      .field('message', 'Should fail magic byte validation.')
      .attach('file', createJpegBuffer(), { filename: 'circular.pdf', contentType: 'application/pdf' });
    expect(badRes.status).toBe(400);

    // Valid PDF attachment succeeds and streams only to CSE users
    const pdfBuf = await createValidTextPdfBuffer('Official CSE Department Timetable');
    const okRes = await hodCse.agent
      .post('/api/announcements')
      .set('X-CSRF-Token', hodCse.csrfToken)
      .field('title', 'CSE Timetable Circular')
      .field('message', 'See attached official PDF.')
      .attach('file', pdfBuf, { filename: 'timetable.pdf', contentType: 'application/pdf' });
    expect(okRes.status).toBe(201);
    const annId = okRes.body.announcement.id;

    const dlCse = await stuCse24.agent.get(`/api/announcements/${annId}/attachment`);
    expect(dlCse.status).toBe(200);
    expect(dlCse.headers['content-type']).toContain('application/pdf');

    const dlEce = await stuEce24.agent.get(`/api/announcements/${annId}/attachment`);
    expect(dlEce.status).toBe(404);
  });
});
