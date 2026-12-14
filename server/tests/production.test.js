const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');

describe('Render Single-Origin Production Configuration', () => {
  const originalEnv = { ...process.env };
  const tempUploadDir = path.join(os.tmpdir(), `deptnotes-prod-uploads-${process.pid}`);
  let app;
  let storageService;

  beforeAll(() => {
    jest.resetModules();
    process.env.NODE_ENV = 'production';
    process.env.CLIENT_ORIGIN = 'https://deptnotes.onrender.com';
    process.env.JWT_SECRET = 'production-test-jwt-secret-at-least-32-chars';
    process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/deptnotes_unused';
    process.env.UPLOAD_DIR = tempUploadDir;

    app = require('../src/app');
    storageService = require('../src/services/storageService');
  });

  afterAll(() => {
    fs.rmSync(tempUploadDir, { recursive: true, force: true });
    process.env = originalEnv;
    jest.resetModules();
  });

  test('serves /api/health, masks unknown /api and /uploads as 404, and serves SPA index.html for client routes', async () => {
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body).toEqual({ ok: true, service: 'deptnotes-api' });
    expect(health.headers['x-content-type-options']).toBe('nosniff');

    const unknownApi = await request(app).get('/api/does-not-exist');
    expect(unknownApi.status).toBe(404);
    expect(unknownApi.body.error).toBe('Resource not found');

    const uploadsAttempt = await request(app).get('/uploads/notes/secret.pdf');
    expect(uploadsAttempt.status).toBe(404);

    const clientDistIndex = path.resolve(__dirname, '../../client/dist/index.html');
    if (fs.existsSync(clientDistIndex)) {
      const spaRes = await request(app).get('/browse');
      expect(spaRes.status).toBe(200);
      expect(spaRes.headers['content-type']).toContain('text/html');
    }
  });

  test('enforces CLIENT_ORIGIN CORS and sets Secure + SameSite=Lax CSRF cookie in production', async () => {
    const blockedOrigin = await request(app)
      .get('/api/health')
      .set('Origin', 'https://evil-site.example');
    expect(blockedOrigin.status).toBe(403);

    const allowedOrigin = await request(app)
      .get('/api/auth/csrf-token')
      .set('Origin', 'https://deptnotes.onrender.com');
    expect(allowedOrigin.status).toBe(200);
    expect(allowedOrigin.headers['access-control-allow-origin']).toBe('https://deptnotes.onrender.com');

    const cookieHeader = (allowedOrigin.headers['set-cookie'] || []).join(';');
    expect(cookieHeader).toContain('XSRF-TOKEN=');
    expect(cookieHeader).toContain('Secure');
    expect(cookieHeader).toContain('SameSite=Lax');
  });

  test('creates configured UPLOAD_DIR subdirectories if missing', () => {
    const qDir = storageService.getQuarantineDir();
    const nDir = storageService.getNotesDir();
    expect(qDir.startsWith(path.resolve(tempUploadDir))).toBe(true);
    expect(nDir.startsWith(path.resolve(tempUploadDir))).toBe(true);
    expect(fs.existsSync(qDir)).toBe(true);
    expect(fs.existsSync(nDir)).toBe(true);
  });
});
