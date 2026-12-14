import { query, queryOne, execute } from "@/lib/db";

export interface Enquiry {
  id: number;
  name: string;
  phone: string;
  email: string | null;
  course: string | null;
  message: string | null;
  status: "new" | "read" | "archived";
  replied: number;
  admission_ok: number;
  fee_paid: number;
  admin_notes: string | null;
  created_at: Date;
  updated_at: Date;
}

export async function createEnquiry(data: {
  name: string;
  phone: string;
  email?: string;
  course?: string;
  message?: string;
}): Promise<number> {
  const r = await execute(
    "INSERT INTO enquiries (name, phone, email, course, message) VALUES (?, ?, ?, ?, ?)",
    [data.name, data.phone, data.email || null, data.course || null, data.message || null]
  );
  return r.insertId;
}

export async function getEnquiries(filters: {
  search?: string;
  status?: string;
  replied?: boolean;
  admission_ok?: boolean;
  fee_paid?: boolean;
  page?: number;
  limit?: number;
} = {}) {
  const cond: string[] = [];
  const params: unknown[] = [];

  if (filters.search) {
    cond.push("(name LIKE ? OR phone LIKE ? OR email LIKE ?)");
    const like = `%${filters.search}%`;
    params.push(like, like, like);
  }
  if (filters.status) { cond.push("status = ?"); params.push(filters.status); }
  if (typeof filters.replied === "boolean") { cond.push("replied = ?"); params.push(filters.replied ? 1 : 0); }
  if (typeof filters.admission_ok === "boolean") { cond.push("admission_ok = ?"); params.push(filters.admission_ok ? 1 : 0); }
  if (typeof filters.fee_paid === "boolean") { cond.push("fee_paid = ?"); params.push(filters.fee_paid ? 1 : 0); }

  const where = cond.length ? `WHERE ${cond.join(" AND ")}` : "";
  const page = Math.max(1, filters.page ?? 1);
  const limit = Math.min(100, filters.limit ?? 20);
  const offset = (page - 1) * limit;

  const items = await query<Enquiry>(
    `SELECT * FROM enquiries ${where} ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`,
    params
  );

  const totalRow = await queryOne<{ total: number }>(
    `SELECT COUNT(*) AS total FROM enquiries ${where}`,
    params
  );
  const total = Number(totalRow?.total ?? 0);

  return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
}

export async function getEnquiryById(id: number) {
  return queryOne<Enquiry>("SELECT * FROM enquiries WHERE id = ?", [id]);
}

export async function updateEnquiry(
  id: number,
  patch: Partial<{
    status: Enquiry["status"];
    replied: boolean;
    admission_ok: boolean;
    fee_paid: boolean;
    admin_notes: string;
  }>
) {
  const fields: string[] = [];
  const params: unknown[] = [];
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    fields.push(`${k} = ?`);
    params.push(typeof v === "boolean" ? (v ? 1 : 0) : v);
  }
  if (!fields.length) return;
  params.push(id);
  await execute(`UPDATE enquiries SET ${fields.join(", ")} WHERE id = ?`, params);
}

export async function deleteEnquiry(id: number) {
  await execute("DELETE FROM enquiries WHERE id = ?", [id]);
}

export async function getDashboardStats() {
  const rows = await query<{
    total_enquiries: number;
    pending_replies: number;
    admissions: number;
    fee_paid_count: number;
  }>(`
    SELECT
      (SELECT COUNT(*) FROM enquiries)                      AS total_enquiries,
      (SELECT COUNT(*) FROM enquiries WHERE status='new')   AS pending_replies,
      (SELECT COUNT(*) FROM enquiries WHERE admission_ok=1) AS admissions,
      (SELECT COUNT(*) FROM enquiries WHERE fee_paid=1)     AS fee_paid_count
  `);
  return rows[0] ?? { total_enquiries: 0, pending_replies: 0, admissions: 0, fee_paid_count: 0 };
}