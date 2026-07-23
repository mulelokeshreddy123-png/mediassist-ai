const { nanoid } = require('nanoid');
const QRCode = require('qrcode');
const ShareLink = require('../models/ShareLink');
const { appendAuditEvent } = require('./auditChain');
const { emitToShareWatchers } = require('./socketRegistry');

const DURATION_MS = {
  '15m': 15 * 60 * 1000,
  '1h': 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000
};

// Single reusable sharing primitive consumed by both Medical History Sharing
// and Insurance document/report sharing — one auditable mechanism app-wide.
async function createShareLink({ ownerAccountId, resourceType, resourceIds, scope = 'full', duration = '1h', singleUse = false }) {
  if (!DURATION_MS[duration]) throw Object.assign(new Error('Invalid duration'), { status: 400 });

  const token = nanoid(24);
  const expiresAt = new Date(Date.now() + DURATION_MS[duration]);

  const link = await ShareLink.create({
    ownerAccountId, resourceType, resourceIds, scope, token, singleUse, expiresAt
  });

  const shareUrl = `${process.env.SHARE_LINK_BASE_URL || 'http://localhost:5173/shared'}/${token}`;
  const qrDataUrl = await QRCode.toDataURL(shareUrl);

  await appendAuditEvent({
    action: 'share_link.created',
    resourceType,
    resourceId: link._id,
    actorId: String(ownerAccountId),
    metadata: { scope, duration, singleUse }
  });

  return { link, shareUrl, qrDataUrl };
}

async function resolveShareLink(token, { ip, userAgent } = {}) {
  const link = await ShareLink.findOne({ token });
  if (!link) return { error: 'not_found' };
  if (!link.isActive()) return { error: link.revoked ? 'revoked' : 'expired' };

  link.views.push({ viewedAt: new Date(), ip, userAgent });
  if (link.singleUse) link.used = true;
  await link.save();

  await appendAuditEvent({
    action: 'share_link.viewed',
    resourceType: link.resourceType,
    resourceId: link._id,
    actorId: 'anonymous',
    ip,
    metadata: { userAgent }
  });

  emitToShareWatchers(String(link._id), 'viewer-activity', {
    linkId: link._id, viewedAt: new Date(), ip
  });

  return { link };
}

async function revokeShareLink(linkId, ownerAccountId) {
  const link = await ShareLink.findOne({ _id: linkId, ownerAccountId });
  if (!link) throw Object.assign(new Error('Share link not found'), { status: 404 });
  link.revoked = true;
  link.revokedAt = new Date();
  await link.save();

  await appendAuditEvent({
    action: 'share_link.revoked',
    resourceType: link.resourceType,
    resourceId: link._id,
    actorId: String(ownerAccountId)
  });

  emitToShareWatchers(String(link._id), 'link-revoked', { linkId: link._id });
  return link;
}

module.exports = { createShareLink, resolveShareLink, revokeShareLink, DURATION_MS };
