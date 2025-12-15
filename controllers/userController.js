const pool = require("../db/pool");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { logActivity } = require("./auditController");

// 1. Register (Public)
const register = async (req, res) => {
  const { username, password, email, full_name, role, division } = req.body; // Tambah division

  // Validasi Input
  if (!username || !password || !email || !full_name || !division) {
    return res
      .status(400)
      .json({ message: "Semua field (termasuk Divisi) wajib diisi" });
  }

  // ... (Validasi regex email & password ) ...
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email))
    return res.status(400).json({ message: "Format email tidak valid" });
  if (password.length < 8)
    return res.status(400).json({ message: "Password minimal 8 karakter" });

  let assignedRole = "Member";
  if (role && ["Manager", "Member"].includes(role)) {
    assignedRole = role;
  }

  try {

    const divisionCheck = await pool.query(
      `SELECT team_name FROM teams WHERE team_name = $1`,
      [division]
    );

    if (divisionCheck.rowCount === 0) {
      return res.status(400).json({
        message: "Divisi tidak valid / tidak terdaftar.",
      });
    }
    const hashedPassword = await bcrypt.hash(password, 10);

    // Insert dengan Division
    const newUser = await pool.query(
      `INSERT INTO users (username, password_hash, email, full_name, role, division, is_active) 
       VALUES ($1, $2, $3, $4, $5, $6, $7) 
       RETURNING user_id, username, role, division`,
      [
        username,
        hashedPassword,
        email,
        full_name,
        assignedRole,
        division,
        false,
      ]
    );

    await logActivity(
      null,
      "USER_REGISTER",
      `Register: ${username} (${assignedRole}) di Divisi ${division}`,
      req.ip
    );

    res.status(201).json({
      message: "Registrasi berhasil. Tunggu persetujuan Admin.",
      user: newUser.rows[0],
    });
  } catch (error) {
    res.status(500).json({ message: "Terjadi kesalahan internal server." });
  }
};


const login = async (req, res) => {
  const { username, password } = req.body;

  try {
    const result = await pool.query("SELECT * FROM users WHERE username = $1", [
      username,
    ]);
    const user = result.rows[0];
    let isValidPassword = false;
    if (user) {
      isValidPassword = await bcrypt.compare(password, user.password_hash);
    }
    if (!user || !isValidPassword) {
      await logActivity(
        null,
        "AUTH_LOGIN_FAILED",
        `Gagal login dengan username: ${username}`,
        req.ip
      );

      return res.status(401).json({
        message: "Username atau Password salah",
      });
    }

    if (!user.is_active) {
      // Bisa di-log juga kalau mau ("Mencoba login tapi belum aktif")
      return res
        .status(403)
        .json({ message: "Akun Anda belum disetujui Admin." });
    }

    const token = jwt.sign(
      {
        id: user.user_id,
        role: user.role,
        username: user.username,
        team_id: user.team_id,
        division: user.division, // Pastikan divisi masuk token jika dipakai di FE
      },
      process.env.JWT_SECRET,
      { expiresIn: "15m" }
    );

    // --- 2. LOG LOGIN BERHASIL (WAJIB) ---
    await logActivity(
      user.user_id, // ID user yang berhasil login
      "AUTH_LOGIN", // Action Type
      "User berhasil login", // Details
      req.ip // IP Address
    );

    return res.json({
      message: "Login berhasil",
      token,
      user: {
        id: user.user_id,
        username: user.username,
        email: user.email,
        role: user.role,
        team_id: user.team_id,
        division: user.division,
      },
    });
  } catch (error) {
    console.error("❌ LOGIN ERROR:", error.message);
    // Log error sistem juga ke audit log jika perlu, atau cukup di console server
    return res
      .status(500)
      .json({ message: "Terjadi kesalahan internal server." });
  }
};

const getAllUsers = async (req, res) => {
  try {
    const result = await pool.query(`
        SELECT u.user_id, u.username, u.email, u.role, u.is_active, t.team_name 
        FROM users u 
        LEFT JOIN teams t ON u.team_id = t.team_id
        ORDER BY u.created_at DESC
    `);
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ message: "Terjadi kesalahan internal server." });
  }
};

const approveUser = async (req, res) => {
  const { id } = req.params;
  const { team_id } = req.body;

  if (!team_id) {
    return res.status(400).json({ message: "Harap pilih Tim untuk user ini." });
  }

  try {
    await pool.query(
      "UPDATE users SET is_active = TRUE, team_id = $1 WHERE user_id = $2",
      [team_id, id]
    );

    const teamRes = await pool.query(
      "SELECT team_name FROM teams WHERE team_id = $1",
      [team_id]
    );
    const teamName = teamRes.rows[0]?.team_name || "Unknown Team";

    await logActivity(
      req.user.id,
      "ACCOUNT_APPROVED",
      `Admin menyetujui User ID ${id} masuk ke ${teamName}`,
      req.ip
    );
    res.json({ message: "User disetujui dan dimasukkan ke tim." });
  } catch (error) {
    res.status(500).json({ message: "Terjadi kesalahan internal server." });
  }
};

const rejectUser = async (req, res) => {
  const { id } = req.params;

  try {
    const userCheck = await pool.query(
      "SELECT username FROM users WHERE user_id = $1",
      [id]
    );

    if (userCheck.rows.length === 0) {
      return res.status(404).json({ message: "User tidak ditemukan" });
    }

    const username = userCheck.rows[0].username;

    await pool.query("DELETE FROM users WHERE user_id = $1", [id]);

    await logActivity(
      req.user.id,
      "ACCOUNT_REJECTED",
      `Admin menolak pendaftaran user: ${username} (ID: ${id})`,
      req.ip
    );

    res.json({
      message: `Pendaftaran user ${username} telah ditolak dan dihapus.`,
    });
  } catch (error) {
    console.error("Reject User Error:", error);
    res.status(500).json({ message: "Terjadi kesalahan internal server." });
  }
};

const deleteUser = async (req, res) => {
  const { id } = req.params;

  try {
    const userCheck = await pool.query(
      "SELECT username, role FROM users WHERE user_id = $1",
      [id]
    );

    if (userCheck.rows.length === 0) {
      return res.status(404).json({ message: "User tidak ditemukan" });
    }

    const targetUser = userCheck.rows[0];

    if (targetUser.role === "Admin") {
      return res.status(403).json({
        message: "DILARANG: User dengan role Admin tidak dapat dihapus.",
      });
    }

    await pool.query("DELETE FROM users WHERE user_id = $1", [id]);

    await logActivity(
      req.user.id,
      "USER_DELETED",
      `Admin menghapus user aktif: ${targetUser.username} (Role: ${targetUser.role})`,
      req.ip
    );

    res.json({
      message: `User ${targetUser.username} berhasil dihapus permanen.`,
    });
  } catch (error) {
    console.error("Delete User Error:", error);
    res.status(500).json({ message: "Terjadi kesalahan internal server." });
  }
};

// --- FITUR BARU: UPDATE ROLE USER ---
const updateUserRole = async (req, res) => {
  const { id } = req.params;
  const { newRole } = req.body;

  // Validasi Input Role
  if (!["Manager", "Member"].includes(newRole)) {
    return res
      .status(400)
      .json({ message: "Role tidak valid. Gunakan 'Manager' atau 'Member'." });
  }

  try {
    // 1. Cek User Target
    const userCheck = await pool.query(
      "SELECT username, role FROM users WHERE user_id = $1",
      [id]
    );

    if (userCheck.rows.length === 0) {
      return res.status(404).json({ message: "User tidak ditemukan" });
    }

    const targetUser = userCheck.rows[0];

    // 2. Proteksi: Tidak boleh mengubah role Admin
    if (targetUser.role === "Admin") {
      return res
        .status(403)
        .json({ message: "DILARANG: Role Admin tidak dapat diubah." });
    }

    // 3. Update Role di Database
    await pool.query("UPDATE users SET role = $1 WHERE user_id = $2", [
      newRole,
      id,
    ]);

    // 4. Catat Log
    await logActivity(
      req.user.id,
      "ROLE_UPDATED",
      `Admin mengubah role user ${targetUser.username} dari ${targetUser.role} menjadi ${newRole}`,
      req.ip
    );

    res.json({ message: `Role berhasil diubah menjadi ${newRole}` });
  } catch (error) {
    console.error("Update Role Error:", error);
    res.status(500).json({ message: "Terjadi kesalahan internal server." });
  }
};

const getMembers = async (req, res) => {
  try {
    const { role, division } = req.user; // Ambil data dari token

    let query =
      "SELECT user_id, username, full_name, division FROM users WHERE role = 'Member' AND is_active = true";
    let params = [];

    // Jika yang request adalah Manager, filter HANYA anggota divisinya
    if (role === "Manager") {
      query += " AND division = $1";
      params.push(division);
    }
    // Jika Admin, boleh lihat semua (opsional)

    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ message: "Terjadi kesalahan internal server." });
  }
};

module.exports = {
  register,
  login,
  getAllUsers,
  approveUser,
  rejectUser,
  deleteUser,
  getMembers,
  updateUserRole, // Export fungsi baru
};
