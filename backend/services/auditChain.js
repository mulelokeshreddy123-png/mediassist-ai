const crypto = require('crypto');
const AuditLog = require('../models/AuditLog');

function computeHash({ action, resourceType, resourceId, actorId, ip, metadata, prevHash, at }) {
  const salt = process.env.AUDIT_CHAIN_SALT || 'dev-salt';
  const payload = JSON.stringify({ action, resourceType, resourceId, actorId, ip, metadata, prevHash, at });
  return crypto.createHmac('sha256', salt).update(payload).digest('hex');
}

async function appendAuditEvent({ action, resourceType, resourceId, actorId, ip, metadata }) {
  const last = await AuditLog.findOne().sort({ _id: -1 }).lean();
  const prevHash = last ? last.hash : '';
  const at = new Date();
  const hash = computeHash({ action, resourceType, resourceId, actorId, ip, metadata, prevHash, at });
  return AuditLog.create({ action, resourceType, resourceId, actorId, ip, metadata, prevHash, hash, at });
}

// Walks the whole chain (or a resource-scoped slice) and confirms no entry was
// tampered with — recomputes each hash from its stored fields + prevHash link.
async function verifyChain(filter = {}) {
  const entries = await AuditLog.find(filter).sort({ _id: 1 }).lean();
  let prevHash = '';
  for (const entry of entries) {
    const expected = computeHash({ ...entry, prevHash });
    if (expected !== entry.hash) {
      return { valid: false, brokenAt: entry._id };
    }
    prevHash = entry.hash;
  }
  return { valid: true, checked: entries.length };
}

module.exports = { appendAuditEvent, verifyChain };
