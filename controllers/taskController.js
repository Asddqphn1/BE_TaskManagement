const pool = require("../db/pool");
const { logActivity } = require("./auditController");

const handleError = (res, error, context) => {
  console.error(`Error di ${context}:`, error); // Log di server (aman)
  res.status(500).json({ message: "Terjadi kesalahan internal server." }); // Pesan umum ke user
};

// 1. Create Task (Admin & Manager)
const createTask = async (req, res) => {
  // Ambil data dari body
  const { title, description, status, due_date, assignee_id } = req.body;

  // Ambil data user yang login
  const { id: creatorId, team_id } = req.user;

  try {
    // Validasi data kosong untuk PostgreSQL
    const finalDueDate = due_date === "" ? null : due_date;
    const finalAssigneeId = assignee_id === "" ? null : assignee_id;

    // INSERT langsung ke tabel TASKS (termasuk assignee_id)
    const result = await pool.query(
      `INSERT INTO tasks (title, description, creator_id, team_id, status, due_date, assignee_id) 
       VALUES ($1, $2, $3, $4, $5, $6, $7) 
       RETURNING *`,
      [
        title,
        description,
        creatorId,
        team_id,
        status || "To Do",
        finalDueDate,
        finalAssigneeId, // <-- Langsung simpan di sini
      ]
    );

    const newTaskId = result.rows[0].task_id;

    // Log Aktivitas
    if (finalAssigneeId) {
      await logActivity(
        creatorId,
        "TASK_CREATE_ASSIGN",
        `Membuat Task ID ${newTaskId} & menugaskan ke User ID ${finalAssigneeId}`,
        req.ip
      );
    } else {
      await logActivity(
        creatorId,
        "TASK_CREATE",
        `Membuat tugas ID: ${newTaskId}`,
        req.ip
      );
    }

    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error("Error creating task:", error);
    handleError(res, error, "createTask");
  }
};

const getTasks = async (req, res) => {
  const { team_id, role, id: userId } = req.user;

  try {
    let query = "";
    let params = [];

    // Query dasar dengan JOIN ke users DUA KALI (untuk creator & assignee)
    const baseQuery = `
      SELECT 
        t.*, 
        creator.username as creator_name,
        assignee.full_name as assignee_name,
        assignee.username as assignee_username
      FROM tasks t
      LEFT JOIN users creator ON t.creator_id = creator.user_id
      LEFT JOIN users assignee ON t.assignee_id = assignee.user_id
    `;

    if (role === "Admin") {
      // Admin: Lihat semua, join juga ke teams
      query = `
        SELECT 
          t.*, 
          teams.team_name, 
          creator.username as creator_name,
          assignee.full_name as assignee_name
        FROM tasks t
        LEFT JOIN teams ON t.team_id = teams.team_id
        LEFT JOIN users creator ON t.creator_id = creator.user_id
        LEFT JOIN users assignee ON t.assignee_id = assignee.user_id
        ORDER BY t.created_at DESC
      `;
    } else {
      // Manager & Member: Lihat tugas tim mereka
      query = baseQuery + ` WHERE t.team_id = $1 ORDER BY t.created_at DESC`;
      params = [team_id];
    }

    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (error) {
    handleError(res, error, "getTask");
  }
};

// 3. Assign Task (Update kolom assignee_id di tabel tasks)
const assignTask = async (req, res) => {
  const { taskId } = req.params;
  const { assigneeId } = req.body;
  const { team_id } = req.user; // Ambil team_id dari user yang login

  try {
    // FIX IDOR: Tambahkan "AND team_id = $3"
    // Pastikan task yang di-assign adalah milik tim si Manager ini
    const result = await pool.query(
      "UPDATE tasks SET assignee_id = $1 WHERE task_id = $2 AND team_id = $3",
      [assigneeId, taskId, team_id]
    );

    if (result.rowCount === 0) {
      return res
        .status(404)
        .json({ message: "Tugas tidak ditemukan atau bukan milik tim Anda." });
    }

    await logActivity(
      req.user.id,
      "TASK_ASSIGN",
      `Menugaskan Task ${taskId} ke User ${assigneeId}`,
      req.ip
    );
    res.json({ message: "Tugas berhasil ditugaskan." });
  } catch (error) {
    handleError(res, error, "assignTask");
  }
};

// 4. Update Status (Sama seperti sebelumnya)
const updateTaskStatus = async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;
  const { team_id } = req.user;

  try {
    // 1. CEK DULU DATA TUGASNYA (Ambil due_date)
    const checkTask = await pool.query(
      "SELECT * FROM tasks WHERE task_id = $1 AND team_id = $2",
      [id, team_id]
    );

    if (checkTask.rows.length === 0) {
      return res
        .status(404)
        .json({ message: "Tugas tidak ditemukan atau akses ditolak." });
    }

    const task = checkTask.rows[0];

    // 2. VALIDASI TENGGAT WAKTU (Jika mau mengubah ke "Done")
    if (status === "Done" && task.due_date) {
      const today = new Date();
      const dueDate = new Date(task.due_date);

      // Set waktu ke akhir hari agar fair (23:59:59)
      dueDate.setHours(23, 59, 59, 999);

      if (today > dueDate) {
        return res.status(400).json({
          message: "Gagal! Tugas sudah melewati tenggat waktu (Overdue).",
        });
      }
    }

    // 3. JIKA LOLOS, LAKUKAN UPDATE
    await pool.query(
      "UPDATE tasks SET status = $1, updated_at = NOW() WHERE task_id = $2",
      [status, id]
    );

    await logActivity(
      req.user.id,
      "TASK_UPDATE",
      `Mengubah status Task ${id} menjadi ${status}`,
      req.ip
    );
    res.json({ message: "Status tugas diperbarui." });
  } catch (error) {
    handleError(res, error, "updateTaskStatus");
  }
};

// 5. Delete Task (Sama seperti sebelumnya)
const deleteTask = async (req, res) => {
  const { id } = req.params;

  try {
    const checkTask = await pool.query(
      "SELECT * FROM tasks WHERE task_id = $1",
      [id]
    );
    if (checkTask.rows.length === 0) {
      return res.status(404).json({ message: "Tugas tidak ditemukan" });
    }

    await pool.query("DELETE FROM tasks WHERE task_id = $1", [id]);

    await logActivity(
      req.user.id,
      "TASK_DELETE",
      `Menghapus Task ID: ${id}`,
      req.ip
    );

    res.json({ message: "Tugas berhasil dihapus" });
  } catch (error) {
    handleError(res, error, "deleteTask");
  }
};

module.exports = {
  createTask,
  getTasks,
  assignTask,
  updateTaskStatus,
  deleteTask,
};
