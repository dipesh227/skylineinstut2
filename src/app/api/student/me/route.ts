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

    const [attendance, results, ledgers, settings, rawSummary] = await Promise.all([
      query<Record<string, any>>(
        `SELECT attendance_date, status
         FROM student_attendance
         WHERE student_id = ?
         ORDER BY attendance_date DESC`,
        [session.userId]
      ),
      query<Record<string, any>>(
        `SELECT id, exam_name, subject, marks_obtained, max_marks, remarks, created_at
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
      queryOne<Record<string, any>>(
        `SELECT
           student_id, roll_number, student_name, course_name,
           total_obtained, total_max, percentage, result_status
         FROM student_final_assessment_summary
         WHERE student_id = ?
         LIMIT 1`,
        [session.userId]
      ),
    ]);

    const assessmentSummary = rawSummary
      ? {
          ...rawSummary,
          total_obtained: rawSummary.total_obtained == null ? null : Number(rawSummary.total_obtained),
          total_max: rawSummary.total_max == null ? null : Number(rawSummary.total_max),
          percentage: rawSummary.percentage == null ? null : Number(rawSummary.percentage),
        }
      : null;

    const detailedResults = results.map((r) => ({
      id: r.id,
      exam_name: r.exam_name,
      subject: r.subject,
      marks_obtained: Number(r.marks_obtained ?? 0),
      max_marks: Number(r.max_marks ?? 0),
      remarks: r.remarks,
      created_at: r.created_at,
    }));

    // The summary table is an aggregate result, not subject-wise marks.
    // Expose it through the existing Results/PDF data model when no detailed rows exist.
    const resultRecords =
      detailedResults.length > 0
        ? detailedResults
        : assessmentSummary &&
            assessmentSummary.total_obtained !== null &&
            assessmentSummary.total_max !== null &&
            assessmentSummary.total_max > 0
          ? [{
              id: `assessment-summary-${student.id}`,
              exam_name: "Final Assessment Summary",
              subject: "Overall Assessment",
              marks_obtained: assessmentSummary.total_obtained,
              max_marks: assessmentSummary.total_max,
              remarks: assessmentSummary.result_status ?? "",
              created_at: null,
              is_summary: true,
            }]
          : [];

    const studentData = {
      ...student,
      fee_amount: Number(student.fee_amount ?? 0),
      fee_paid: Number(student.fee_paid ?? 0),
      fee_balance: Number(student.fee_balance ?? 0),
      attendance_records: attendance.map((a) => ({
        date: a.attendance_date,
        status: a.status,
      })),
      results_records: resultRecords,
      final_assessment_summary: assessmentSummary,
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