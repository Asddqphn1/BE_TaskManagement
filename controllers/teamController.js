const pool = require("../db/pool");
const { logActivity } = require("./auditController"); // Import Logger

const getTeams = async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT t.team_id, t.team_name, t.description, COUNT(u.user_id) as member_count 
      FROM teams t
      LEFT JOIN users u ON t.team_id = u.team_id
      GROUP BY t.team_id, t.team_name
      ORDER BY t.team_name ASC
    `);
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ message: "Terjadi kesalahan internal server." });
  }
};

// Create New Team (Hanya Admin)
const createTeam = async (req, res) => {
  const { team_name, description } = req.body;
  // Pastikan req.user ada (dari middleware auth)
  const userId = req.user ? req.user.id : null;

  if (!team_name)
    return res.status(400).json({ message: "Nama tim wajib diisi" });

  try {
    const result = await pool.query(
      "INSERT INTO teams (team_name, description) VALUES ($1, $2) RETURNING *",
      [team_name, description]
    );

    // Catat Log Aktivitas (Jika user terautentikasi)
    if (userId) {
      await logActivity(
        userId,
        "TEAM_CREATE",
        `Membuat tim baru: ${team_name}`,
        req.ip
      );
    }

    res.status(201).json(result.rows[0]);
  } catch (error) {
    if (error.code === "23505") {
      return res.status(400).json({ message: "Nama tim sudah ada." });
    }
    res.status(500).json({ message: "Terjadi kesalahan internal server." });
  }
};

const getTeamMembers = async (req, res) => {
  const userId = req.user.id; // Didapat dari middleware authenticateToken

  try {
    // 1. Cari tahu dulu User (Manager) ini ada di team_id berapa
    const managerCheck = await pool.query(
      "SELECT team_id FROM users WHERE user_id = $1",
      [userId]
    );

    const teamId = managerCheck.rows[0]?.team_id;

    if (!teamId) {
      return res
        .status(400)
        .json({ message: "Anda belum tergabung dalam tim manapun." });
    }

    // 2. Ambil semua user yang punya team_id sama (termasuk member & manager itu sendiri jika perlu)
    // filter is_active = true agar user non-aktif tidak muncul
    const members = await pool.query(
      `SELECT user_id, username, full_name, role, email 
       FROM users 
       WHERE team_id = $1 AND is_active = true 
       ORDER BY role ASC, full_name ASC`,
      [teamId]
    );

    res.json(members.rows);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Terjadi kesalahan internal server." });
  }
};

module.exports = { getTeams, createTeam, getTeamMembers };
