import { NextResponse } from "next/server";
import { query } from "@/lib/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type StudentRow = {
  id: string | number;
  roll_number: string | null;
  name: string | null;
  course_name: string | null;
  reg_date: string | Date | null;
};

type DetailRow = {
  id: string | number;
  exam_name: string;
  subject: string;
  marks_obtained: number | string;
  max_marks: number | string;
  remarks: string | null;
  created_at: string | Date | null;
};

type SummaryRow = {
  student_id: string | number | null;
  roll_number: string | null;
  student_name: string | null;
  course_name: string | null;
  total_obtained: number | string | null;
  total_max: number | string | null;
  percentage: number | string | null;
  result_status: string | null;
};

type SettingsRow = {
  institute_name: string | null;
  site_logo_base64: string | null;
  office_seal_base64: string | null;
  hod_signature_base64: string | null;
  contact_address: string | null;
  contact_phone_1: string | null;
  contact_email: string | null;
};

function jsonResponse(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate",
      Pragma: "no-cache",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

function formatDate(value: string | Date | null): string {
  if (!value) return "";
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  return String(value);
}

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as {
      roll_number?: unknown;
    } | null;

    const rollNumber =
      typeof body?.roll_number === "string"
        ? body.roll_number.trim()
        : "";

    if (
      !rollNumber ||
      rollNumber.length > 100 ||
      /[\u0000-\u001F\u007F]/.test(rollNumber)
    ) {
      return jsonResponse(
        { error: "Please enter a valid roll number." },
        400
      );
    }

    // Exact, parameterized roll-number lookup. Never return the full student row.
    const students = await query<StudentRow>(
      `SELECT id, roll_number, name, course_name, reg_date
       FROM students
       WHERE LOWER(TRIM(COALESCE(roll_number, ''))) = LOWER(TRIM(?))
       LIMIT 2`,
      [rollNumber]
    );

    if (students.length === 0) {
      return jsonResponse({ error: "Student record not found." }, 404);
    }

    if (students.length > 1) {
      return jsonResponse(
        { error: "Multiple student records match this roll number." },
        409
      );
    }

    const student = students[0];
    const studentId = String(student.id);

    const [detailRows, summaryRows, settingsRows] = await Promise.all([
      query<DetailRow>(
        `SELECT id, exam_name, subject, marks_obtained, max_marks,
                remarks, created_at
         FROM student_results
         WHERE student_id = ?
         ORDER BY created_at ASC`,
        [studentId]
      ),
      query<SummaryRow>(
        `SELECT student_id, roll_number, student_name, course_name,
                total_obtained, total_max, percentage, result_status
         FROM student_final_assessment_summary
         WHERE student_id = ?
         LIMIT 1`,
        [studentId]
      ),
      query<SettingsRow>(
        `SELECT institute_name, site_logo_base64, office_seal_base64,
                hod_signature_base64, contact_address, contact_phone_1,
                contact_email
         FROM site_settings
         ORDER BY updated_at DESC
         LIMIT 1`
      ),
    ]);

    const summary = summaryRows[0] || null;
    const status = String(summary?.result_status || "")
      .trim()
      .toUpperCase();

    const blockedStatuses = new Set([
      "NO MARKS",
      "FAIL",
      "FAILED",
      "INCOMPLETE",
      "PENDING",
      "WITHHELD",
      "NOT ELIGIBLE",
    ]);

    const totalObtained =
      summary?.total_obtained == null
        ? Number.NaN
        : Number(summary.total_obtained);

    const totalMax =
      summary?.total_max == null
        ? Number.NaN
        : Number(summary.total_max);

    const validSummary = Boolean(
      summary &&
      Number.isFinite(totalObtained) &&
      Number.isFinite(totalMax) &&
      totalMax > 0 &&
      !blockedStatuses.has(status)
    );

    // Preserve the existing rule: a summary is authoritative when present.
    const hasResults = summary
      ? validSummary
      : detailRows.length > 0;

    const detailRecords = detailRows.map((row) => ({
      id: String(row.id),
      exam_name: row.exam_name,
      subject: row.subject,
      marks_obtained: Number(row.marks_obtained),
      max_marks: Number(row.max_marks),
      remarks: row.remarks || "",
      created_at: row.created_at == null
        ? null
        : String(row.created_at),
    }));

    const resultRecords = hasResults
      ? detailRecords.length > 0
        ? detailRecords
        : summary && validSummary
          ? [{
              id: `assessment-summary-${studentId}`,
              exam_name: "Final Assessment",
              subject: "Overall Result",
              marks_obtained: totalObtained,
              max_marks: totalMax,
              remarks: status,
              created_at: null,
              is_summary: true,
            }]
          : []
      : [];

    const assessmentSummary =
      summary && hasResults
        ? {
            student_id: String(summary.student_id ?? studentId),
            roll_number: summary.roll_number || student.roll_number || "",
            student_name: summary.student_name || student.name || "",
            course_name: summary.course_name || student.course_name || "",
            total_obtained: totalObtained,
            total_max: totalMax,
            percentage:
              summary.percentage == null
                ? (totalMax > 0 ? (totalObtained / totalMax) * 100 : null)
                : Number(summary.percentage),
            result_status: summary.result_status,
          }
        : null;

    // Only certificate-required fields and branding assets are returned.
    // Email, phone, fees, attendance and student photo are not exposed.
    const certificateData = {
      id: studentId,
      roll_number: student.roll_number || "",
      name: student.name || "",
      course_name: student.course_name || "",
      reg_date: formatDate(student.reg_date),
      results_records: resultRecords,
      final_assessment_summary: assessmentSummary,
      verification_results: resultRecords,
      verification_has_results: hasResults,
      verification_settings: hasResults
        ? settingsRows[0] || null
        : null,
    };

    return jsonResponse({ data: certificateData });
  } catch (error) {
    console.error("Public certificate verification API error:", error);
    return jsonResponse(
      { error: "Unable to verify this certificate right now." },
      500
    );
  }
}