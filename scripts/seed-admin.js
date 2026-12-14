/**
 * Seed an admin user into the users table.
 *
 * Usage:
 *   node scripts/seed-admin.js
 *   node scripts/seed-admin.js admin@skylineinstitute.com MyNewPass123
 */
require("dotenv").config({ path: ".env.local" });
const bcrypt = require("bcryptjs");
const mysql  = require("mysql2/promise");

(async () => {
  const email    = process.argv[2] || "admin@skylineinstitute.com";
  const password = process.argv[3] || "admin123";
  const name     = "Admin";

  if (!process.env.DATABASE_URL) {
    console.error("❌ DATABASE_URL missing in .env.local");
    process.exit(1);
  }

  const hash = await bcrypt.hash(password, 10);
  const conn = await mysql.createConnection(process.env.DATABASE_URL);
  await conn.execute(
    `INSERT INTO users (email, password_hash, name, role, is_active)
     VALUES (?, ?, ?, 'admin', 1)
     ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), is_active = 1`,
    [email, hash, name]
  );
  await conn.end();

  console.log("✅ Admin user ready:");
  console.log("   email:    " + email);
  console.log("   password: " + password);
  console.log("   ⚠️  Change this password from /admin/settings after first login.");
})().catch((e) => { console.error("❌ Seed failed:", e); process.exit(1); });