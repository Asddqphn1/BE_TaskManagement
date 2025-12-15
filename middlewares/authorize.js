// middlewares/authorize.js
const authorizeRole = (allowedRoles) => {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        message: `Akses Ditolak: Role '${req.user.role}' tidak memiliki izin.`,
      });
    }
    next();
  };
};

module.exports = authorizeRole;
