// routes/taskRoutes.js
const express = require("express");
const router = express.Router();
const taskController = require("../controllers/taskController");
const authenticateToken = require("../middlewares/auth");
const authorizeRole = require("../middlewares/authorize");

// Semua route butuh Login
router.use(authenticateToken);

// GET: Semua role bisa akses (logika filter ada di controller)
router.get("/", taskController.getTasks);

// POST: Hanya Manager
router.post("/", authorizeRole(["Manager"]), taskController.createTask);

// POST Assign: Manager
router.post(
  "/:taskId/assign",
  authorizeRole(["Manager"]),
  taskController.assignTask
);

// PUT Status: Semua role bisa akses (untuk update progress)
router.put(
  "/:id/status",
  authorizeRole(["Manager", "Member"]), // Pisahkan stringnya & perbaiki ejaan Member
  taskController.updateTaskStatus
);
router.delete("/:id", authorizeRole(["Admin"]), taskController.deleteTask);

module.exports = router;
