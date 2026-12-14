const fs = require('fs');
const path = require('path');
const env = require('./config/env');
const { connectDB } = require('./config/db');
const { runStudentLifecycleCleanup } = require('./services/lifecycleService');
const app = require('./app');

function ensurePrivateUploadDirs() {
  fs.mkdirSync(path.join(env.uploadDir, 'quarantine'), { recursive: true });
  fs.mkdirSync(path.join(env.uploadDir, 'notes'), { recursive: true });
}

async function start() {
  ensurePrivateUploadDirs();
  await connectDB(env.mongoUri);
  console.log('MongoDB connected');

  // Run initial lifecycle purge check and schedule daily cleanup
  runStudentLifecycleCleanup().catch(() => {});
  const timer = setInterval(() => {
    runStudentLifecycleCleanup().catch(() => {});
  }, 24 * 60 * 60 * 1000);
  if (typeof timer.unref === 'function') timer.unref();

  app.listen(env.port, () => {
    console.log(`DeptNotes server listening on port ${env.port} (${env.nodeEnv})`);
  });
}

start().catch((err) => {
  console.error('Server startup failed:', err.message);
  process.exit(1);
});
