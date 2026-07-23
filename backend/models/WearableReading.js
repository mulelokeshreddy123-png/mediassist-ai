const mongoose = require('mongoose');

const WearableReadingSchema = new mongoose.Schema({
  accountId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  source: { type: String, enum: ['google_fit', 'apple_healthkit', 'fitbit'], required: true },
  metric: { type: String, enum: ['resting_heart_rate', 'steps', 'sleep_minutes', 'spo2', 'weight_kg'], required: true },
  value: Number,
  recordedAt: { type: Date, required: true },
  createdAt: { type: Date, default: Date.now }
});

WearableReadingSchema.index({ accountId: 1, metric: 1, recordedAt: -1 });

module.exports = mongoose.model('WearableReading', WearableReadingSchema);
