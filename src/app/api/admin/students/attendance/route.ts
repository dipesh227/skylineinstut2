import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { execute, query, queryOne } from "@/lib/db";

export const dynamic = "force-dynamic";

type AttendanceStatus = "Present" | "Absent" | "Late";

function getScope(session: Awaited<ReturnType<typeof getSession>>) {
  if (!session) return { allowed: false as const };

  const master =
    session.role === "admin" ||
    (session.role === "staff" && session.staffRole === "master_admin");

  if (master) return { allowed: true as const, master: true as const };

  if (session.role === "staff" && session.staffRole === "hod" && session.branchId) {
    return { allowed: true as const, master: false as const, column: "branch_id", value: session.branchId };
  }

  if (session.role === "staff" && session.staffRole === "teacher" && session.sectionId) {
    return { allowed: true as const, master: false as const, column: "section_id", value: session.sectionId };
  }

  return { allowed: false as const };
}

function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export async function GET() {
  try {
    const session = await getSession();
    const scope = getScope(session);

    if (!scope.allowed) {
      return NextResponse.json({ error: session ? "Forbidden." : "Authentication required." }, { status: session ? 403 : 401 });
    }

    const params: unknown[] = [];
    let scopeSql = "";
    if (!scope.master) {
      scopeSql = ` AND s.${scope.column} = ?`;
      params.push(scope.value);
    }

    const records = await query<Record<string, any>>(
      `SELECT a.student_id, a.attendance_date, a.status
       FROM student_attendance a
       INNER JOIN students s ON s.id = a.student_id
       WHERE 1 = 1${scopeSql}
       ORDER BY a.attendance_date DESC`,
      params
    );

    return NextResponse.json({
      data: records.map((row) => ({
        student_id: row.student_id,
        date: row.attendance_date instanceof Date
          ? row.attendance_date.toISOString().slice(0, 10)
          : String(row.attendance_date ?? "").slice(0, 10),
        status: row.status,
      })),
    });
  } catch (error) {
    console.error("Admin attendance GET error:", error);
    return NextResponse.json({ error: "Unable to load attendance." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await getSession();
    const scope = getScope(session);

    if (!scope.allowed) {
      return NextResponse.json({ error: session ? "Forbidden." : "Authentication required." }, { status: session ? 403 : 401 });
    }

    const body = await request.json();
    const attendanceDate = body?.attendanceDate;
    const entries = Array.isArray(body?.entries) ? body.entries : [];

    if (!validDate(attendanceDate) || entries.length === 0 || entries.length > 1000) {
      return NextResponse.json({ error: "A valid date and at least one student attendance entry are required." }, { status: 400 });
    }

    const normalized = entries.map((entry: any) => ({
      student_id: String(entry?.student_id ?? ""),
      status: entry?.status,
    }));

    if (normalized.some((entry) =>
      !entry.student_id ||
      !["Present", "Absent", "Late"].includes(entry.status)
    )) {
      return NextResponse.json({ error: "Invalid student ID or attendance status." }, { status: 400 });
    }

    const uniqueIds = Array.from(new Set(normalized.map((entry) => entry.student_id)));
    const placeholders = uniqueIds.map(() => "?").join(",");
    const scopeParams: unknown[] = [...uniqueIds];
    let scopeSql = "";
    if (!scope.master) {
      scopeSql = ` AND ${scope.column} = ?`;
      scopeParams.push(scope.value);
    }

    const allowedStudents = await query<{ id: string }>(
      `SELECT id FROM students WHERE id IN (${placeholders})${scopeSql}`,
      scopeParams
    );
    if (allowedStudents.length !== uniqueIds.length) {
      return NextResponse.json({ error: "One or more students are outside your assigned scope." }, { status: 403 });
    }

    for (const entry of normalized as Array<{ student_id: string; status: AttendanceStatus }>) {
      const existing = await queryOne<{ id: string }>(
        `SELECT id FROM student_attendance
         WHERE student_id = ? AND attendance_date = ?
         LIMIT 1`,
        [entry.student_id, attendanceDate]
      );

      if (existing) {
        await execute(
          "UPDATE student_attendance SET status = ? WHERE id = ?",
          [entry.status, existing.id]
        );
      } else {
        await execute(
          `INSERT INTO student_attendance
           (id, student_id, attendance_date, status, created_at)
           VALUES (?, ?, ?, ?, NOW(6))`,
          [`${entry.student_id}_${attendanceDate}`, entry.student_id, attendanceDate, entry.status]
        );
      }
    }

    return NextResponse.json({ success: true, saved: normalized.length });
  } catch (error) {
    console.error("Admin attendance POST error:", error);
    return NextResponse.json({ error: "Unable to save attendance." }, { status: 500 });
  }
}
