import { cache } from "react";
import { getSettings, type SiteSettingsRow } from "@/services/settings";
import { listCourses } from "@/services/courses";

/**
 * Fallback settings when DB is empty or fails.
 * Populate every field so the UI never crashes.
 */
const SETTINGS_FALLBACK: SiteSettingsRow = {
  id: "fallback",
  institute_name: "Skyline Institute",
  site_logo_base64: "",
  hero_headline: "Master the Art of Bartending & Hospitality",
  hero_subtext:
    "Professional training institute for bartending, flair, hospitality, and barista skills.",
  hero_cta_text: "Enrol Now",
  about_story: "",
  about_mission: "",
  about_vision: "",
  about_values: "",
  contact_address: "Skyline Institute, Your City, India",
  contact_phone_1: "+91 63954 27119",
  contact_phone_2: null,
  contact_email: "info@skylineinstitute.com",
  contact_working_hours: "Mon–Sat: 9:00 AM – 7:00 PM",
  google_map_embed_url: "",
  social_facebook: null,
  social_instagram: null,
  social_youtube: null,
  social_linkedin: null,
  whatsapp_number: "916395427119",
  meta_title: "Skyline Institute – Bartending & Hospitality Training",
  meta_description:
    "Professional bartending, flair, hospitality, and barista courses with placement support.",
  hero_bg_image: null,
  about_image: null,
  contact_image: null,
  popup_enabled: 0,
  popup_image_base64: null,
  popup_title: null,
  popup_link: null,
  office_seal_base64: null,
  hod_signature_base64: null,
  updated_at: new Date(),
};

/**
 * Fetch site settings from MySQL (flat singleton table).
 * Falls back to SETTINGS_FALLBACK if DB row is missing.
 */
export const fetchSettings = cache(async (): Promise<SiteSettingsRow> => {
  try {
    const row = await getSettings();
    if (!row) return SETTINGS_FALLBACK;
    // Merge with fallback so any NULL/missing values become safe defaults
    return { ...SETTINGS_FALLBACK, ...row };
  } catch (err) {
    console.error("fetchSettings failed — using fallback:", err);
    return SETTINGS_FALLBACK;
  }
});

/**
 * Fetch active courses from MySQL.
 */
export const fetchCourses = cache(async () => {
  try {
    return await listCourses(true);
  } catch (err) {
    console.error("fetchCourses failed:", err);
    return [];
  }
});