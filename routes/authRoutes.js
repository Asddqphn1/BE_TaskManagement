const express = require("express");
const router = express.Router();
const userController = require("../controllers/userController");
const authenticateToken = require("../middlewares/auth");
const rateLimit = require("express-rate-limit");

// --- KONFIGURASI SMART LIMITER ---
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 Menit (Standar keamanan minimal, jangan 1 menit)
  max: 5, // Maksimal 5x percobaan GAGAL
  standardHeaders: true, // Mengembalikan header `RateLimit-*`
  legacyHeaders: false, // Matikan header `X-RateLimit-*` yang lama

  skipSuccessfulRequests: true,

  // Custom Handler supaya responsenya JSON rapi, bukan text biasa
  handler: (req, res, next, options) => {
    // Opsional: Bisa panggil logActivity di sini kalau mau catat IP hacker ke database
    console.warn(`⚠️ Brute Force Attempt blocked from IP: ${req.ip}`);

    res.status(options.statusCode).json({
      status: 429,
      message:
        "Terlalu banyak percobaan login GAGAL. Demi keamanan, silakan tunggu 15 menit sebelum mencoba lagi.",
    });
  },
});

// Endpoint Public
router.post("/register", userController.register);
router.post("/login", loginLimiter, userController.login); // Pasang limiter CANGGIH di sini
router.get("/members", authenticateToken, userController.getMembers);

module.exports = router;
