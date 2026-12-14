import { query, queryOne, execute } from "@/lib/db";

export interface GalleryImage {
  id: number;
  url: string;
  thumbnail_url: string | null;
  category: string;
  caption: string | null;
  alt_text: string | null;
  display_order: number;
  is_active: number;
  created_at: Date;
}

export async function listGallery(opts: { onlyActive?: boolean; category?: string } = {}) {
  const cond: string[] = [];
  const params: unknown[] = [];
  if (opts.onlyActive !== false) cond.push("is_active = 1");
  if (opts.category && opts.category !== "all") { cond.push("category = ?"); params.push(opts.category); }
  const where = cond.length ? `WHERE ${cond.join(" AND ")}` : "";
  return query<GalleryImage>(
    `SELECT * FROM gallery_images ${where} ORDER BY display_order ASC, id ASC`,
    params
  );
}

export async function createGalleryImage(data: Omit<GalleryImage, "id" | "created_at">) {
  const r = await execute(
    `INSERT INTO gallery_images
      (url, thumbnail_url, category, caption, alt_text, display_order, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [data.url, data.thumbnail_url, data.category, data.caption, data.alt_text,
     data.display_order, data.is_active]
  );
  return r.insertId;
}

export async function updateGalleryImage(id: number, patch: Partial<GalleryImage>) {
  const fields: string[] = [];
  const params: unknown[] = [];
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined || k === "id" || k === "created_at") continue;
    fields.push(`${k} = ?`); params.push(v);
  }
  if (!fields.length) return;
  params.push(id);
  await execute(`UPDATE gallery_images SET ${fields.join(", ")} WHERE id = ?`, params);
}

export async function deleteGalleryImage(id: number) {
  await execute("DELETE FROM gallery_images WHERE id = ?", [id]);
}