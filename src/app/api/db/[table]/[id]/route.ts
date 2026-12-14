import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { execute } from "@/lib/db";

const ALLOWED = new Set([
  "enquiries",
  "courses",
  "team_members",
  "gallery",
  "testimonials",
  "site_settings",
]);

function colName(column: string) {
  return /^[a-z_]+$/.test(column) ? column : null;
}

async function canManage() {
  const session = await getSession();

  return (
    session?.role === "admin" ||
    (session?.role === "staff" && session.staffRole === "master_admin")
  );
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ table: string; id: string }> }
) {
  const { table, id } = await params;

  if (!ALLOWED.has(table)) {
    return NextResponse.json({ error: "Invalid table" }, { status: 400 });
  }

  if (!(await canManage())) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const columns = Object.keys(body).filter(
      (column) => colName(column) && column !== "id"
    );

    if (!columns.length) {
      return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
    }

    const sql =
      `UPDATE \`${table}\` SET ` +
      columns.map((column) => `\`${column}\` = ?`).join(", ") +
      " WHERE `id` = ?";

    await execute(sql, [...columns.map((column) => body[column]), id]);

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error(`Database PUT error for ${table}:`, error);

    return NextResponse.json(
      { error: "Unable to update requested data" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ table: string; id: string }> }
) {
  const { table, id } = await params;

  if (!ALLOWED.has(table)) {
    return NextResponse.json({ error: "Invalid table" }, { status: 400 });
  }

  if (!(await canManage())) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    await execute(`DELETE FROM \`${table}\` WHERE \`id\` = ?`, [id]);

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error(`Database DELETE error for ${table}:`, error);

    return NextResponse.json(
      { error: "Unable to delete requested record" },
      { status: 500 }
    );
  }
}