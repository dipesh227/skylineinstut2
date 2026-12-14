const mysql = require("mysql2/promise");

function out(line) { process.stdout.write(line + "\n"); }
function err(line) { process.stderr.write(line + "\n"); }

(async () => {
  out("  Connecting to " + process.env.DB_HOST + ":" + process.env.DB_PORT + " as " + process.env.DB_USER);
  const cfg = {
    host:     process.env.DB_HOST,
    port:     parseInt(process.env.DB_PORT, 10),
    user:     process.env.DB_USER,
    password: process.env.DB_PASS,
    database: process.env.DB_NAME,
    connectTimeout: 10000,
  };

  let conn;
  try {
    conn = await mysql.createConnection(cfg);
  } catch (e) {
    err("");
    err("  CONNECTION FAILED");
    err("  Code:    " + e.code);
    err("  Message: " + e.message);
    if (e.code === "ER_ACCESS_DENIED_ERROR") err("  Reason: Wrong username or password");
    if (e.code === "ER_BAD_DB_ERROR")        err("  Reason: Database does not exist");
    if (e.code === "ETIMEDOUT")              err("  Reason: Network timeout");
    if (e.code === "ECONNREFUSED")           err("  Reason: Port blocked");
    process.exit(2);
  }

  out("  OK Authenticated");

  const [info] = await conn.query("SELECT VERSION() AS v, DATABASE() AS db, NOW() AS now");
  out("  OK MySQL version:    " + info[0].v);
  out("  OK Connected to DB:  " + info[0].db);
  out("  OK Server time (UTC): " + info[0].now.toISOString());

  out("");
  out("  Tables in database:");
  const [tables] = await conn.query(
    "SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? ORDER BY TABLE_NAME",
    [process.env.DB_NAME]
  );

  if (tables.length === 0) {
    out("    (none — run the schema SQL!)");
  } else {
    for (const row of tables) {
      let cnt = "?";
      try {
        const [r] = await conn.query("SELECT COUNT(*) AS c FROM `" + row.t + "`");
        cnt = r[0].c;
      } catch (_) { cnt = "ERR"; }
      out("    OK " + row.t.padEnd(22) + " -> " + cnt + " rows");
    }
  }

  const expected = ["admin_config","courses","enquiries","gallery_images","site_settings","subscribers","team_members","testimonials","users"];
  const present  = tables.map(r => r.t);
  const missing  = expected.filter(t => !present.includes(t));

  out("");
  if (missing.length) {
    out("  Missing tables: " + missing.join(", "));
    out("  → Re-run the schema SQL");
  } else {
    out("  OK All 9 expected tables present");
  }

  out("");
  out("  Admin users:");
  try {
    const [admins] = await conn.query("SELECT email, role, is_active FROM users WHERE role = 'admin' LIMIT 5");
    if (admins.length) {
      admins.forEach(a => out("    * " + a.email + " (active=" + a.is_active + ")"));
    } else {
      out("    (none — run: node scripts/seed-admin.js)");
    }
  } catch (e) {
    out("    Could not check: " + e.message);
  }

  await conn.end();
  out("");
  out("  DONE");
  process.exit(0);
})().catch((e) => {
  err("");
  err("  UNEXPECTED ERROR: " + e.message);
  if (e.stack) err(e.stack);
  process.exit(1);
});