import { z } from "zod";
import type {
  AboutSettings,
  ContactSettings,
  DesignSettings,
  FooterSettings,
  HeroSettings,
  PublicSettings,
  SettingKey,
  SettingsMap,
  SiteSettings,
  WorklogSettings,
} from "@avtoservis/shared";
import { colorString, linkUrl, mediaUrl, text } from "./validate";

export const DEFAULT_SETTINGS: SettingsMap = {
  site: {
    name: "AvtoServis",
    tagline: "Avtomobilingiz ishonchli qo'llarda",
    description: "Zamonaviy uskunalar va tajribali ustalar bilan avtomobilingizga to'liq xizmat.",
    logo: null,
    favicon: null,
    phone: "+998 90 000 00 00",
    address: "Toshkent shahri",
  },
  hero: {
    title: "Avtomobilingiz uchun professional servis",
    subtitle: "Diagnostikadan tortib kapital ta'mirgacha — barchasi bir joyda, kafolat bilan.",
    ctaText: "Xizmatlar bilan tanishish",
    ctaLink: "#services",
    image: null,
  },
  about: {
    title: "Biz haqimizda",
    text: "AvtoServis — avtomobil servisi sohasida ishonchli hamkor. Biz sifat, aniqlik va halollikni birinchi o'ringa qo'yamiz.",
    image: null,
    features: ["Tajribali ustalar", "Zamonaviy uskunalar", "Kafolatlangan sifat"],
  },
  contact: {
    phone: "+998 90 000 00 00",
    address: "Toshkent shahri",
    email: "info@avtoservis.uz",
    workHours: "Dushanba–Shanba: 09:00–18:00",
    mapEmbed: "",
    telegram: "",
    instagram: "",
  },
  design: {
    primaryColor: "#0f766e",
    secondaryColor: "#f59e0b",
    fontSans: "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif",
    radius: "0.75rem",
  },
  footer: {
    text: "Sifatli xizmat va halol narxlar.",
    copyright: "© AvtoServis. Barcha huquqlar himoyalangan.",
    links: [
      { label: "Xizmatlar", href: "#services" },
      { label: "Aloqa", href: "#contact" },
    ],
  },
  worklog: {
    public_show: false,
  },
};

export const SETTING_KEYS: SettingKey[] = ["site", "hero", "about", "contact", "design", "footer", "worklog"];

const siteSchema = z.object({
  name: text(120).min(1),
  tagline: text(200),
  description: text(1000),
  logo: mediaUrl,
  favicon: mediaUrl,
  phone: text(40),
  address: text(300),
});

const heroSchema = z.object({
  title: text(200).min(1),
  subtitle: text(600),
  ctaText: text(80),
  ctaLink: text(500).refine((v) => !v || v.startsWith("#") || v.startsWith("/") || /^https?:\/\//.test(v), "Unsafe CTA link"),
  image: mediaUrl,
});

const aboutSchema = z.object({
  title: text(200),
  text: text(4000),
  image: mediaUrl,
  features: z.array(text(120)).max(20),
});

const contactSchema = z.object({
  phone: text(40),
  address: text(300),
  email: z.union([z.string().trim().email().max(254), z.literal("")]),
  workHours: text(200),
  mapEmbed: z.string().trim().max(3000).refine((v) => !v || v.includes("<iframe") || v.startsWith("http"), "Invalid map embed"),
  telegram: z.string().trim().max(500).refine((v) => !v || /^https?:\/\//.test(v), "Invalid URL"),
  instagram: z.string().trim().max(500).refine((v) => !v || /^https?:\/\//.test(v), "Invalid URL"),
});

const designSchema = z.object({
  primaryColor: colorString,
  secondaryColor: colorString,
  fontSans: text(300),
  radius: text(40),
});

const footerSchema = z.object({
  text: text(500),
  copyright: text(300),
  links: z.array(z.object({ label: text(80).min(1), href: linkUrl })).max(12),
});

const worklogSchema = z.object({
  public_show: z.boolean(),
});

const settingSchemas = {
  site: siteSchema,
  hero: heroSchema,
  about: aboutSchema,
  contact: contactSchema,
  design: designSchema,
  footer: footerSchema,
  worklog: worklogSchema,
};

export function isSettingKey(value: string): value is SettingKey {
  return (SETTING_KEYS as string[]).includes(value);
}

export function validateSetting<K extends SettingKey>(key: K, value: unknown): SettingsMap[K] {
  const base = DEFAULT_SETTINGS[key] as unknown as Record<string, unknown>;
  const incoming = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const merged = { ...base, ...incoming };
  return settingSchemas[key].parse(merged) as SettingsMap[K];
}

export function parseStoredSetting<K extends SettingKey>(key: K, raw: unknown): SettingsMap[K] {
  if (typeof raw !== "string") return validateSetting(key, raw);
  try {
    return validateSetting(key, JSON.parse(raw));
  } catch {
    return DEFAULT_SETTINGS[key];
  }
}

export function buildSettings(rowMap: Map<string, string>): SettingsMap {
  return {
    site: parseStoredSetting("site", rowMap.get("site")),
    hero: parseStoredSetting("hero", rowMap.get("hero")),
    about: parseStoredSetting("about", rowMap.get("about")),
    contact: parseStoredSetting("contact", rowMap.get("contact")),
    design: parseStoredSetting("design", rowMap.get("design")),
    footer: parseStoredSetting("footer", rowMap.get("footer")),
    worklog: parseStoredSetting("worklog", rowMap.get("worklog")),
  };
}

export function toPublicSettings(settings: SettingsMap): PublicSettings {
  return {
    site: settings.site,
    hero: settings.hero,
    about: settings.about,
    contact: settings.contact,
    design: settings.design,
    footer: settings.footer,
    worklog: { public_show: settings.worklog.public_show },
  };
}

export const DEFAULT_SERVICES = [
  {
    name: "Mator",
    description: "Dvigatel diagnostikasi va ta'mirlash.",
    benefits: ["Aniq diagnostika", "Kafolatli ta'mir"],
    icon: "engine",
    price: "Kelishilgan narxda",
    sortOrder: 1,
  },
  {
    name: "Xodovoy",
    description: "Yurish qismini tekshirish va ta'mirlash.",
    benefits: ["To'liq tekshiruv", "Original ehtiyot qismlar"],
    icon: "suspension",
    price: "Kelishilgan narxda",
    sortOrder: 2,
  },
  {
    name: "Diagnostika",
    description: "Kompyuter diagnostikasi va xatoliklar tahlili.",
    benefits: ["Tezkor natija", "Batafsil hisobot"],
    icon: "diagnostics",
    price: "Kelishilgan narxda",
    sortOrder: 3,
  },
  {
    name: "Programma",
    description: "Elektron bloklarni sozlash va dasturlash.",
    benefits: ["Zamonaviy uskunalar", "Tajribali mutaxassis"],
    icon: "chip",
    price: "Kelishilgan narxda",
    sortOrder: 4,
  },
  {
    name: "Elektrik",
    description: "Avtomobil elektrik tizimlarini ta'mirlash.",
    benefits: ["Sxema bo'yicha aniqlash", "Xavfsiz ta'mir"],
    icon: "bolt",
    price: "Kelishilgan narxda",
    sortOrder: 5,
  },
  {
    name: "Moy almashtirish",
    description: "Dvigatel moyi va filtrlarni almashtirish.",
    benefits: ["Original moylar", "Tez xizmat"],
    icon: "oil",
    price: "Kelishilgan narxda",
    sortOrder: 6,
  },
];
