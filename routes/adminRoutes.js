const express = require("express");
const router = express.Router();
const userController = require("../controllers/userController");
const auditController = require("../controllers/auditController");
const authenticateToken = require("../middlewares/auth");
const authorizeRole = require("../middlewares/authorize");

// Semua route di sini dilindungi: Login Wajib + Role Admin Wajib
router.use(authenticateToken);
router.use(authorizeRole(["Admin"]));

router.get("/users", userController.getAllUsers);
router.put("/users/:id/approve", userController.approveUser); // Fitur Approval

// --- FITUR BARU: Update Role User ---
router.put("/users/:id/role", userController.updateUserRole);

router.get("/logs", auditController.getLogs); // Fitur Audit
router.delete("/logs", auditController.clearLogs);
router.delete("/users/:id", userController.deleteUser); // Delete User Aktif
router.delete("/users/:id/reject", userController.rejectUser); // Reject User Pending

module.exports = router;
