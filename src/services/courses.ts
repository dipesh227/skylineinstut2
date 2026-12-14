import { query, queryOne, execute } from "@/lib/db";

export interface Course {
  id: number;
  title: string;
  slug: string;
  short_description: string | null;
  full_description: string | null;
  curriculum: unknown;
  duration: string | null;
  fee: string | null;
  badge: string | null;
  thumbnail_url: string | null;
  display_order: number;
  is_active: number;
  meta_title: string | null;
  meta_description: string | null;
  created_at: Date;
  updated_at: Date;
}

export async function listCourses(onlyActive = true): Promise<Course[]> {
  const where = onlyActive ? "WHERE is_active = 1" : "";
  return query<Course>(
    `SELECT * FROM courses ${where} ORDER BY display_order ASC, id ASC`
  );
}

export async function getCourseBySlug(slug: string): Promise<Course | null> {
  return queryOne<Course>("SELECT * FROM courses WHERE slug = ? LIMIT 1", [slug]);
}

export async function getCourseById(id: number): Promise<Course | null> {
  return queryOne<Course>("SELECT * FROM courses WHERE id = ? LIMIT 1", [id]);
}

export async function createCourse(data: Omit<Course, "id" | "created_at" | "updated_at">) {
  const r = await execute(
    `INSERT INTO courses
      (title, slug, short_description, full_description, curriculum, duration, fee, badge,
       thumbnail_url, display_order, is_active, meta_title, meta_description)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.title, data.slug, data.short_description, data.full_description,
      data.curriculum ? JSON.stringify(data.curriculum) : null,
      data.duration, data.fee, data.badge, data.thumbnail_url,
      data.display_order, data.is_active, data.meta_title, data.meta_description,
    ]
  );
  return r.insertId;
}

export async function updateCourse(id: number, patch: Partial<Course>) {
  const fields: string[] = [];
  const params: unknown[] = [];
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined || k === "id" || k === "created_at" || k === "updated_at") continue;
    fields.push(`${k} = ?`);
    params.push(k === "curriculum" && v ? JSON.stringify(v) : v);
  }
  if (!fields.length) return;
  params.push(id);
  await execute(`UPDATE courses SET ${fields.join(", ")} WHERE id = ?`, params);
}

export async function deleteCourse(id: number) {
  await execute("DELETE FROM courses WHERE id = ?", [id]);
}