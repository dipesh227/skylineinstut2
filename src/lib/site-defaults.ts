/**
 * Default site settings — used as fallback when DB has no rows,
 * or when a specific key is missing.
 */
export const SITE_SETTINGS_DEFAULTS: Record<string, string> = {
  // Brand
  site_name:            "Skyline Institute",
  tagline:              "Master the Art of Bartending & Hospitality",

  // Hero
  hero_headline:        "Master the Art of Bartending & Hospitality",
  hero_subtext:         "Professional training institute for bartending, flair, hospitality, and barista skills.",
  hero_cta_text:        "Enrol Now",
  hero_cta_link:        "#courses",

  // About
  about_content:        "Skyline Institute of Management, Hospitality & Bartending is a premier training institute dedicated to shaping world-class hospitality professionals.",

  // Contact
  contact_address:      "Skyline Institute, Your City, India",
  contact_phone:        "+91 63954 27119",
  contact_email:        "info@skylineinstitute.com",
  contact_hours:        "Mon–Sat: 9:00 AM – 7:00 PM",
  google_map_embed:     "",

  // WhatsApp / Call
  whatsapp_number:      "916395427119",

  // Social
  social_facebook:      "",
  social_instagram:     "",
  social_youtube:       "",
  social_linkedin:      "",
  social_twitter:       "",

  // SEO
  seo_title:            "Skyline Institute – Bartending & Hospitality Training",
  seo_description:      "Professional bartending, flair, hospitality, and barista courses with placement support.",
};

export type SiteSettings = Record<string, string>;