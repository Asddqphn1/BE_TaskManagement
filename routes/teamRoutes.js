const express = require("express");
const router = express.Router();
const teamController = require("../controllers/teamController");
const authenticateToken = require("../middlewares/auth");
const authorizeRole = require("../middlewares/authorize");

// GET /teams: Public/Protected (Untuk dropdown)
router.get("/", teamController.getTeams);

// POST /teams: Create Team (Hanya Admin)
// Middleware: Login dulu -> Cek Role Admin -> Baru boleh create
router.post(
  "/",
  authenticateToken,
  authorizeRole(["Admin"]),
  teamController.createTeam
);

router.get("/members", authenticateToken, teamController.getTeamMembers);

module.exports = router;
