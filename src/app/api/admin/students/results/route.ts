import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getSession } from "@/lib/auth";
import { execute, queryOne } from "@/lib/db";

export const dynamic = "force-dynamic";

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

async function canAccessStudent(studentId: string, scope: ReturnType<typeof getScope>) {
  if (!scope.allowed) return false;
  if (scope.master) {
    return Boolean(await queryOne("SELECT id FROM students WHERE id = ? LIMIT 1", [studentId]));
  }
  return Boolean(await queryOne(
    `SELECT id FROM students WHERE id = ? AND ${scope.column} = ? LIMIT 1`,
    [studentId, scope.value]
  ));
}

export async function POST(request: Request) {
  try {
    const session = await getSession();
    const scope = getScope(session);

    if (!scope.allowed) {
      return NextResponse.json({ error: session ? "Forbidden." : "Authentication required." }, { status: session ? 403 : 401 });
    }

    const body = await request.json();
    const studentId = String(body?.student_id ?? "");
    const examName = String(body?.exam_name ?? "").trim();
    const subject = String(body?.subject ?? "").trim();
    const marksObtained = Number(body?.marks_obtained);
    const maxMarks = Number(body?.max_marks);
    const remarks = String(body?.remarks ?? "").trim();

    if (!studentId || !examName || !subject || !Number.isFinite(marksObtained) ||
        !Number.isFinite(maxMarks) || maxMarks <= 0 || marksObtained < 0 || marksObtained > maxMarks) {
      return NextResponse.json({ error: "Please provide valid result details and marks." }, { status: 400 });
    }

    if (!(await canAccessStudent(studentId, scope))) {
      return NextResponse.json({ error: "Student not found in your assigned scope." }, { status: 403 });
    }

    const existing = await queryOne<{ id: string }>(
      `SELECT id FROM student_results
       WHERE student_id = ? AND exam_name = ? AND subject = ?
       LIMIT 1`,
      [studentId, examName, subject]
    );

    let recordId = existing?.id;
    if (existing) {
      await execute(
        `UPDATE student_results
         SET marks_obtained = ?, max_marks = ?, remarks = ?
         WHERE id = ? AND student_id = ?`,
        [marksObtained, maxMarks, remarks, existing.id, studentId]
      );
    } else {
      recordId = randomUUID();
      await execute(
        `INSERT INTO student_results
         (id, student_id, exam_name, subject, marks_obtained, max_marks, remarks, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, NOW(6))`,
        [recordId, studentId, examName, subject, marksObtained, maxMarks, remarks]
      );
    }

    const saved = await queryOne<Record<string, any>>(
      `SELECT id, exam_name, subject, marks_obtained, max_marks, remarks, created_at
       FROM student_results WHERE id = ? AND student_id = ? LIMIT 1`,
      [recordId, studentId]
    );

    return NextResponse.json({
      data: saved ? {
        ...saved,
        marks_obtained: Number(saved.marks_obtained),
        max_marks: Number(saved.max_marks),
      } : null,
    });
  } catch (error) {
    console.error("Admin result POST error:", error);
    return NextResponse.json({ error: "Unable to save result." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await getSession();
    const scope = getScope(session);

    if (!scope.allowed) {
      return NextResponse.json({ error: session ? "Forbidden." : "Authentication required." }, { status: session ? 403 : 401 });
    }

    const body = await request.json();
    const studentId = String(body?.student_id ?? "");
    const id = String(body?.id ?? "");

    if (!studentId || !id) {
      return NextResponse.json({ error: "Student ID and result ID are required." }, { status: 400 });
    }

    if (!(await canAccessStudent(studentId, scope))) {
      return NextResponse.json({ error: "Student not found in your assigned scope." }, { status: 403 });
    }

    const result = await execute(
      "DELETE FROM student_results WHERE id = ? AND student_id = ?",
      [id, studentId]
    );

    if (result.affectedRows === 0) {
      return NextResponse.json({ error: "Result record not found." }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Admin result DELETE error:", error);
    return NextResponse.json({ error: "Unable to delete result." }, { status: 500 });
  }
}
