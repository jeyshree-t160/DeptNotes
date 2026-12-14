const bcrypt = require('bcrypt');
const env = require('../src/config/env');
const { connectDB, disconnectDB } = require('../src/config/db');
const Department = require('../src/models/Department');
const User = require('../src/models/User');

const DEFAULT_DEPARTMENTS = [
  { code: 'CSE', name: 'Computer Science & Engineering', accentColor: '#2563EB' },
  { code: 'CSBS', name: 'Computer Science & Business Systems', accentColor: '#7C3AED' },
  { code: 'ECE', name: 'Electronics & Communication Engineering', accentColor: '#0D9488' },
  { code: 'MECH', name: 'Mechanical Engineering', accentColor: '#EA580C' },
];

async function seed() {
  await connectDB(env.mongoUri);

  const indexes = await User.collection.indexes().catch(() => []);
  const emailIdx = indexes.find((idx) => idx.name === 'email_1');
  if (emailIdx && !emailIdx.sparse) {
    await User.collection.dropIndex('email_1');
  }
  await User.syncIndexes();

  for (const dept of DEFAULT_DEPARTMENTS) {
    await Department.updateOne(
      { code: dept.code },
      { $setOnInsert: { ...dept, isActive: true } },
      { upsert: true }
    );
  }

  const cse = await Department.findOne({ code: 'CSE' });
  const adminEmail = (process.env.SEED_SUPER_ADMIN_EMAIL || 'admin@deptnotes.edu').toLowerCase().trim();
  const adminName = process.env.SEED_SUPER_ADMIN_NAME || 'Super Admin';
  const adminPassword = process.env.SEED_SUPER_ADMIN_PASSWORD || 'ChangeMe!2026Strong';

  const existingAdmin = await User.findOne({ email: adminEmail });
  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash(adminPassword, 12);
    await User.create({
      name: adminName,
      email: adminEmail,
      passwordHash,
      role: 'super_admin',
      department: cse._id,
      status: 'active',
    });
    console.log(`Seeded Super Admin account: ${adminEmail}`);
    if (!process.env.SEED_SUPER_ADMIN_PASSWORD) {
      console.log('NOTE: Default seed password was used. Change it immediately after first login.');
    }
  } else {
    console.log(`Super Admin already exists: ${adminEmail}`);
  }

  console.log('Seed completed for departments: CSE, CSBS, ECE, MECH');
  await disconnectDB();
}

seed().catch(async (err) => {
  console.error('Seed failed:', err.message);
  await disconnectDB().catch(() => {});
  process.exit(1);
});
