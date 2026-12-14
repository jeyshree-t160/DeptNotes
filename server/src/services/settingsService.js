const env = require('../config/env');
const SystemSetting = require('../models/SystemSetting');

const WATERMARK_KEY = 'watermarkEnabled';

async function isWatermarkEnabled() {
  const record = await SystemSetting.findOne({ key: WATERMARK_KEY }).lean();
  if (record && typeof record.value === 'boolean') {
    return record.value;
  }
  return Boolean(env.watermarkEnabled);
}

async function setWatermarkEnabled(enabled, actorId) {
  const updated = await SystemSetting.findOneAndUpdate(
    { key: WATERMARK_KEY },
    { $set: { value: Boolean(enabled), updatedBy: actorId } },
    { upsert: true, new: true }
  ).lean();
  return Boolean(updated.value);
}

async function getSystemSettings() {
  const watermarkEnabled = await isWatermarkEnabled();
  return {
    watermarkEnabled,
    envDefaultWatermarkEnabled: Boolean(env.watermarkEnabled),
  };
}

module.exports = {
  isWatermarkEnabled,
  setWatermarkEnabled,
  getSystemSettings,
};
