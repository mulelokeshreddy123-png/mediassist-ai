const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const HealthProfileSchema = new mongoose.Schema({
  dob: Date,
  gender: { type: String, enum: ['male', 'female', 'other', 'unspecified'], default: 'unspecified' },
  heightCm: Number,
  weightKg: Number,
  existingConditions: [String],
  allergies: [String],
  medications: [String],
  smoker: Boolean,
  city: String,
  pincode: String
}, { _id: false });

const UserSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ['primary', 'agent', 'admin'], default: 'primary' },
  healthProfile: HealthProfileSchema,
  resetToken: String,
  resetTokenExpires: Date,
  activePolicyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Policy' },
  wearables: {
    googleFit: { connected: { type: Boolean, default: false }, accessToken: String, refreshToken: String },
    fitbit: { connected: { type: Boolean, default: false }, accessToken: String, refreshToken: String },
    appleHealthKit: { connected: { type: Boolean, default: false } }
  },
  createdAt: { type: Date, default: Date.now }
});

UserSchema.methods.comparePassword = function (plain) {
  return bcrypt.compare(plain, this.passwordHash);
};

UserSchema.statics.hashPassword = function (plain) {
  return bcrypt.hash(plain, 10);
};

module.exports = mongoose.model('User', UserSchema);
