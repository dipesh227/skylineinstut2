import { query, queryOne, execute } from "@/lib/db";

export interface TeamMember {
  id: number;
  name: string;
  role: string;
  position: string | null;
  bio: string | null;
  image_url: string | null;
  linkedin: string | null;
  instagram: string | null;
  twitter: string | null;
  display_order: number;
  is_active: number;
  created_at: Date;
  updated_at: Date;
}

export async function listTeam(onlyActive = true): Promise<TeamMember[]> {
  const where = onlyActive ? "WHERE is_active = 1" : "";
  return query<TeamMember>(
    `SELECT * FROM team_members ${where} ORDER BY display_order ASC, id ASC`
  );
}

export async function getTeamMember(id: number) {
  return queryOne<TeamMember>("SELECT * FROM team_members WHERE id = ?", [id]);
}

export async function createTeamMember(data: Omit<TeamMember, "id" | "created_at" | "updated_at">) {
  const r = await execute(
    `INSERT INTO team_members
      (name, role, position, bio, image_url, linkedin, instagram, twitter, display_order, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [data.name, data.role, data.position, data.bio, data.image_url,
     data.linkedin, data.instagram, data.twitter, data.display_order, data.is_active]
  );
  return r.insertId;
}

export async function updateTeamMember(id: number, patch: Partial<TeamMember>) {
  const fields: string[] = [];
  const params: unknown[] = [];
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined || k === "id" || k === "created_at" || k === "updated_at") continue;
    fields.push(`${k} = ?`); params.push(v);
  }
  if (!fields.length) return;
  params.push(id);
  await execute(`UPDATE team_members SET ${fields.join(", ")} WHERE id = ?`, params);
}

export async function deleteTeamMember(id: number) {
  await execute("DELETE FROM team_members WHERE id = ?", [id]);
}

export async function reorderTeam(idsInOrder: number[]) {
  for (let i = 0; i < idsInOrder.length; i++) {
    await execute("UPDATE team_members SET display_order = ? WHERE id = ?", [i, idsInOrder[i]]);
  }
}