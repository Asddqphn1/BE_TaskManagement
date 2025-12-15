// server.js
const express = require("express");
const dotenv = require("dotenv");
const cors = require("cors");
const pool = require("./db/pool");

// Route Imports
const authRoutes = require("./routes/authRoutes");
const adminRoutes = require("./routes/adminRoutes");
const taskRoutes = require("./routes/taskRoutes");
const teamRoutes = require("./routes/teamRoutes");

dotenv.config();
const app = express();
const PORT = process.env.PORT || 3000;

// Middleware Global
app.use(
  cors({
    origin: "http://localhost:5173",
    credentials: true,
  })
);
app.use(express.json());

// Logging Request Sederhana (Console)
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
  next();
});

// Routing
app.use("/auth", authRoutes);
app.use("/admin", adminRoutes);
app.use("/tasks", taskRoutes);
app.use("/teams", teamRoutes);

// Root
app.get("/", (req, res) => {
  res.send({
    message: "Task Management API Ready",
    docs: "Gunakan Postman untuk testing /auth, /admin, /tasks",
  });
});

// Jalankan Server
app.listen(PORT, () => {
  console.log(`🚀 Server berjalan di http://localhost:${PORT}`);

  // Test Koneksi DB saat startup
  pool.query("SELECT NOW()", (err, res) => {
    if (err) console.error("❌ Database connection failed", err);
    else console.log("✅ Database connected successfully");
  });
});
