// controllers/auditController.js
const pool = require("../db/pool");

// --- Helper Function Internal (Dipanggil oleh controller lain) ---
const logActivity = async (userId, actionType, details, ipAddress) => {
  try {
    const query = `
            INSERT INTO audit_logs (user_id, action_type, details, ip_address)
            VALUES ($1, $2, $3, $4)
        `;
    await pool.query(query, [userId, actionType, details, ipAddress]);
  } catch (error) {
    console.error("⚠️ Gagal mencatat Audit Log:", error.message);
    // Jangan throw error agar tidak menghentikan flow utama user
  }
};

// --- Controller Method untuk API ---
const getLogs = async (req, res) => {
  try {
    // Hanya Admin yang bisa melihat log
    const result = await pool.query(
      "SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT 100"
    );
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ message: "Terjadi kesalahan internal server." });
  }
};

const clearLogs = async (req, res) => {
    try {
        // TRUNCATE lebih cepat daripada DELETE untuk mengosongkan tabel
        await pool.query('TRUNCATE TABLE audit_logs RESTART IDENTITY');
        
        // Catat log manual bahwa Admin baru saja menghapus log (Ironis, tapi perlu 5A)
        // Kita insert manual karena logActivity mungkin pakai tabel yang sama
        // Tapi karena baru di-truncate, ini akan jadi log pertama
        await pool.query(`
            INSERT INTO audit_logs (user_id, action_type, details, ip_address)
            VALUES ($1, 'LOG_CLEAR', 'Admin menghapus seluruh audit log', $2)
        `, [req.user.id, req.ip]);

        res.json({ message: 'Semua audit log berhasil dibersihkan.' });
    } catch (error) {
        res.status(500).json({message: 'Terjadi kesalahan internal server.' });
    }
};

// Jangan lupa export fungsi barunya
module.exports = { logActivity, getLogs, clearLogs };

