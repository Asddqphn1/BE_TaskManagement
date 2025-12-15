const jwt = require("jsonwebtoken");
const pool = require("../db/pool");

const authenticateToken = (req, res, next) => {
  // Hapus async di sini, pindahkan ke dalam
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];

  if (!token) {
    return res
      .status(401)
      .json({ message: "Akses Ditolak: Token tidak ditemukan" });
  }

  // Verifikasi Token
  jwt.verify(token, process.env.JWT_SECRET, async (err, decodedUser) => {
    if (err) {
      return res
        .status(403)
        .json({ message: "Token tidak valid atau kedaluwarsa" });
    }

    // --- KEAMANAN GANDA (Cek Database) ---
    try {
      const userCheck = await pool.query(
        "SELECT user_id, role, team_id, is_active FROM users WHERE user_id = $1",
        [decodedUser.id] // Gunakan decodedUser dari hasil verify
      );

      const dbUser = userCheck.rows[0];

      // 1. Cek apakah user masih ada di DB & status aktif
      if (!dbUser || !dbUser.is_active) {
        return res
          .status(403)
          .json({
            message: "Sesi tidak valid: Akun dinonaktifkan atau dihapus.",
          });
      }

      // 2. Update req.user dengan data terbaru dari DB (Real-time update role/team)
      req.user = {
        id: dbUser.user_id,
        role: dbUser.role,
        team_id: dbUser.team_id,
        username: decodedUser.username, // Username aman diambil dari token
      };

      // 3. BARU panggil next() setelah semua pengecekan selesai
      next();
    } catch (error) {
      console.error("Error di authenticateToken:", error);
      // Jangan lupa return response error agar tidak hanging
      return res
        .status(500)
        .json({ message: "Terjadi kesalahan internal server." });
    }
  });
};

module.exports = authenticateToken;
