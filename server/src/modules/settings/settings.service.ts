import type { SettingKey, SettingsMap } from "@avtoservis/shared";
import { db } from "../../db";
import { buildSettings, validateSetting } from "../../lib/settings";

export async function getSettingsMap(): Promise<SettingsMap> {
  const rows = await db.prepare("SELECT key, value FROM settings").all<{ key: string; value: string }>();
  return buildSettings(new Map(rows.map((row) => [row.key, row.value])));
}

export async function saveSetting<K extends SettingKey>(key: K, value: unknown): Promise<SettingsMap[K]> {
  const validated = validateSetting(key, value);
  await db
    .prepare(
      `INSERT INTO settings (key, value) VALUES (?, ?)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    )
    .run(key, JSON.stringify(validated));
  return validated;
}
