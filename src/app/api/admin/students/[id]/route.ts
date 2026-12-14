import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { query, queryOne } from "@/lib/db";

export const dynamic = "force-dynamic";

function formatDate(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value ?? "").slice(0, 10);
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const session = await getSession();

    if (!session) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const isMasterAdmin =
      session.role === "admin" ||
      (session.role === "staff" && session.staffRole === "master_admin");
    const isHod = session.role === "staff" && session.staffRole === "hod";
    const isTeacher = session.role === "staff" && session.staffRole === "teacher";

    if (!isMasterAdmin && !isHod && !isTeacher) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    let studentSql = `
      SELECT
        id, roll_number, name, email, phone, course_id, course_name,
        photo_base64, fee_amount, fee_paid, fee_balance,
        reg_date, valid_till, branch_id, section_id, created_at
      FROM students
      WHERE id = ?
    `;
    const studentParams: unknown[] = [id];

    if (isHod) {
      if (!session.branchId) {
        return NextResponse.json({ error: "HOD branch is not assigned." }, { status: 403 });
      }
      studentSql += " AND branch_id = ?";
      studentParams.push(session.branchId);
    } else if (isTeacher) {
      if (!session.sectionId) {
        return NextResponse.json({ error: "Teacher section is not assigned." }, { status: 403 });
      }
      studentSql += " AND section_id = ?";
      studentParams.push(session.sectionId);
    }

    studentSql += " LIMIT 1";
    const student = await queryOne<Record<string, any>>(studentSql, studentParams);

    if (!student) {
      return NextResponse.json({ error: "Student not found in your assigned scope." }, { status: 404 });
    }

    const [attendance, results, ledgers, rawSummary, settings] = await Promise.all([
      query<Record<string, any>>(
        `SELECT attendance_date, status
         FROM student_attendance
         WHERE student_id = ?
         ORDER BY attendance_date DESC`,
        [id]
      ),
      query<Record<string, any>>(
        `SELECT id, exam_name, subject, marks_obtained, max_marks, remarks, created_at
         FROM student_results
         WHERE student_id = ?
         ORDER BY created_at DESC`,
        [id]
      ),
      query<Record<string, any>>(
        `SELECT
           fl.id,
           fl.payment_date,
           fl.amount,
           COALESCE(sm.name, fl.collected_by_staff_id, '-') AS collected_by,
           fl.payment_mode,
           fl.remarks
         FROM fee_ledger_entries fl
         LEFT JOIN staff_members sm ON sm.id = fl.collected_by_staff_id
         WHERE fl.student_id = ?
         ORDER BY fl.payment_date DESC`,
        [id]
      ),
      queryOne<Record<string, any>>(
        `SELECT
           student_id, roll_number, student_name, course_name,
           total_obtained, total_max, percentage, result_status
         FROM student_final_assessment_summary
         WHERE student_id = ?
         LIMIT 1`,
        [id]
      ),
      queryOne<Record<string, any>>(
        `SELECT
           institute_name, site_logo_base64, contact_address,
           contact_phone_1, contact_email,
           office_seal_base64, hod_signature_base64
         FROM site_settings
         LIMIT 1`
      ),
    ]);

    const summary = rawSummary
      ? {
          ...rawSummary,
          total_obtained: rawSummary.total_obtained == null ? null : Number(rawSummary.total_obtained),
          total_max: rawSummary.total_max == null ? null : Number(rawSummary.total_max),
          percentage: rawSummary.percentage == null ? null : Number(rawSummary.percentage),
        }
      : null;

    const resultRecords = results.map((row) => ({
      id: row.id,
      exam_name: row.exam_name,
      subject: row.subject,
      marks_obtained: Number(row.marks_obtained ?? 0),
      max_marks: Number(row.max_marks ?? 0),
      remarks: row.remarks ?? "",
      created_at: row.created_at,
    }));

    // This table contains an overall result, not subject-wise entries.
    // Adapt it to the existing results view/PDF without changing its layout.
    if (
      resultRecords.length === 0 &&
      summary &&
      summary.total_obtained !== null &&
      summary.total_max !== null &&
      summary.total_max > 0
    ) {
      resultRecords.push({
        id: `assessment-summary-${id}`,
        exam_name: "Final Assessment Summary",
        subject: "Overall Assessment",
        marks_obtained: summary.total_obtained,
        max_marks: summary.total_max,
        remarks: summary.result_status ?? "",
        created_at: null,
        is_summary: true,
      } as any);
    }

    const studentData = {
      ...student,
      fee_amount: Number(student.fee_amount ?? 0),
      fee_paid: Number(student.fee_paid ?? 0),
      fee_balance: Number(student.fee_balance ?? 0),
      attendance_records: attendance.map((row) => ({
        date: formatDate(row.attendance_date),
        status: row.status,
      })),
      results_records: resultRecords,
      fee_ledgers: ledgers.map((row) => ({
        id: row.id,
        date: formatDate(row.payment_date),
        amount: Number(row.amount ?? 0),
        collected_by: row.collected_by ?? "-",
        payment_mode: row.payment_mode,
        remarks: row.remarks ?? "",
      })),
      final_assessment_summary: summary,
    };

    return NextResponse.json({
      data: {
        student: studentData,
        settings: settings ?? null,
      },
    });
  } catch (error) {
    console.error("Admin student detail API error:", error);
    return NextResponse.json({ error: "Unable to load student details." }, { status: 500 });
  }
}
