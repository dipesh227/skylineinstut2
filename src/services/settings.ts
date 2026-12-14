import { query, queryOne, execute } from "@/lib/db";

export interface SiteSettingsRow {
  id: string;
  institute_name: string | null;
  site_logo_base64: string | null;
  hero_headline: string;
  hero_subtext: string;
  hero_cta_text: string;
  about_story: string;
  about_mission: string;
  about_vision: string;
  about_values: string;
  contact_address: string;
  contact_phone_1: string;
  contact_phone_2: string | null;
  contact_email: string;
  contact_working_hours: string;
  google_map_embed_url: string;
  social_facebook: string | null;
  social_instagram: string | null;
  social_youtube: string | null;
  social_linkedin: string | null;
  whatsapp_number: string | null;
  meta_title: string | null;
  meta_description: string | null;
  hero_bg_image: string | null;
  about_image: string | null;
  contact_image: string | null;
  popup_enabled: number | null;
  popup_image_base64: string | null;
  popup_title: string | null;
  popup_link: string | null;
  office_seal_base64: string | null;
  hod_signature_base64: string | null;
  updated_at: Date;
}

/**
 * site_settings is a single-row (singleton) table.
 * Returns the most recently updated row, or null if empty.
 */
export async function getSettings(): Promise<SiteSettingsRow | null> {
  return queryOne<SiteSettingsRow>(
    "SELECT * FROM site_settings ORDER BY updated_at DESC LIMIT 1"
  );
}

/**
 * Kept for backwards compatibility — flat table means only 1 row.
 */
export async function getAllSettingsRows(): Promise<SiteSettingsRow[]> {
  return query<SiteSettingsRow>(
    "SELECT * FROM site_settings ORDER BY updated_at DESC"
  );
}

export async function updateSettings(id: string, patch: Partial<SiteSettingsRow>) {
  const fields: string[] = [];
  const params: unknown[] = [];
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined || k === "id" || k === "updated_at") continue;
    fields.push(`\`${k}\` = ?`);
    params.push(v);
  }
  if (!fields.length) return;
  params.push(id);
  await execute(`UPDATE site_settings SET ${fields.join(", ")} WHERE id = ?`, params);
}