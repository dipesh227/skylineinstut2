import { query, queryOne, execute } from "@/lib/db";

export interface Testimonial {
  id: number;
  student_name: string;
  photo_url: string | null;
  course_id: number | null;
  rating: number;
  text: string;
  display_order: number;
  is_active: number;
  created_at: Date;
}

export async function listTestimonials(onlyActive = true) {
  const where = onlyActive ? "WHERE is_active = 1" : "";
  return query<Testimonial>(
    `SELECT * FROM testimonials ${where} ORDER BY display_order ASC, id ASC`
  );
}

export async function createTestimonial(data: Omit<Testimonial, "id" | "created_at">) {
  const r = await execute(
    `INSERT INTO testimonials
      (student_name, photo_url, course_id, rating, text, display_order, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [data.student_name, data.photo_url, data.course_id, data.rating,
     data.text, data.display_order, data.is_active]
  );
  return r.insertId;
}

export async function updateTestimonial(id: number, patch: Partial<Testimonial>) {
  const fields: string[] = [];
  const params: unknown[] = [];
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined || k === "id" || k === "created_at") continue;
    fields.push(`${k} = ?`); params.push(v);
  }
  if (!fields.length) return;
  params.push(id);
  await execute(`UPDATE testimonials SET ${fields.join(", ")} WHERE id = ?`, params);
}

export async function deleteTestimonial(id: number) {
  await execute("DELETE FROM testimonials WHERE id = ?", [id]);
}