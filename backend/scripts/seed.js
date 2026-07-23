// Minimal seed script — creates one demo user so you can log in immediately.
// Run with: npm run seed  (requires MONGO_URI set in .env)
require('dotenv').config();
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');

async function seed() {
  await connectDB();
  const email = 'demo@mediassist.ai';
  const existing = await User.findOne({ email });
  if (existing) {
    console.log('Demo user already exists:', email);
    process.exit(0);
  }
  const passwordHash = await User.hashPassword('DemoPass123!');
  await User.create({
    name: 'Demo User',
    email,
    passwordHash,
    healthProfile: { dob: new Date('1988-05-14'), gender: 'other', city: 'Bengaluru', pincode: '560001', existingConditions: [] }
  });
  console.log('Seeded demo user -> email: demo@mediassist.ai / password: DemoPass123!');
  process.exit(0);
}

seed().catch((e) => { console.error(e); process.exit(1); });
