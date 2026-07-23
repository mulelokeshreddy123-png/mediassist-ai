const { appendAuditEvent } = require('../services/auditChain');

// Express middleware factory: logs an audit event after a successful response.
// action: string like 'share_link.viewed', resourceType: 'policy' | 'medical_record'
function logAudit(action, resourceType) {
  return async (req, res, next) => {
    res.on('finish', async () => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        try {
          await appendAuditEvent({
            action,
            resourceType,
            resourceId: req.params.id || req.params.linkId || null,
            actorId: req.user ? req.user.id : 'anonymous',
            ip: req.ip,
            metadata: { method: req.method, path: req.originalUrl }
          });
        } catch (e) {
          console.error('[audit] failed to log event', e.message);
        }
      }
    });
    next();
  };
}

module.exports = { logAudit };
