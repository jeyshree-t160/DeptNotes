const env = require('../src/config/env');
const { connectDB, disconnectDB } = require('../src/config/db');
const User = require('../src/models/User');
const { maskRegisterNumber } = require('../src/utils/registerNumber');

async function migrate() {
  await connectDB(env.mongoUri);

  // Drop legacy non-sparse email index if present so sparse unique index applies cleanly
  const indexes = await User.collection.indexes().catch(() => []);
  const emailIdx = indexes.find((idx) => idx.name === 'email_1');
  if (emailIdx && !emailIdx.sparse) {
    await User.collection.dropIndex('email_1');
    console.log('Dropped legacy non-sparse email_1 index');
  }

  await User.syncIndexes();

  // Remove explicit null email/registerNumber values so sparse unique index skips absent values
  await User.updateMany({ email: null }, { $unset: { email: '' } });
  await User.updateMany({ registerNumber: null }, { $unset: { registerNumber: '' } });

  const studentsMissingReg = await User.find({
    role: 'student',
    $or: [{ registerNumber: { $exists: false } }, { registerNumber: '' }],
  }).sort({ createdAt: 1 });

  let counter = 1;
  let migratedCount = 0;

  for (const student of studentsMissingReg) {
    let candidate = '';
    while (true) {
      candidate = `9900${String(counter).padStart(12, '0')}`;
      counter += 1;
      const collision = await User.findOne({ registerNumber: candidate }).select('_id');
      if (!collision) break;
    }

    student.registerNumber = candidate;
    if (!student.batch) {
      student.batch = new Date().getFullYear();
    }
    await student.save();
    migratedCount += 1;
    console.log(
      `Migrated student ${student._id} -> registerNumber ${maskRegisterNumber(candidate)}`
    );
  }

  console.log(`Student migration complete. Migrated ${migratedCount} account(s).`);
  await disconnectDB();
}

migrate().catch(async (err) => {
  console.error('Migration failed:', err.message);
  await disconnectDB().catch(() => {});
  process.exit(1);
});
