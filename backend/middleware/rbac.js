// Role-Based Access Control middleware.
// Roles: 'primary' (account owner), 'dependent' (managed profile, limited),
// 'agent' (internal advisor queue), 'admin'
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Not authenticated' });
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden — insufficient role' });
    }
    next();
  };
}

// Ensures a user can only touch a family-member/profile resource that belongs
// to their own account (checked against req.params.accountId or resource owner).
function ownsAccountOrAdmin(req, res, next) {
  const targetAccountId = req.params.accountId || req.body.accountId;
  if (req.user.role === 'admin') return next();
  if (targetAccountId && targetAccountId !== req.user.accountId && targetAccountId !== req.user.id) {
    return res.status(403).json({ error: 'Forbidden — not your account' });
  }
  next();
}

module.exports = { requireRole, ownsAccountOrAdmin };
