import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { query, queryOne } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await getSession();

    if (!session || session.role !== "student") {
      return NextResponse.json(
        { error: "Student session required." },
        { status: 401 }
      );
    }

    const student = await queryOne<Record<string, any>>(
      `SELECT
        id, roll_number, name, email, phone,
        course_id, course_name, photo_base64,
        fee_amount, fee_paid, fee_balance,
        reg_date, valid_till, branch_id, section_id, created_at
       FROM students
       WHERE id = ?
       LIMIT 1`,
      [session.userId]
    );

    if (!student) {
      return NextResponse.json(
        { error: "Student record not found." },
        { status: 404 }
      );
    }

    const [attendance, results, ledgers, settings] = await Promise.all([
      query<Record<string, any>>(
        `SELECT attendance_date, status
         FROM student_attendance
         WHERE student_id = ?
         ORDER BY attendance_date DESC`,
        [session.userId]
      ),
      query<Record<string, any>>(
        `SELECT exam_name, subject, marks_obtained, max_marks, remarks, created_at
         FROM student_results
         WHERE student_id = ?
         ORDER BY created_at DESC`,
        [session.userId]
      ),
      query<Record<string, any>>(
        `SELECT
           fl.id,
           fl.payment_date,
           fl.amount,
           COALESCE(sm.name, CAST(fl.collected_by_staff_id AS CHAR), '-') AS collected_by,
           fl.payment_mode,
           fl.remarks
         FROM fee_ledger_entries fl
         LEFT JOIN staff_members sm
           ON sm.id = fl.collected_by_staff_id
         WHERE fl.student_id = ?
         ORDER BY fl.payment_date DESC`,
        [session.userId]
      ),
      queryOne<Record<string, any>>(
        `SELECT * FROM site_settings LIMIT 1`
      ),
    ]);

    const studentData = {
      ...student,
      fee_amount: Number(student.fee_amount ?? 0),
      fee_paid: Number(student.fee_paid ?? 0),
      fee_balance: Number(student.fee_balance ?? 0),
      attendance_records: attendance.map((a) => ({
        date: a.attendance_date,
        status: a.status,
      })),
      results_records: results.map((r) => ({
        exam_name: r.exam_name,
        subject: r.subject,
        marks_obtained: r.marks_obtained,
        max_marks: r.max_marks,
        remarks: r.remarks,
        created_at: r.created_at,
      })),
      fee_ledgers: ledgers.map((l) => ({
        id: l.id,
        date: l.payment_date,
        amount: Number(l.amount ?? 0),
        collected_by: l.collected_by,
        payment_mode: l.payment_mode,
        remarks: l.remarks,
      })),
    };

    return NextResponse.json({
      data: {
        student: studentData,
        settings: settings ?? null,
      },
    });
  } catch (error) {
    console.error("Student dashboard API error:", error);
    return NextResponse.json(
      { error: "Unable to load student dashboard." },
      { status: 500 }
    );
  }
}