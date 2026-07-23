const express = require('express');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const router = express.Router();
const User = require('../models/User');
const { auth } = require('../middleware/auth');
const { sendEmail, templates } = require('../services/emailService');

function signToken(user) {
  return jwt.sign(
    { id: user._id, email: user.email, role: user.role, accountId: user._id },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

router.post('/signup', async (req, res, next) => {
  try {
    const { name, email, password } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'name, email, password are required' });
    }
    const existing = await User.findOne({ email: email.toLowerCase() });
    if (existing) return res.status(409).json({ error: 'Email already registered' });

    const passwordHash = await User.hashPassword(password);
    const user = await User.create({ name, email, passwordHash });
    res.status(201).json({ token: signToken(user), user: publicUser(user) });
  } catch (err) { next(err); }
});

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email: (email || '').toLowerCase() });
    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    res.json({ token: signToken(user), user: publicUser(user) });
  } catch (err) { next(err); }
});

router.post('/forgot-password', async (req, res, next) => {
  try {
    const { email } = req.body;
    const user = await User.findOne({ email: (email || '').toLowerCase() });
    // Always respond 200 to avoid leaking which emails are registered.
    if (!user) return res.json({ ok: true });

    const token = crypto.randomBytes(32).toString('hex');
    user.resetToken = crypto.createHash('sha256').update(token).digest('hex');
    user.resetTokenExpires = new Date(Date.now() + (Number(process.env.RESET_TOKEN_EXPIRES_MIN) || 30) * 60 * 1000);
    await user.save();

    const link = `${process.env.CLIENT_ORIGIN}/reset-password/${token}`;
    await sendEmail({ to: user.email, subject: 'Reset your MediAssist AI password', html: templates.passwordReset(link) });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

router.post('/reset-password/:token', async (req, res, next) => {
  try {
    const hashed = crypto.createHash('sha256').update(req.params.token).digest('hex');
    const user = await User.findOne({ resetToken: hashed, resetTokenExpires: { $gt: new Date() } });
    if (!user) return res.status(400).json({ error: 'Reset link is invalid or expired' });

    user.passwordHash = await User.hashPassword(req.body.password);
    user.resetToken = undefined;
    user.resetTokenExpires = undefined;
    await user.save();
    res.json({ ok: true });
  } catch (err) { next(err); }
});

router.get('/me', auth, async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id);
    res.json({ user: publicUser(user) });
  } catch (err) { next(err); }
});

router.put('/me/health-profile', auth, async (req, res, next) => {
  try {
    const user = await User.findByIdAndUpdate(
      req.user.id, { healthProfile: req.body }, { new: true }
    );
    res.json({ user: publicUser(user) });
  } catch (err) { next(err); }
});

function publicUser(user) {
  const { _id, name, email, role, healthProfile, activePolicyId, wearables } = user;
  return { id: _id, name, email, role, healthProfile, activePolicyId, wearables };
}

module.exports = router;
