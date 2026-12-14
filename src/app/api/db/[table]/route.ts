import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { query, execute } from "@/lib/db";

const PUBLIC_READ = new Set([
  "courses",
  "team_members",
  "gallery",
  "testimonials",
  "site_settings",
]);

const ANON_WRITABLE = new Set(["enquiries"]);

function isSafeTable(t: string) {
  const allowed = [
    ...PUBLIC_READ,
    "enquiries",
    "users",
    "admin_config",
    "subscribers",
    "students",
    "staff_members",
    "branches",
    "sections",
  ];

  return /^[a-z_]+$/.test(t) && allowed.includes(t);
}

function colName(c: string) {
  return /^[a-z_]+$/.test(c) ? c : null;
}

function hasMasterAdminAccess(session: Awaited<ReturnType<typeof getSession>>) {
  return (
    session?.role === "admin" ||
    (session?.role === "staff" && session.staffRole === "master_admin")
  );
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ table: string }> }
) {
  const { table } = await params;

  if (!isSafeTable(table)) {
    return NextResponse.json({ error: "Invalid table" }, { status: 400 });
  }

  const session = await getSession();
  const staffRole = session?.role === "staff" ? session.staffRole : undefined;
  const isMasterAdmin = hasMasterAdminAccess(session);

  const isScopedStaff =
    session?.role === "staff" &&
    (staffRole === "hod" || staffRole === "teacher");

  const canReadStudentsAsStaff = table === "students" && isScopedStaff;
  const canReadStaffAsStaff = table === "staff_members" && isScopedStaff;
  const canReadOrgLookupsAsStaff =
    (table === "branches" || table === "sections") && isScopedStaff;

  // Enquiries contain contact details. Keep them restricted to Master Admin.
  if (table === "enquiries" && !isMasterAdmin) {
    return NextResponse.json({ data: [] });
  }

  if (
    !isMasterAdmin &&
    !PUBLIC_READ.has(table) &&
    !canReadStudentsAsStaff &&
    !canReadStaffAsStaff &&
    !canReadOrgLookupsAsStaff
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const url = new URL(req.url);
  const where: string[] = [];
  const vals: unknown[] = [];

  for (const [key, value] of url.searchParams.entries()) {
    if (key.startsWith("_")) continue;

    const column = colName(key);
    if (!column) continue;

    where.push(`\`${column}\` = ?`);
    vals.push(value);
  }

  // Restrict student and staff records to the logged-in staff member's scope.
  if (!isMasterAdmin && (canReadStudentsAsStaff || canReadStaffAsStaff)) {
    if (staffRole === "hod") {
      if (!session?.branchId) {
        return NextResponse.json(
          { error: "Staff branch not assigned" },
          { status: 403 }
        );
      }

      where.push("`branch_id` = ?");
      vals.push(session.branchId);
    } else if (staffRole === "teacher") {
      if (!session?.sectionId) {
        return NextResponse.json(
          { error: "Staff section not assigned" },
          { status: 403 }
        );
      }

      where.push("`section_id` = ?");
      vals.push(session.sectionId);
    }
  }

  // Limit organisation lookups to the staff member's assigned area.
  if (!isMasterAdmin && table === "branches") {
    if (!session?.branchId) {
      return NextResponse.json({ data: [] });
    }

    where.push("`id` = ?");
    vals.push(session.branchId);
  }

  if (!isMasterAdmin && table === "sections") {
    if (staffRole === "hod" && session?.branchId) {
      where.push("`branch_id` = ?");
      vals.push(session.branchId);
    } else if (staffRole === "teacher" && session?.sectionId) {
      where.push("`id` = ?");
      vals.push(session.sectionId);
    } else {
      return NextResponse.json({ data: [] });
    }
  }

  const orderParam = url.searchParams.get("_order");
  const limitParam = url.searchParams.get("_limit");

  let orderSql = "";

  if (orderParam) {
    const [orderColumn, direction] = orderParam.split(":");
    const column = colName(orderColumn);

    if (column) {
      orderSql = ` ORDER BY \`${column}\` ${
        direction === "desc" ? "DESC" : "ASC"
      }`;
    }
  }

  let limitSql = "";

  if (limitParam) {
    const limit = parseInt(limitParam, 10);

    if (Number.isFinite(limit) && limit > 0 && limit <= 1000) {
      limitSql = ` LIMIT ${limit}`;
    }
  }

  try {
    // Read actual columns from MySQL so schema differences do not break the API.
    const columnRows = await query<{ COLUMN_NAME: string }>(
      `SELECT COLUMN_NAME
       FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = ?
       ORDER BY ORDINAL_POSITION`,
      [table]
    );

    const hiddenColumns = new Set<string>();

    if (table === "staff_members") {
      hiddenColumns.add("password_hash");
    }

    if (table === "site_settings") {
      hiddenColumns.add("office_seal_base64");
      hiddenColumns.add("hod_signature_base64");
    }

    const columns = columnRows
      .map((row) => String(row.COLUMN_NAME))
      .filter(
        (column) =>
          /^[a-z_]+$/.test(column) && !hiddenColumns.has(column)
      );

    if (columns.length === 0) {
      return NextResponse.json(
        { error: "No readable columns found for this table" },
        { status: 500 }
      );
    }

    const selectSql =
      `SELECT ${columns.map((column) => `\`${column}\``).join(", ")} ` +
      `FROM \`${table}\``;

    const sql =
      selectSql +
      (where.length ? ` WHERE ${where.join(" AND ")}` : "") +
      orderSql +
      limitSql;

    const data = await query(sql, vals);

    // SKYLINE_VERIFY_RESULTS_INTEGRATION
    let responseData = data as Array<Record<string, unknown>>;

    // Only enrich one exact student roll-number lookup.
    if (
      table === "students" &&
      url.searchParams.has("roll_number") &&
      responseData.length === 1
    ) {
      const studentRow = responseData[0];
      const studentId = String(studentRow.id || "");
      const requestedRoll = String(url.searchParams.get("roll_number") || "");
      const actualRoll = String(studentRow.roll_number || "");

      if (
        studentId &&
        actualRoll.trim().toLowerCase() === requestedRoll.trim().toLowerCase()
      ) {
        const [detailRows, summaryRows] = await Promise.all([
          query<{
            exam_name: string;
            subject: string;
            marks_obtained: number | string;
            max_marks: number | string;
            remarks: string | null;
          }>(
            `SELECT exam_name, subject, marks_obtained, max_marks, remarks
             FROM student_results
             WHERE student_id = ?
             ORDER BY created_at ASC`,
            [studentId]
          ),
          query<{
            total_obtained: number | string | null;
            total_max: number | string | null;
            percentage: number | string | null;
            result_status: string | null;
          }>(
            `SELECT total_obtained, total_max, percentage, result_status
             FROM student_final_assessment_summary
             WHERE student_id = ?
             LIMIT 1`,
            [studentId]
          )
        ]);

        const summary = summaryRows[0];
        const status = String(summary?.result_status || "").trim().toUpperCase();

        const blockedStatuses = [
          "NO MARKS",
          "FAIL",
          "FAILED",
          "INCOMPLETE",
          "PENDING",
          "WITHHELD",
          "NOT ELIGIBLE"
        ];

        const validSummary = Boolean(
          summary &&
          Number(summary.total_max || 0) > 0 &&
          !blockedStatuses.includes(status)
        );

        // When a summary exists, its status is authoritative.
        const hasVerificationResults = summary
          ? validSummary
          : detailRows.length > 0;

        const resultRecords = detailRows.map((r) => ({
          exam_name: r.exam_name,
          subject: r.subject,
          marks_obtained: Number(r.marks_obtained),
          max_marks: Number(r.max_marks),
          remarks: r.remarks || ""
        }));

        // Use aggregate marks only when subject-wise marks are unavailable.
        if (resultRecords.length === 0 && validSummary && summary) {
          resultRecords.push({
            exam_name: "Final Assessment",
            subject: "Overall Result",
            marks_obtained: Number(summary.total_obtained || 0),
            max_marks: Number(summary.total_max || 0),
            remarks: status
          });
        }

                // SKYLINE_VERIFY_REAL_PHOTO
        const photoRows = await query<{ photo_base64: string | null }>(
          "SELECT photo_base64 FROM students WHERE id = ? LIMIT 1",
          [studentId]
        );

        const realPhoto = photoRows[0]?.photo_base64 || null;

    // SKYLINE_VERIFY_SETTINGS
    // Read only the real certificate branding fields from the saved settings row.
    const verificationSettingsRows = await query<{
      institute_name: string | null;
      site_logo_base64: string | null;
      office_seal_base64: string | null;
      hod_signature_base64: string | null;
      contact_address: string | null;
      contact_phone_1: string | null;
      contact_email: string | null;
    }>(
      `SELECT
         institute_name,
         site_logo_base64,
         office_seal_base64,
         hod_signature_base64,
         contact_address,
         contact_phone_1,
         contact_email
       FROM site_settings
       ORDER BY updated_at DESC
       LIMIT 1`
    );

    const verificationSettings = verificationSettingsRows[0] || null;
        responseData = [{
          ...studentRow,
          photo_base64: realPhoto,
          verification_results: resultRecords,
          verification_has_results: hasVerificationResults,
          verification_settings: verificationSettings
        }];
      }
    }

    return NextResponse.json({ data: responseData });
  } catch (error) {
    console.error(`Database GET error for ${table}:`, error);

    return NextResponse.json(
      { error: "Unable to load requested data" },
      { status: 500 }
    );
  }
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ table: string }> }
) {
  const { table } = await params;

  if (!isSafeTable(table)) {
    return NextResponse.json({ error: "Invalid table" }, { status: 400 });
  }

  const session = await getSession();
  const isMasterAdmin = hasMasterAdminAccess(session);

  if (!isMasterAdmin && !ANON_WRITABLE.has(table)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // Sensitive records require dedicated validated write handlers.
  if (["students", "staff_members", "branches", "sections"].includes(table)) {
    return NextResponse.json(
      { error: "Use the dedicated management endpoint for this table" },
      { status: 403 }
    );
  }

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const columns = Object.keys(body).filter((column) => colName(column));

    if (!columns.length) {
      return NextResponse.json({ error: "No valid columns" }, { status: 400 });
    }

    const sql =
      `INSERT INTO \`${table}\` ` +
      `(${columns.map((column) => `\`${column}\``).join(",")}) ` +
      `VALUES (${columns.map(() => "?").join(",")})`;

    const result = await execute(
      sql,
      columns.map((column) => body[column])
    );

    return NextResponse.json(
      { data: { ...body, id: result.insertId } },
      { status: 201 }
    );
  } catch (error) {
    console.error(`Database POST error for ${table}:`, error);

    return NextResponse.json(
      { error: "Unable to save requested data" },
      { status: 500 }
    );
  }
}