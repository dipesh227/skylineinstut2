import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { execute } from "@/lib/db";

const ALLOWED = new Set([
  "enquiries", "courses", "team_members", "gallery_images", "testimonials", "site_settings",
]);

function colName(c: string) { return /^[a-z_]+$/.test(c) ? c : null; }

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ table: string; id: string }> }
) {
  const { table, id } = await params;
  if (!ALLOWED.has(table)) return NextResponse.json({ error: "Invalid table" }, { status: 400 });

  const session = await getSession();
  if (session?.role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const pk = table === "site_settings" ? "key" : "id";

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const cols = Object.keys(body).filter((c) => colName(c));
    if (!cols.length) return NextResponse.json({ error: "Nothing to update" }, { status: 400 });

    const sql = `UPDATE \`${table}\` SET ${cols.map((c) => `\`${c}\` = ?`).join(", ")} WHERE \`${pk}\` = ?`;
    await execute(sql, [...cols.map((c) => body[c]), id]);
    return NextResponse.json({ ok: true });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "DB error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ table: string; id: string }> }
) {
  const { table, id } = await params;
  if (!ALLOWED.has(table)) return NextResponse.json({ error: "Invalid table" }, { status: 400 });

  const session = await getSession();
  if (session?.role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const pk = table === "site_settings" ? "key" : "id";

  try {
    await execute(`DELETE FROM \`${table}\` WHERE \`${pk}\` = ?`, [id]);
    return NextResponse.json({ ok: true });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "DB error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}