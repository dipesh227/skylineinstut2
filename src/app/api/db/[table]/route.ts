import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { query, execute } from "@/lib/db";

const PUBLIC_READ   = new Set([
  "courses", "team_members", "gallery_images", "testimonials", "site_settings",
]);
const ANON_WRITABLE = new Set(["enquiries"]);

function isSafeTable(t: string) {
  return /^[a-z_]+$/.test(t) && [...PUBLIC_READ, "enquiries", "users", "admin_config", "subscribers", "students"].includes(t);
}

function colName(c: string) { return /^[a-z_]+$/.test(c) ? c : null; }

export async function GET(
  req: Request,
  { params }: { params: Promise<{ table: string }> }
) {
  const { table } = await params;
  if (!isSafeTable(table)) return NextResponse.json({ error: "Invalid table" }, { status: 400 });

  const session = await getSession();
  const isAdmin = session?.role === "admin";
  const staffRole = session?.role === "staff" ? session.staffRole : undefined;

  const canReadStudentsAsStaff =
    table === "students" &&
    (
      staffRole === "master_admin" ||
      staffRole === "hod" ||
      staffRole === "teacher"
    );

  if (!isAdmin && !PUBLIC_READ.has(table) && !canReadStudentsAsStaff) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const url = new URL(req.url);
  const where: string[] = [];
  const vals: unknown[] = [];

  for (const [k, v] of url.searchParams.entries()) {
    if (k.startsWith("_")) continue;
    const col = colName(k);
    if (!col) continue;
    where.push(`\`${col}\` = ?`);
    vals.push(v);
  }

  // Enforce staff access scope on the server.
  if (!isAdmin && canReadStudentsAsStaff) {
    if (staffRole === "hod") {
      const branchId = session?.branchId;

      if (!branchId) {
        return NextResponse.json({ error: "Staff branch not assigned" }, { status: 403 });
      }

      where.push("`branch_id` = ?");
      vals.push(branchId);
    } else if (staffRole === "teacher") {
      const sectionId = session?.sectionId;

      if (!sectionId) {
        return NextResponse.json({ error: "Staff section not assigned" }, { status: 403 });
      }

      where.push("`section_id` = ?");
      vals.push(sectionId);
    }
  }
  const orderParam = url.searchParams.get("_order");
  const limitParam = url.searchParams.get("_limit");

  let orderSql = "";
  if (orderParam) {
    const [oc, dir] = orderParam.split(":");
    const col = colName(oc);
    if (col) orderSql = ` ORDER BY \`${col}\` ${dir === "desc" ? "DESC" : "ASC"}`;
  }

  let limitSql = "";
  if (limitParam) {
    const n = parseInt(limitParam, 10);
    if (Number.isFinite(n) && n > 0 && n <= 1000) limitSql = ` LIMIT ${n}`;
  }

  const sql = `SELECT * FROM \`${table}\`` +
    (where.length ? ` WHERE ${where.join(" AND ")}` : "") +
    orderSql + limitSql;

  try {
    const data = await query(sql, vals);
    return NextResponse.json({ data });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "DB error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ table: string }> }
) {
  const { table } = await params;
  if (!isSafeTable(table)) return NextResponse.json({ error: "Invalid table" }, { status: 400 });

  const session = await getSession();
  const isAdmin = session?.role === "admin";
  if (!isAdmin && !ANON_WRITABLE.has(table)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const cols = Object.keys(body).filter((c) => colName(c));
    if (!cols.length) return NextResponse.json({ error: "No valid columns" }, { status: 400 });

    const sql = `INSERT INTO \`${table}\` (${cols.map((c) => `\`${c}\``).join(",")}) VALUES (${cols.map(() => "?").join(",")})`;
    const r = await execute(sql, cols.map((c) => body[c]));
    return NextResponse.json({ data: { ...body, id: r.insertId } }, { status: 201 });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "DB error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}